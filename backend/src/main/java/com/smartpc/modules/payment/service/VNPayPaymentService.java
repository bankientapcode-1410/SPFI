package com.smartpc.modules.payment.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.event.OrderCreatedEvent;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.dto.response.VNPayCallbackResultDTO;
import com.smartpc.modules.payment.dto.response.VNPayIpnResponseDTO;
import com.smartpc.modules.payment.dto.response.VNPayPaymentInitDTO;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentChannel;
import com.smartpc.modules.payment.model.PaymentGateway;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZonedDateTime;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class VNPayPaymentService {

    public static final long MIN_VNPAY_AMOUNT_VND = 5_000L;
    public static final long MAX_VNPAY_AMOUNT_EXCLUSIVE_VND = 1_000_000_000L;
    private static final String ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final VNPayProperties properties;
    private final PaymentTransactionRepository transactionRepository;
    private final OrderRepository orderRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;
    private final CurrentUserResolver currentUserResolver;
    private final LoyaltyService loyaltyService;

    public void assertGatewayConfigured() {
        if (!properties.isConfigured()) {
            throw new BusinessException(ErrorCode.PAYMENT_GATEWAY_NOT_CONFIGURED);
        }
    }

    public void assertAmountInRange(long amountVnd) {
        if (amountVnd < MIN_VNPAY_AMOUNT_VND || amountVnd >= MAX_VNPAY_AMOUNT_EXCLUSIVE_VND) {
            throw new BusinessException(ErrorCode.PAYMENT_AMOUNT_OUT_OF_RANGE);
        }
    }

    public void assertGatewayReady(long amountVnd) {
        assertGatewayConfigured();
        if (amountVnd > 0) {
            assertAmountInRange(amountVnd);
        }
    }

    @Transactional
    public VNPayPaymentInitDTO initiatePaymentForOrder(Order order, PaymentChannel channel, String clientIp) {
        assertGatewayConfigured();
        long amountVnd = order.getTotalAmount() != null ? order.getTotalAmount() : 0L;
        assertAmountInRange(amountVnd);

        PaymentChannel effectiveChannel = channel != null ? channel : PaymentChannel.ALL;
        long attemptSeq = transactionRepository.countByOrder_OrderId(order.getOrderId()) + 1L;
        String vnpTxnRef = buildUniqueTxnRef(order.getOrderCode(), attemptSeq);

        ZonedDateTime vnNow = ZonedDateTime.now(VNPayCryptoUtil.VN_ZONE);
        int expireMinutes = Math.max(5, properties.getExpireMinutes());
        ZonedDateTime vnExpires = vnNow.plusMinutes(expireMinutes);
        LocalDateTime localExpiresAt = order.getPaymentExpiresAt() != null
                ? order.getPaymentExpiresAt()
                : vnExpires.toLocalDateTime();

        Map<String, String> vnpParams = new TreeMap<>();
        vnpParams.put("vnp_Version", properties.getVersion());
        vnpParams.put("vnp_Command", properties.getCommand());
        vnpParams.put("vnp_TmnCode", properties.getTmnCode());
        vnpParams.put("vnp_Amount", String.valueOf(amountVnd * 100L));
        vnpParams.put("vnp_CurrCode", "VND");
        vnpParams.put("vnp_TxnRef", vnpTxnRef);
        vnpParams.put("vnp_OrderInfo", VNPayCryptoUtil.toAsciiOrderInfo(order.getOrderCode()));
        vnpParams.put("vnp_OrderType", properties.getOrderType());
        vnpParams.put("vnp_Locale", "vn");
        vnpParams.put("vnp_ReturnUrl", properties.getReturnUrl());
        vnpParams.put("vnp_IpAddr", VNPayCryptoUtil.normalizeIpString(clientIp));
        vnpParams.put("vnp_CreateDate", VNPayCryptoUtil.formatCreateDate(vnNow));
        vnpParams.put("vnp_ExpireDate", VNPayCryptoUtil.formatCreateDate(vnExpires));

        String bankCode = effectiveChannel.toVnpBankCode();
        if (bankCode != null && !bankCode.isBlank()) {
            vnpParams.put("vnp_BankCode", bankCode);
        }

        String signedQuery = VNPayCryptoUtil.buildSignedQueryString(vnpParams, properties.getHashSecret());
        String paymentUrl = properties.getPayUrl() + "?" + signedQuery;

        PaymentTransaction tx = PaymentTransaction.builder()
                .order(order)
                .gateway(PaymentGateway.VNPAY)
                .bankCodeRequested(bankCode)
                .vnpTxnRef(vnpTxnRef)
                .vnpCreateDate(vnpParams.get("vnp_CreateDate"))
                .amount(amountVnd)
                .status(PaymentTransactionStatus.PENDING)
                .expiresAt(localExpiresAt)
                .build();
        transactionRepository.save(tx);

        return VNPayPaymentInitDTO.builder()
                .orderId(order.getOrderId())
                .orderCode(order.getOrderCode())
                .vnpTxnRef(vnpTxnRef)
                .paymentChannel(effectiveChannel)
                .paymentUrl(paymentUrl)
                .expiresAt(localExpiresAt)
                .build();
    }

    @Transactional
    public VNPayPaymentInitDTO retryPaymentForOrder(
            String orderId,
            String currentUserId,
            boolean isAdmin,
            PaymentChannel requestedChannel,
            String clientIp
    ) {
        return retryPaymentForOrder(orderId, currentUserId, isAdmin, null, requestedChannel, clientIp);
    }

    @Transactional
    public VNPayPaymentInitDTO retryPaymentForOrder(
            String orderId,
            String currentUserIdOrNull,
            boolean isAdmin,
            String guestToken,
            PaymentChannel requestedChannel,
            String clientIp
    ) {
        assertGatewayConfigured();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        currentUserResolver.assertOrderAccess(
                order.getUserId(),
                order.getGuestAccessTokenHash(),
                currentUserIdOrNull,
                isAdmin,
                guestToken
        );
        if (order.getPaymentStatus() == PaymentStatus.PAID) {
            throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
        }
        if (order.getStatus() != OrderStatus.PENDING || !"VNPAY".equalsIgnoreCase(order.getPaymentGateway())) {
            throw new BusinessException(ErrorCode.PAYMENT_RETRY_NOT_ALLOWED);
        }
        if (order.getPaymentExpiresAt() != null && order.getPaymentExpiresAt().isBefore(LocalDateTime.now())) {
            throw new BusinessException(ErrorCode.PAYMENT_RETRY_NOT_ALLOWED, "Đơn hàng đã quá hạn thanh toán VNPAY");
        }

        PaymentChannel channel = requestedChannel != null
                ? requestedChannel
                : parseChannelOrDefault(order.getPaymentChannel(), PaymentChannel.ALL);

        transactionRepository.expirePendingByOrderId(order.getOrderId());
        order.setPaymentChannel(channel.name());
        order.setPaymentExpiresAt(LocalDateTime.now().plusMinutes(Math.max(5, properties.getExpireMinutes())));
        orderRepository.save(order);

        return initiatePaymentForOrder(order, channel, clientIp);
    }

    @Transactional
    public VNPayIpnResponseDTO processIpnCallback(Map<String, String> rawParams) {
        if (!isSignatureAndMerchantValid(rawParams)) {
            return VNPayIpnResponseDTO.of("97", "Invalid signature");
        }

        String txnRef = rawParams.get("vnp_TxnRef");
        if (txnRef == null || txnRef.isBlank()) {
            return VNPayIpnResponseDTO.of("01", "Order not found");
        }

        PaymentTransaction tx = transactionRepository.findByVnpTxnRefForUpdate(txnRef).orElse(null);
        if (tx == null || tx.getOrder() == null) {
            return VNPayIpnResponseDTO.of("01", "Order not found");
        }

        Order order = orderRepository.findByIdForUpdate(tx.getOrder().getOrderId()).orElse(null);
        if (order == null) {
            return VNPayIpnResponseDTO.of("01", "Order not found");
        }

        Long vnpAmount = parseLongOrNull(rawParams.get("vnp_Amount"));
        if (vnpAmount == null || tx.getAmount() == null || vnpAmount != tx.getAmount() * 100L) {
            return VNPayIpnResponseDTO.of("04", "Invalid amount");
        }

        if (tx.getStatus() == PaymentTransactionStatus.SUCCESS) {
            return VNPayIpnResponseDTO.of("02", "Order already confirmed");
        }

        boolean orderAlreadyPaid = order.getPaymentStatus() == PaymentStatus.PAID;
        ApplyOutcome outcome = applyVerifiedGatewayOutcome(tx, order, rawParams);
        if (orderAlreadyPaid || outcome.latePaymentDetected()) {
            return VNPayIpnResponseDTO.of("02", "Order already confirmed");
        }
        return VNPayIpnResponseDTO.of("00", "Confirm Success");
    }

    @Transactional
    public VNPayCallbackResultDTO processReturnCallback(Map<String, String> rawParams) {
        if (!isSignatureAndMerchantValid(rawParams)) {
            throw new BusinessException(ErrorCode.PAYMENT_INVALID_SIGNATURE);
        }

        String txnRef = rawParams.get("vnp_TxnRef");
        if (txnRef == null || txnRef.isBlank()) {
            throw new BusinessException(ErrorCode.PAYMENT_TRANSACTION_NOT_FOUND);
        }

        PaymentTransaction tx = transactionRepository.findByVnpTxnRefForUpdate(txnRef)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_TRANSACTION_NOT_FOUND));

        Order order = orderRepository.findByIdForUpdate(tx.getOrder().getOrderId())
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        Long vnpAmount = parseLongOrNull(rawParams.get("vnp_Amount"));
        if (vnpAmount == null || tx.getAmount() == null || vnpAmount != tx.getAmount() * 100L) {
            throw new BusinessException(ErrorCode.PAYMENT_AMOUNT_MISMATCH);
        }

        String rspCode = rawParams.get("vnp_ResponseCode");
        String txStatus = rawParams.get("vnp_TransactionStatus");
        boolean gatewaySuccess = "00".equals(rspCode) && "00".equals(txStatus);
        boolean latePaymentDetected = false;
        // Khách đã trả tiền đúng hạn, sau đó Admin mới hủy đơn: không phải trả tiền trễ, không ghi lại giao dịch.
        boolean cancelledAfterPayment = tx.getStatus() == PaymentTransactionStatus.SUCCESS
                && order.getStatus() == OrderStatus.CANCELLED
                && order.getPaymentStatus() == PaymentStatus.REFUNDED;

        if (cancelledAfterPayment) {
            log.info("VNPAY return opened for refunded orderCode={}", order.getOrderCode());
        } else if (properties.isAllowReturnUrlConfirmation() && order.getPaymentStatus() != PaymentStatus.PAID) {
            ApplyOutcome outcome = applyVerifiedGatewayOutcome(tx, order, rawParams);
            latePaymentDetected = outcome.latePaymentDetected();
        } else if (order.getStatus() == OrderStatus.CANCELLED && gatewaySuccess) {
            latePaymentDetected = true;
        }

        boolean paymentSucceeded = order.getPaymentStatus() == PaymentStatus.PAID
                || (!properties.isAllowReturnUrlConfirmation() && gatewaySuccess && order.getStatus() != OrderStatus.CANCELLED);

        boolean awaitingIpn = paymentSucceeded && order.getPaymentStatus() != PaymentStatus.PAID;

        boolean canRetry = !paymentSucceeded
                && order.getStatus() == OrderStatus.PENDING
                && order.getPaymentStatus() == PaymentStatus.UNPAID
                && (order.getPaymentExpiresAt() == null || !order.getPaymentExpiresAt().isBefore(LocalDateTime.now()));

        String message;
        if (cancelledAfterPayment) {
            message = "Đơn hàng đã bị hủy sau khi thanh toán. SmartPC đang hoàn tiền cho bạn.";
        } else if (latePaymentDetected) {
            message = "Đơn hàng đã hết hạn hoặc bị hủy trước khi giao dịch hoàn tất. Vui lòng liên hệ hỗ trợ để đối soát hoàn tiền.";
        } else {
            message = VNPayResponseCodeMapper.mapMessage(rspCode, txStatus);
        }

        return VNPayCallbackResultDTO.builder()
                .signatureValid(true)
                .paymentSucceeded(paymentSucceeded)
                .orderId(order.getOrderId())
                .orderCode(order.getOrderCode())
                .paymentStatus(order.getPaymentStatus())
                .orderStatus(order.getStatus())
                .amount(order.getTotalAmount())
                .vnpTxnRef(tx.getVnpTxnRef())
                .vnpTransactionNo(firstNonBlank(tx.getVnpTransactionNo(), rawParams.get("vnp_TransactionNo")))
                .vnpBankCode(firstNonBlank(tx.getVnpBankCode(), rawParams.get("vnp_BankCode")))
                .vnpCardType(firstNonBlank(tx.getVnpCardType(), rawParams.get("vnp_CardType")))
                .vnpResponseCode(firstNonBlank(rspCode, tx.getVnpResponseCode()))
                .responseMessage(message)
                .paidAt(order.getPaidAt())
                .canRetry(canRetry)
                .latePaymentDetected(latePaymentDetected)
                .awaitingIpn(awaitingIpn)
                .build();
    }

    private ApplyOutcome applyVerifiedGatewayOutcome(
            PaymentTransaction tx,
            Order order,
            Map<String, String> rawParams
    ) {
        String rspCode = rawParams.get("vnp_ResponseCode");
        String txStatus = rawParams.get("vnp_TransactionStatus");
        boolean gatewaySuccess = "00".equals(rspCode) && "00".equals(txStatus);

        tx.setVnpTransactionNo(rawParams.get("vnp_TransactionNo"));
        tx.setVnpBankCode(rawParams.get("vnp_BankCode"));
        tx.setVnpCardType(rawParams.get("vnp_CardType"));
        tx.setVnpResponseCode(rspCode);
        tx.setVnpTransactionStatus(txStatus);
        tx.setVnpPayDate(rawParams.get("vnp_PayDate"));
        tx.setRawCallbackParams(serializeSanitizedParams(rawParams));

        if (!gatewaySuccess) {
            if (tx.getStatus() == PaymentTransactionStatus.PENDING) {
                tx.setStatus(PaymentTransactionStatus.FAILED);
            }
            transactionRepository.save(tx);
            return new ApplyOutcome(false);
        }

        tx.setStatus(PaymentTransactionStatus.SUCCESS);
        transactionRepository.save(tx);

        if (order.getStatus() == OrderStatus.CANCELLED) {
            log.error("Late VNPAY payment detected on cancelled orderId={}, orderCode={}, vnpTxnRef={}",
                    order.getOrderId(), order.getOrderCode(), tx.getVnpTxnRef());
            return new ApplyOutcome(true);
        }

        if (order.getPaymentStatus() == PaymentStatus.PAID) {
            log.error("Duplicate VNPAY payment needs refund: orderId={}, orderCode={}, vnpTxnRef={}",
                    order.getOrderId(), order.getOrderCode(), tx.getVnpTxnRef());
        } else {
            order.setPaymentStatus(PaymentStatus.PAID);
            order.setPaidAt(LocalDateTime.now());
            orderRepository.save(order);
            if (order.getUserId() != null && loyaltyService != null) {
                loyaltyService.awardPointsForOrder(order);
            }
            eventPublisher.publishEvent(new OrderCreatedEvent(
                    order.getOrderId(),
                    order.getOrderCode(),
                    order.getRecipientEmail(),
                    order.getRecipientName()
            ));
        }

        return new ApplyOutcome(false);
    }

    private boolean isSignatureAndMerchantValid(Map<String, String> rawParams) {
        if (!properties.isConfigured() || rawParams == null || rawParams.isEmpty()) {
            return false;
        }
        String tmnCode = rawParams.get("vnp_TmnCode");
        if (tmnCode == null || !properties.getTmnCode().equals(tmnCode.trim())) {
            return false;
        }
        return VNPayCryptoUtil.verifySignature(rawParams, properties.getHashSecret());
    }

    private String serializeSanitizedParams(Map<String, String> rawParams) {
        Map<String, String> sanitized = new TreeMap<>();
        for (Map.Entry<String, String> entry : rawParams.entrySet()) {
            String key = entry.getKey();
            if (key == null || "vnp_SecureHash".equals(key) || "vnp_SecureHashType".equals(key)) {
                continue;
            }
            sanitized.put(key, entry.getValue());
        }
        try {
            return objectMapper.writeValueAsString(sanitized);
        } catch (Exception ex) {
            return "{}";
        }
    }

    private String buildUniqueTxnRef(String orderCode, long attemptSeq) {
        String cleanCode = orderCode != null ? orderCode.replaceAll("[^A-Za-z0-9]", "") : "SPC";
        if (cleanCode.length() > 20) {
            cleanCode = cleanCode.substring(0, 20);
        }
        StringBuilder suffix = new StringBuilder(4);
        for (int i = 0; i < 4; i++) {
            suffix.append(ALNUM.charAt(RANDOM.nextInt(ALNUM.length())));
        }
        return cleanCode + String.format("%02d", attemptSeq) + suffix;
    }

    private PaymentChannel parseChannelOrDefault(String raw, PaymentChannel fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            return PaymentChannel.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return fallback;
        }
    }

    private Long parseLongOrNull(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private String firstNonBlank(String a, String b) {
        if (a != null && !a.isBlank()) {
            return a;
        }
        return b;
    }

    private record ApplyOutcome(boolean latePaymentDetected) {
    }
}
