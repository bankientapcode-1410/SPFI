package com.smartpc.modules.cart.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.dto.response.VoucherPreviewResponseDTO;
import com.smartpc.modules.cart.entity.Voucher;
import com.smartpc.modules.cart.model.VoucherDiscountType;
import com.smartpc.modules.cart.repository.VoucherRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.NumberFormat;
import java.time.LocalDateTime;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class VoucherService {

    private final VoucherRepository voucherRepository;

    public record VoucherEvaluationResult(
            Voucher voucher,
            long discountAmount,
            long finalAmount
    ) {
    }

    @Transactional(readOnly = true)
    public VoucherPreviewResponseDTO previewVoucher(String code, long subtotalAmount) {
        VoucherEvaluationResult eval = validateAndCalculateDiscount(code, subtotalAmount);
        Voucher v = eval.voucher();
        return VoucherPreviewResponseDTO.builder()
                .voucherCode(v.getCode())
                .description(v.getDescription())
                .discountType(v.getDiscountType())
                .discountAmount(eval.discountAmount())
                .subtotalAmount(Math.max(0L, subtotalAmount))
                .finalAmount(eval.finalAmount())
                .build();
    }

    public VoucherEvaluationResult validateAndCalculateDiscount(String code, long subtotalAmount) {
        if (code == null || code.isBlank()) {
            throw new BusinessException(ErrorCode.VOUCHER_NOT_FOUND);
        }
        String normalizedCode = code.trim().toUpperCase(Locale.ROOT);
        Voucher voucher = voucherRepository.findByCodeIgnoreCase(normalizedCode)
                .orElseThrow(() -> new BusinessException(ErrorCode.VOUCHER_NOT_FOUND));

        LocalDateTime now = LocalDateTime.now();
        boolean active = Boolean.TRUE.equals(voucher.getIsActive());
        boolean withinWindow = (voucher.getStartsAt() == null || !now.isBefore(voucher.getStartsAt()))
                && (voucher.getExpiresAt() == null || !now.isAfter(voucher.getExpiresAt()));

        if (!active || !withinWindow) {
            throw new BusinessException(ErrorCode.VOUCHER_EXPIRED_OR_INACTIVE);
        }

        Integer limit = voucher.getUsageLimit();
        int used = voucher.getUsedCount() != null ? voucher.getUsedCount() : 0;
        if (limit != null && used >= limit) {
            throw new BusinessException(ErrorCode.VOUCHER_USAGE_LIMIT_REACHED);
        }

        long safeSubtotal = Math.max(0L, subtotalAmount);
        long minOrder = voucher.getMinOrderAmount() != null ? voucher.getMinOrderAmount() : 0L;
        if (safeSubtotal < minOrder) {
            NumberFormat nf = NumberFormat.getInstance(Locale.forLanguageTag("vi-VN"));
            throw new BusinessException(
                    ErrorCode.VOUCHER_MIN_ORDER_NOT_MET,
                    "Đơn hàng tối thiểu từ " + nf.format(minOrder) + "đ để áp dụng mã " + voucher.getCode()
            );
        }

        long rawDiscount = 0L;
        long value = voucher.getDiscountValue() != null ? voucher.getDiscountValue() : 0L;
        if (voucher.getDiscountType() == VoucherDiscountType.FIXED_AMOUNT) {
            rawDiscount = value;
        } else if (voucher.getDiscountType() == VoucherDiscountType.PERCENTAGE) {
            rawDiscount = (safeSubtotal * value) / 100L;
            if (voucher.getMaxDiscountAmount() != null && voucher.getMaxDiscountAmount() > 0) {
                rawDiscount = Math.min(rawDiscount, voucher.getMaxDiscountAmount());
            }
        }

        long discountAmount = Math.max(0L, Math.min(rawDiscount, safeSubtotal));
        long finalAmount = Math.max(0L, safeSubtotal - discountAmount);
        return new VoucherEvaluationResult(voucher, discountAmount, finalAmount);
    }

    @Transactional
    public void consumeVoucherAtomically(String voucherId) {
        int updated = voucherRepository.consumeVoucherAtomically(voucherId, LocalDateTime.now());
        if (updated == 0) {
            throw new BusinessException(ErrorCode.VOUCHER_USAGE_LIMIT_REACHED);
        }
    }
}
