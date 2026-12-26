package com.smartpc.modules.order.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.FieldErrorDTO;
import com.smartpc.modules.cart.dto.response.CartEvaluationResponseDTO;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.cart.service.CartCompatibilityService;
import com.smartpc.modules.cart.service.VoucherService;
import com.smartpc.modules.cart.service.VoucherService.VoucherEvaluationResult;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.dto.request.CheckoutRequest;
import com.smartpc.modules.order.dto.request.CheckoutRequest.CheckoutItemInput;
import com.smartpc.modules.order.dto.response.OrderResponseDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.event.OrderCreatedEvent;
import com.smartpc.modules.order.mapper.OrderMapper;
import com.smartpc.modules.order.model.EmailDeliveryStatus;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.order.util.OrderCodeGenerator;
import com.smartpc.modules.order.validator.OrderValidator;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.dto.response.VNPayPaymentInitDTO;
import com.smartpc.modules.payment.model.PaymentChannel;
import com.smartpc.modules.payment.service.UnpaidOrderExpirationScheduler;
import com.smartpc.modules.payment.service.VNPayPaymentService;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
public class OrderCheckoutService {

    private static final int MAX_CHECKOUT_DISTINCT_ITEMS = 30;
    private static final int MAX_CHECKOUT_ITEM_QUANTITY = 16;

    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final ProductRepository productRepository;
    private final OrderRepository orderRepository;
    private final OrderStatusHistoryRepository historyRepository;
    private final CartCompatibilityService cartCompatibilityService;
    private final VoucherService voucherService;
    private final VNPayPaymentService vnpayPaymentService;
    private final UnpaidOrderExpirationScheduler expirationScheduler;
    private final VNPayProperties vnpayProperties;
    private final OrderValidator orderValidator;
    private final OrderCodeGenerator orderCodeGenerator;
    private final OrderMapper orderMapper;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;
    private final CurrentUserResolver currentUserResolver;
    private final LoyaltyService loyaltyService;
    private final TransactionTemplate acidTxTemplate;

    public record CheckoutOutcome(OrderResponseDTO order, boolean idempotentReplay) {
    }

