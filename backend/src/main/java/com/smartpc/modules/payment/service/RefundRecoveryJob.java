package com.smartpc.modules.payment.service;

import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.repository.PaymentRefundRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.Executor;

/** Xử lý khoản hoàn tiền bị bỏ dở khi ứng dụng dừng giữa chừng hoặc hàng đợi đầy. */
@Slf4j
@Component
public class RefundRecoveryJob {

    private static final int PENDING_AFTER_MINUTES = 2;
    private static final int SENDING_AFTER_MINUTES = 5;
    private static final int BATCH_SIZE = 20;

    private final VNPayProperties properties;
    private final PaymentRefundRepository refundRepository;
    private final PaymentRefundService refundService;
    private final Executor refundExecutor;

    public RefundRecoveryJob(
            VNPayProperties properties,
            PaymentRefundRepository refundRepository,
            PaymentRefundService refundService,
            @Qualifier("refundExecutor") Executor refundExecutor
    ) {
        this.properties = properties;
        this.refundRepository = refundRepository;
        this.refundService = refundService;
        this.refundExecutor = refundExecutor;
    }

    @Scheduled(fixedDelayString = "${smartpc.vnpay.refund-recovery-ms:60000}")
    public void recover() {
        if (!properties.isRefundRecoveryEnabled()) {
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        // Đã gọi VNPAY mà chưa có kết quả thì không được tự gửi lại.
        int unknown = refundRepository.markStaleSendingAsUnknown(
                now.minusMinutes(SENDING_AFTER_MINUTES), now, VNPayRefundClient.NO_RESULT);
        List<String> unsent = refundRepository.findStalePendingIds(
                now.minusMinutes(PENDING_AFTER_MINUTES), PageRequest.of(0, BATCH_SIZE));
        if (unknown > 0 || !unsent.isEmpty()) {
            log.warn("Refund recovery: {} without a result, {} to send", unknown, unsent.size());
        }
        // Không gọi VNPAY trên luồng lịch vì luồng này dùng chung với việc hủy đơn quá hạn.
        unsent.forEach(refundId -> refundExecutor.execute(() -> refundService.send(refundId)));
    }
}
