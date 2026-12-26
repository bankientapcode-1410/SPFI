package com.smartpc.modules.payment.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.payment.entity.PaymentRefund;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.event.RefundRequestedEvent;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.model.RefundStatus;
import com.smartpc.modules.payment.repository.PaymentRefundRepository;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.payment.service.VNPayRefundClient.RefundCommand;
import com.smartpc.modules.payment.service.VNPayRefundClient.RefundResult;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Khoản hoàn tiền VNPAY: tạo khi hủy đơn, gửi đúng một lần, gửi lại hoặc ghi nhận hoàn thủ công (UC7 / 7.8.6). */
@Slf4j
@Service
public class PaymentRefundService {

    private static final Set<RefundStatus> RETRYABLE = Set.of(RefundStatus.FAILED, RefundStatus.UNKNOWN);

    private final PaymentRefundRepository refundRepository;
    private final PaymentTransactionRepository transactionRepository;
    private final OrderRepository orderRepository;
    private final OrderStatusHistoryRepository historyRepository;
    private final VNPayRefundClient refundClient;
    private final ApplicationEventPublisher eventPublisher;
    private final TransactionTemplate requiresNewTx;

    public PaymentRefundService(
            PaymentRefundRepository refundRepository,
            PaymentTransactionRepository transactionRepository,
            OrderRepository orderRepository,
            OrderStatusHistoryRepository historyRepository,
            VNPayRefundClient refundClient,
            ApplicationEventPublisher eventPublisher,
            PlatformTransactionManager transactionManager
    ) {
        this.refundRepository = refundRepository;
        this.transactionRepository = transactionRepository;
        this.orderRepository = orderRepository;
        this.historyRepository = historyRepository;
        this.refundClient = refundClient;
        this.eventPublisher = eventPublisher;
        this.requiresNewTx = new TransactionTemplate(transactionManager);
        this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /**
     * Giao dịch được gửi (lại) yêu cầu hoàn tiền: khoản hoàn trước đó lỗi hoặc chưa rõ kết quả, hoặc là tiền thu thừa.
     * Khoản hoàn đã có, kể cả {@code FAILED}, không được tính là tiền thu thừa; nếu không, đơn đang giao có 2 giao dịch
     * sẽ hoàn được cả 2.
     */
    public static Set<String> findRefundableTransactionIds(
            OrderStatus orderStatus, List<PaymentTransaction> transactions, Collection<PaymentRefund> refunds
    ) {
        Map<String, PaymentRefund> refundByTransaction = byTransactionId(refunds);
        List<PaymentTransaction> succeeded = transactions.stream()
                .filter(tx -> tx.getStatus() == PaymentTransactionStatus.SUCCESS)
                .toList();
        long notRefunded = succeeded.stream()
                .filter(tx -> !refundByTransaction.containsKey(tx.getTransactionId())).count();
        boolean surplus = orderStatus == OrderStatus.CANCELLED || notRefunded >= 2;
        return succeeded.stream()
                .map(PaymentTransaction::getTransactionId)
                .filter(id -> {
                    PaymentRefund refund = refundByTransaction.get(id);
                    return refund == null ? surplus : RETRYABLE.contains(refund.getStatus());
                })
                .collect(Collectors.toSet());
    }

    public static Map<String, PaymentRefund> byTransactionId(Collection<PaymentRefund> refunds) {
        return refunds.stream().collect(Collectors.toMap(PaymentRefund::getTransactionId, Function.identity()));
    }

    /** Gọi trong transaction hủy đơn, khi đơn đang {@code PAID} trước lúc hủy. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void createForCancelledOrder(String orderId, OrderActor actor) {
        List<PaymentTransaction> succeeded = transactionRepository.findByOrder_OrderIdOrderByCreatedAtDesc(orderId).stream()
                .filter(tx -> tx.getStatus() == PaymentTransactionStatus.SUCCESS)
                .toList();
        if (succeeded.isEmpty()) {
            orderRepository.findById(orderId)
                    .filter(order -> order.getTotalAmount() != null && order.getTotalAmount() > 0L)
                    .ifPresent(order -> log.error(
                            "Order {} was PAID but has no successful payment transaction, nothing to refund automatically",
                            order.getOrderCode()));
            return;
        }
        Set<String> alreadyRefunded = byTransactionId(refundRepository.findByOrderId(orderId)).keySet();
        for (PaymentTransaction tx : succeeded) {
            if (!alreadyRefunded.contains(tx.getTransactionId())) {
                requestSending(refundRepository.save(newRefund(orderId, tx, actor)));
            }
        }
    }

    /** @param acknowledgeUnknown bắt buộc khi chưa rõ kết quả lần gửi trước, vì gửi lại có thể hoàn tiền 2 lần */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void requestRefund(String orderId, String transactionId, boolean acknowledgeUnknown, OrderActor admin) {
        LockedTransaction locked = lock(orderId, transactionId);
        PaymentRefund refund = locked.refund();
        if (refund != null && !RETRYABLE.contains(refund.getStatus())) {
            throw new BusinessException(ErrorCode.REFUND_ALREADY_PROCESSED);
        }
        if (!locked.refundable()) {
            throw new BusinessException(ErrorCode.REFUND_NOT_ALLOWED);
        }
        if (refund != null && refund.getStatus() == RefundStatus.UNKNOWN && !acknowledgeUnknown) {
            throw new BusinessException(ErrorCode.REFUND_CONFIRMATION_REQUIRED);
        }

        String action = refund == null ? "Yêu cầu hoàn tiền " : "Gửi lại yêu cầu hoàn tiền ";
        if (refund == null) {
            refund = newRefund(orderId, locked.transaction(), admin);
        } else {
            refund.setStatus(RefundStatus.PENDING);
            refund.setMessage(null);
            setRequester(refund, admin);
        }
        requestSending(refundRepository.save(refund));
        addHistory(locked.order(), admin, action + formatVnd(refund.getAmount()) + " qua VNPAY");
    }

    /** Ghi nhận Admin đã tự hoàn tiền trên trang quản trị VNPAY; không gọi API. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void markManual(String orderId, String transactionId, String reference, OrderActor admin) {
        LockedTransaction locked = lock(orderId, transactionId);
        PaymentRefund refund = locked.refund();
        if (refund == null) {
            if (!locked.refundable()) {
                throw new BusinessException(ErrorCode.REFUND_NOT_ALLOWED);
            }
            refund = newRefund(orderId, locked.transaction(), admin);
        } else if (!RETRYABLE.contains(refund.getStatus()) && refund.getStatus() != RefundStatus.ACCEPTED) {
            throw new BusinessException(ErrorCode.REFUND_ALREADY_PROCESSED);
        }
        refund.setStatus(RefundStatus.MANUAL);
        refund.setManualReference(reference);
        refund.setMessage(null);
        refund.setCompletedAt(LocalDateTime.now());
        setRequester(refund, admin);
        refundRepository.save(refund);
        addHistory(locked.order(), admin,
                "Đã hoàn " + formatVnd(refund.getAmount()) + " thủ công, mã giao dịch hoàn tiền: " + reference);
    }

    /** Gửi yêu cầu nếu khoản hoàn còn {@code PENDING}. Không giữ transaction hay khóa DB trong lúc gọi VNPAY. */
    public void send(String refundId) {
        RefundCommand command = requiresNewTx.execute(status -> startSending(refundId));
        if (command == null) {
            return;
        }
        RefundResult result = refundClient.refund(command);
        requiresNewTx.executeWithoutResult(status -> saveResult(refundId, command.requestId(), result));
    }

    private RefundCommand startSending(String refundId) {
        PaymentRefund refund = refundRepository.findByIdForUpdate(refundId).orElse(null);
        if (refund == null || refund.getStatus() != RefundStatus.PENDING) {
            return null;
        }
        PaymentTransaction tx = transactionRepository.findById(refund.getTransactionId()).orElseThrow();
        refund.setStatus(RefundStatus.SENDING);
        refund.setRequestId(UUID.randomUUID().toString().replace("-", ""));
        refund.setAttemptCount(refund.getAttemptCount() + 1);
        refund.setLastAttemptAt(LocalDateTime.now());
        refund.setVnpResponseCode(null);
        refund.setVnpTransactionStatus(null);
        refund.setVnpRefundTransactionNo(null);
        refundRepository.save(refund);
        return new RefundCommand(
                refundId,
                refund.getRequestId(),
                tx.getVnpTxnRef(),
                refund.getAmount(),
                tx.getVnpTransactionNo(),
                resolveCreateDate(tx),
                refund.getRequestedByUserId() != null ? refund.getRequestedByUserId() : "system",
                tx.getOrder().getOrderCode()
        );
    }

    private void saveResult(String refundId, String requestId, RefundResult result) {
        PaymentRefund refund = refundRepository.findByIdForUpdate(refundId).orElse(null);
        if (refund == null || refund.getStatus() != RefundStatus.SENDING || !requestId.equals(refund.getRequestId())) {
            log.warn("Ignored late VNPAY refund result refundId={} status={}", refundId, result.status());
            return;
        }
        refund.setStatus(result.status());
        refund.setVnpResponseCode(result.responseCode());
        refund.setVnpTransactionStatus(result.transactionStatus());
        refund.setVnpRefundTransactionNo(result.refundTransactionNo());
        refund.setMessage(result.message());
        if (result.status() == RefundStatus.ACCEPTED) {
            refund.setCompletedAt(LocalDateTime.now());
        }
        refundRepository.save(refund);
    }

    private record LockedTransaction(Order order, PaymentTransaction transaction, PaymentRefund refund, boolean refundable) {
    }

    /** Khóa đơn trước rồi mới tới khoản hoàn, nên 2 Admin bấm cùng lúc chỉ một người thành công. */
    private LockedTransaction lock(String orderId, String transactionId) {
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        List<PaymentTransaction> transactions = transactionRepository.findByOrder_OrderIdOrderByCreatedAtDesc(orderId);
        PaymentTransaction transaction = transactions.stream()
                .filter(tx -> tx.getTransactionId().equals(transactionId))
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_TRANSACTION_NOT_FOUND));
        List<PaymentRefund> refunds = refundRepository.findByOrderIdForUpdate(orderId);
        return new LockedTransaction(order, transaction, byTransactionId(refunds).get(transactionId),
                findRefundableTransactionIds(order.getStatus(), transactions, refunds).contains(transactionId));
    }

    private void requestSending(PaymentRefund refund) {
        eventPublisher.publishEvent(new RefundRequestedEvent(refund.getRefundId()));
    }

    private static PaymentRefund newRefund(String orderId, PaymentTransaction tx, OrderActor actor) {
        return PaymentRefund.builder()
                .refundId(UUID.randomUUID().toString())
                .transactionId(tx.getTransactionId())
                .orderId(orderId)
                .amount(tx.getAmount())
                .requestedByUserId(actor.userId())
                .requestedByName(actor.name())
                .build();
    }

    private static void setRequester(PaymentRefund refund, OrderActor admin) {
        refund.setRequestedByUserId(admin.userId());
        refund.setRequestedByName(admin.name());
    }

    private void addHistory(Order order, OrderActor admin, String reason) {
        historyRepository.save(OrderStatusHistory.builder()
                .orderId(order.getOrderId())
                .fromStatus(order.getStatus())
                .toStatus(order.getStatus())
                .changedByUserId(admin.userId())
                .changedByName(admin.name())
                .actorType(admin.type())
                .reason(reason)
                .build());
    }

    /** Giao dịch có trước V21 chưa lưu vnp_CreateDate; giờ tạo dòng gần đúng, có thể lệch 1 giây. */
    private static String resolveCreateDate(PaymentTransaction tx) {
        return tx.getVnpCreateDate() != null
                ? tx.getVnpCreateDate()
                : VNPayCryptoUtil.formatCreateDate(tx.getCreatedAt().atZone(ZoneId.systemDefault()));
    }

    private static String formatVnd(long amount) {
        return String.format(Locale.forLanguageTag("vi-VN"), "%,dđ", amount);
    }
}