    @Autowired
    public OrderCheckoutService(
            CartRepository cartRepository,
            CartItemRepository cartItemRepository,
            ProductRepository productRepository,
            OrderRepository orderRepository,
            OrderStatusHistoryRepository historyRepository,
            CartCompatibilityService cartCompatibilityService,
            VoucherService voucherService,
            VNPayPaymentService vnpayPaymentService,
            UnpaidOrderExpirationScheduler expirationScheduler,
            VNPayProperties vnpayProperties,
            OrderValidator orderValidator,
            OrderCodeGenerator orderCodeGenerator,
            OrderMapper orderMapper,
            ApplicationEventPublisher eventPublisher,
            ObjectMapper objectMapper,
            CurrentUserResolver currentUserResolver,
            LoyaltyService loyaltyService,
            PlatformTransactionManager transactionManager
    ) {
        this.cartRepository = cartRepository;
        this.cartItemRepository = cartItemRepository;
        this.productRepository = productRepository;
        this.orderRepository = orderRepository;
        this.historyRepository = historyRepository;
        this.cartCompatibilityService = cartCompatibilityService;
        this.voucherService = voucherService;
        this.vnpayPaymentService = vnpayPaymentService;
        this.expirationScheduler = expirationScheduler;
        this.vnpayProperties = vnpayProperties;
        this.orderValidator = orderValidator;
        this.orderCodeGenerator = orderCodeGenerator;
        this.orderMapper = orderMapper;
        this.eventPublisher = eventPublisher;
        this.objectMapper = objectMapper;
        this.currentUserResolver = currentUserResolver;
        this.loyaltyService = loyaltyService;
        this.acidTxTemplate = new TransactionTemplate(transactionManager);
        this.acidTxTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
        this.acidTxTemplate.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    public CheckoutOutcome checkout(String userIdOrNull, CheckoutRequest request, String idempotencyHeader, String clientIp) {
        // =========================================================================
        // PHASE 1: Pre-checks OUTSIDE DB write lock
        // =========================================================================
        orderValidator.validateCheckoutRequest(request);
        String idempotencyKey = resolveIdempotencyKey(idempotencyHeader, request.getIdempotencyKey());
        boolean isGuest = userIdOrNull == null || userIdOrNull.isBlank();
        String normalizedUserId = isGuest ? null : userIdOrNull.trim();

        // Guest voucher gate (enforced before idempotency replay so invalid voucher requests fail explicitly)
        if (isGuest && request.getVoucherCode() != null && !request.getVoucherCode().isBlank()) {
            throw new BusinessException(ErrorCode.AUTH_REQUIRED_FOR_VOUCHER);
        }

        boolean isVNPayMethod = request.getPaymentMethod() == PaymentMethod.TRANSFER
                || request.getPaymentMethod() == PaymentMethod.CARD;
        if (isVNPayMethod) {
            vnpayPaymentService.assertGatewayConfigured();
        }

        Optional<Order> existingOrder = orderRepository.findWithDetailsByIdempotencyKey(idempotencyKey);
        if (existingOrder.isPresent()) {
            return buildIdempotentReplayOutcome(existingOrder.get(), normalizedUserId);
        }

        String cartId = null;
        Map<String, Integer> qtyMap = new LinkedHashMap<>();

        if (isGuest) {
            qtyMap = parseGuestCheckoutItems(request.getItems());
        } else {
            Cart cart = cartRepository.findByUserId(normalizedUserId)
                    .orElseThrow(() -> new BusinessException(ErrorCode.CART_EMPTY));
            cartId = cart.getCartId();
            List<CartItem> selectedItems = cartItemRepository.findSelectedWithProductByCartId(cartId);
            if (selectedItems == null || selectedItems.isEmpty()) {
                throw new BusinessException(ErrorCode.CART_EMPTY);
            }
            for (CartItem ci : selectedItems) {
                if (ci == null || ci.getProduct() == null || ci.getProduct().getProductId() == null) {
                    continue;
                }
                int qty = ci.getQuantity() != null ? Math.max(1, ci.getQuantity()) : 1;
                qtyMap.merge(ci.getProduct().getProductId(), qty, Integer::sum);
            }
            if (qtyMap.isEmpty()) {
                throw new BusinessException(ErrorCode.CART_EMPTY);
            }
        }

        CartEvaluationResponseDTO evaluation = cartCompatibilityService.evaluateProductQuantities(qtyMap);
        CompatibilityResult compat = evaluation.getCompatibility();
        boolean hasCompatErrors = compat != null && !compat.isCompatible();
        if (hasCompatErrors && !request.isForceBypass()) {
            List<FieldErrorDTO> conflictFields = buildConflictFieldErrors(compat);
            throw new BusinessException(
                    ErrorCode.ORDER_COMPATIBILITY_CONFLICT,
                    ErrorCode.ORDER_COMPATIBILITY_CONFLICT.getDefaultMessage(),
                    conflictFields
            );
        }

        // =========================================================================
        // PHASE 2: ACID Transaction with canonical sorted FOR UPDATE locking
        // =========================================================================
        final String resolvedCartId = cartId;
        final Map<String, Integer> finalQtyMap = qtyMap;
        try {
            OrderResponseDTO created = acidTxTemplate.execute(status ->
                    executeAcidCheckoutTransaction(
                            normalizedUserId,
                            resolvedCartId,
                            request,
                            idempotencyKey,
                            clientIp,
                            finalQtyMap,
                            compat,
                            hasCompatErrors && request.isForceBypass()
                    )
            );
            return new CheckoutOutcome(created, false);
        } catch (DataIntegrityViolationException ex) {
            Optional<Order> raced = orderRepository.findWithDetailsByIdempotencyKey(idempotencyKey);
            if (raced.isPresent()) {
                return buildIdempotentReplayOutcome(raced.get(), normalizedUserId);
            }
            throw new BusinessException(ErrorCode.ORDER_IDEMPOTENCY_CONFLICT);
        }
    }

    private CheckoutOutcome buildIdempotentReplayOutcome(Order existing, String normalizedUserId) {
        if (normalizedUserId != null) {
            if (!normalizedUserId.equals(existing.getUserId())) {
                throw new BusinessException(ErrorCode.ORDER_IDEMPOTENCY_CONFLICT);
            }
        } else if (existing.getUserId() != null) {
            throw new BusinessException(ErrorCode.ORDER_IDEMPOTENCY_CONFLICT);
        }
        return new CheckoutOutcome(orderMapper.toOrderResponseDto(existing, null, null, null), true);
    }

    private Map<String, Integer> parseGuestCheckoutItems(List<CheckoutItemInput> items) {
        if (items == null || items.isEmpty()) {
            throw new BusinessException(ErrorCode.CART_EMPTY);
        }
        Map<String, Integer> qtyMap = new LinkedHashMap<>();
        for (CheckoutItemInput item : items) {
            if (item == null || item.getProductId() == null || item.getProductId().isBlank()) {
                continue;
            }
            int qty = item.getQuantity() != null ? item.getQuantity() : 0;
            if (qty < 1 || qty > MAX_CHECKOUT_ITEM_QUANTITY) {
                throw new BusinessException(ErrorCode.CART_QUANTITY_INVALID);
            }
            String pid = item.getProductId().trim();
            int merged = qtyMap.merge(pid, qty, Integer::sum);
            if (merged > MAX_CHECKOUT_ITEM_QUANTITY) {
                throw new BusinessException(ErrorCode.CART_QUANTITY_INVALID);
            }
        }
        if (qtyMap.isEmpty()) {
            throw new BusinessException(ErrorCode.CART_EMPTY);
        }
        if (qtyMap.size() > MAX_CHECKOUT_DISTINCT_ITEMS) {
            throw new BusinessException(ErrorCode.CART_MAX_ITEMS_EXCEEDED);
        }
        return qtyMap;
    }

    private OrderResponseDTO executeAcidCheckoutTransaction(
            String userIdOrNull,
            String cartId,
            CheckoutRequest request,
            String idempotencyKey,
            String clientIp,
            Map<String, Integer> qtyMap,
            CompatibilityResult compat,
            boolean compatibilityBypassed
    ) {
        boolean isGuest = userIdOrNull == null;
        // 1. Canonical lock ordering (ASC) to prevent circular wait deadlocks
        List<String> sortedIds = qtyMap.keySet().stream().sorted().toList();
        List<Product> lockedProducts = productRepository.findAllActiveForUpdateOrderByIdAsc(sortedIds);

        Map<String, Product> lockedById = new LinkedHashMap<>();
        if (lockedProducts != null) {
            for (Product product : lockedProducts) {
                if (product != null && product.getProductId() != null) {
                    lockedById.put(product.getProductId(), product);
                }
            }
        }

        // 2. Collect all stock shortages
        List<FieldErrorDTO> stockErrors = new ArrayList<>();
        for (String productId : sortedIds) {
            int requestedQty = qtyMap.get(productId);
            Product product = lockedById.get(productId);
            if (product == null) {
                stockErrors.add(FieldErrorDTO.builder()
                        .field(productId)
                        .message("Sản phẩm " + productId + " không tồn tại hoặc đã ngừng kinh doanh")
                        .build());
                continue;
            }
            int available = product.getStockQuantity() != null ? Math.max(0, product.getStockQuantity()) : 0;
            if (available < requestedQty) {
                stockErrors.add(FieldErrorDTO.builder()
                        .field(productId)
                        .message("Sản phẩm " + product.getName() + " chỉ còn " + available + " (yêu cầu " + requestedQty + ")")
                        .build());
            }
        }

        if (!stockErrors.isEmpty()) {
            throw new BusinessException(
                    ErrorCode.PROD_OUT_OF_STOCK,
                    ErrorCode.PROD_OUT_OF_STOCK.getDefaultMessage(),
                    stockErrors
            );
        }

        // 3. Deduct stock & compute server-authoritative subtotal
        long subtotalAmount = 0L;
        List<OrderDetail> details = new ArrayList<>(sortedIds.size());
        for (String productId : sortedIds) {
            Product product = lockedById.get(productId);
            int qty = qtyMap.get(productId);
            int currentStock = product.getStockQuantity() != null ? product.getStockQuantity() : 0;
            product.setStockQuantity(currentStock - qty);

            long unitPrice = product.getPrice() != null ? Math.max(0L, product.getPrice().longValue()) : 0L;
            long lineTotal = unitPrice * qty;
            subtotalAmount += lineTotal;

            String categoryCode = (product.getCategory() != null && product.getCategory().getCategoryCode() != null)
                    ? product.getCategory().getCategoryCode().trim().toUpperCase()
                    : "UNKNOWN";

            details.add(OrderDetail.builder()
                    .productId(product.getProductId())
                    .productNameSnapshot(product.getName())
                    .categoryCodeSnapshot(categoryCode)
                    .imageUrlSnapshot(product.getImageUrl())
                    .quantity(qty)
                    .unitPrice(unitPrice)
                    .lineTotal(lineTotal)
                    .build());
        }
        productRepository.saveAll(lockedById.values());

        // 4. Atomic voucher validation & consumption (Members only)
        long discountAmount = 0L;
        String appliedVoucherCode = null;
        if (!isGuest && request.getVoucherCode() != null && !request.getVoucherCode().isBlank()) {
            VoucherEvaluationResult voucherEval = voucherService.validateAndCalculateDiscount(
                    request.getVoucherCode(),
                    subtotalAmount
            );
            voucherService.consumeVoucherAtomically(voucherEval.voucher().getVoucherId());
            discountAmount = voucherEval.discountAmount();
            appliedVoucherCode = voucherEval.voucher().getCode();
        }

        long shippingFee = 0L;
        long totalAmount = Math.max(0L, subtotalAmount - discountAmount + shippingFee);

        // 5. Resolve VNPAY vs Offline payment state
        boolean isVNPayMethod = request.getPaymentMethod() == PaymentMethod.TRANSFER
                || request.getPaymentMethod() == PaymentMethod.CARD;
        PaymentChannel resolvedChannel = null;
        String paymentGateway = null;
        PaymentStatus paymentStatus = PaymentStatus.UNPAID;
        LocalDateTime paidAt = null;
        LocalDateTime paymentExpiresAt = null;

        if (isVNPayMethod) {
            if (totalAmount == 0L) {
                paymentStatus = PaymentStatus.PAID;
                paidAt = LocalDateTime.now();
            } else {
                vnpayPaymentService.assertAmountInRange(totalAmount);
                resolvedChannel = resolvePaymentChannel(request.getPaymentMethod(), request.getPaymentChannel());
                paymentGateway = "VNPAY";
                paymentExpiresAt = LocalDateTime.now().plusMinutes(Math.max(5, vnpayProperties.getExpireMinutes()));
            }
        }

        String rawGuestToken = isGuest ? currentUserResolver.generateGuestToken() : null;
        String guestAccessTokenHash = isGuest ? currentUserResolver.hashGuestToken(rawGuestToken) : null;

        Order order = Order.builder()
                .orderCode(orderCodeGenerator.generateOrderCode())
                .userId(userIdOrNull)
                .recipientName(request.getRecipientName().trim())
                .phone(orderValidator.normalizePhone(request.getPhone()))
                .recipientEmail(request.getRecipientEmail().trim())
                .shippingAddress(request.getShippingAddress().trim())
                .shippingMethod(request.getShippingMethod())
                .paymentMethod(request.getPaymentMethod())
                .paymentStatus(paymentStatus)
                .paymentGateway(paymentGateway)
                .paymentChannel(resolvedChannel != null ? resolvedChannel.name() : null)
                .paidAt(paidAt)
                .paymentExpiresAt(paymentExpiresAt)
                .status(OrderStatus.PENDING)
                .subtotalAmount(subtotalAmount)
                .discountAmount(discountAmount)
                .shippingFee(shippingFee)
                .totalAmount(totalAmount)
                .voucherCode(appliedVoucherCode)
                .note(request.getNote() != null ? request.getNote().trim() : null)
                .compatibilityBypassed(compatibilityBypassed)
                .compatibilitySnapshot(serializeCompatibilitySnapshot(compat))
                .idempotencyKey(idempotencyKey)
                .guestAccessTokenHash(guestAccessTokenHash)
                .pointsEarned(0L)
                .emailStatus(EmailDeliveryStatus.PENDING)
                .build();

        for (OrderDetail detail : details) {
            order.addOrderDetail(detail);
        }

        Order savedOrder = orderRepository.saveAndFlush(order);
        recordOrderCreated(savedOrder);

        // 6. Initiate VNPAY Sandbox transaction if required
        String paymentUrl = null;
        if ("VNPAY".equals(paymentGateway) && totalAmount > 0L) {
            VNPayPaymentInitDTO init = vnpayPaymentService.initiatePaymentForOrder(savedOrder, resolvedChannel, clientIp);
            paymentUrl = init.getPaymentUrl();
        }

        // 7. Clear ONLY selected cart items (Members with DB cart only)
        if (!isGuest && cartId != null) {
            cartItemRepository.deleteByCartIdAndIsSelectedTrue(cartId);
        }

        // 8. Award loyalty points & publish confirmation email only for offline or already-paid orders
        if (paymentGateway == null || savedOrder.getPaymentStatus() == PaymentStatus.PAID) {
            if (!isGuest && loyaltyService != null) {
                loyaltyService.awardPointsForOrder(savedOrder);
            }
            eventPublisher.publishEvent(new OrderCreatedEvent(
                    savedOrder.getOrderId(),
                    savedOrder.getOrderCode(),
                    savedOrder.getRecipientEmail(),
                    savedOrder.getRecipientName()
            ));
        }

        return orderMapper.toOrderResponseDto(savedOrder, paymentUrl, null, rawGuestToken);
    }

    @Transactional
    public OrderResponseDTO cancelUnpaidOrder(String orderId, String currentUserId, boolean isAdmin) {
        return cancelUnpaidOrder(orderId, currentUserId, isAdmin, null);
    }

    @Transactional
    public OrderResponseDTO cancelUnpaidOrder(
            String orderId,
            String currentUserIdOrNull,
            boolean isAdmin,
            String guestToken
    ) {
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        currentUserResolver.assertOrderAccess(
                order.getUserId(),
                order.getGuestAccessTokenHash(),
                currentUserIdOrNull,
                isAdmin,
                guestToken
        );
        if (order.getStatus() != OrderStatus.PENDING
                || order.getPaymentStatus() != PaymentStatus.UNPAID
                || !"VNPAY".equalsIgnoreCase(order.getPaymentGateway())) {
            throw new BusinessException(ErrorCode.PAYMENT_RETRY_NOT_ALLOWED);
        }

        boolean cancelledByAdmin = isAdmin && !Objects.equals(order.getUserId(), currentUserIdOrNull);
        expirationScheduler.cancelUnpaidOrderAndRestoreStock(
                orderId,
                cancelledByAdmin ? "Quản trị viên hủy đơn chưa thanh toán" : "Khách hàng hủy đơn trước khi thanh toán",
                cancelledByAdmin
                        ? OrderActor.admin(currentUserIdOrNull, null)
                        : OrderActor.customer(order.getUserId(), order.getRecipientName())
        );
        Order reloaded = orderRepository.findWithDetailsByOrderId(orderId).orElse(order);
        return orderMapper.toOrderResponseDto(reloaded);
    }

    private void recordOrderCreated(Order order) {
        OrderActor customer = OrderActor.customer(order.getUserId(), order.getRecipientName());
        historyRepository.save(OrderStatusHistory.builder()
                .orderId(order.getOrderId())
                .toStatus(order.getStatus())
                .toPaymentStatus(order.getPaymentStatus())
                .changedByUserId(customer.userId())
                .changedByName(customer.name())
                .actorType(customer.type())
                .reason("Khách hàng tạo đơn hàng")
                .build());
    }

    private PaymentChannel resolvePaymentChannel(PaymentMethod method, PaymentChannel requested) {
        if (requested != null) {
            return requested;
        }
        return method == PaymentMethod.TRANSFER ? PaymentChannel.VNPAYQR : PaymentChannel.VNBANK;
    }

    private String resolveIdempotencyKey(String headerKey, String bodyKey) {
        String key = (headerKey != null && !headerKey.isBlank()) ? headerKey.trim()
                : (bodyKey != null && !bodyKey.isBlank() ? bodyKey.trim() : null);
        if (key == null || key.length() < 8 || key.length() > 64) {
            throw new BusinessException(
                    ErrorCode.ORDER_IDEMPOTENCY_CONFLICT,
                    "Idempotency-Key không hợp lệ (bắt buộc 8–64 ký tự)"
            );
        }
        return key;
    }

    private List<FieldErrorDTO> buildConflictFieldErrors(CompatibilityResult compat) {
        if (compat == null || compat.getErrors() == null) {
            return Collections.emptyList();
        }
        List<FieldErrorDTO> list = new ArrayList<>();
        for (ViolationDetail err : compat.getErrors()) {
            if (err == null) {
                continue;
            }
            list.add(FieldErrorDTO.builder()
                    .field(err.getRuleId() != null ? err.getRuleId() : "compatibility")
                    .message(err.getMessage())
                    .build());
        }
        return list;
    }

    private String serializeCompatibilitySnapshot(CompatibilityResult compat) {
        if (compat == null) {
            return "{}";
        }
        try {
            return objectMapper.writeValueAsString(compat);
        } catch (Exception ex) {
            return "{}";
        }
    }
}
