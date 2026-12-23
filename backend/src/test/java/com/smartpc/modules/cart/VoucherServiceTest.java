package com.smartpc.modules.cart;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.dto.response.VoucherPreviewResponseDTO;
import com.smartpc.modules.cart.entity.Voucher;
import com.smartpc.modules.cart.model.VoucherDiscountType;
import com.smartpc.modules.cart.repository.VoucherRepository;
import com.smartpc.modules.cart.service.VoucherService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class VoucherServiceTest {

    @Mock
    private VoucherRepository voucherRepository;

    private VoucherService voucherService;

    @BeforeEach
    void setUp() {
        voucherService = new VoucherService(voucherRepository);
    }

    @Test
    @DisplayName("TC-UC4-10: Tính đúng FIXED_AMOUNT và PERCENTAGE có kẹp trần max_discount_amount")
    void testFixedAndCappedPercentageVouchers() {
        Voucher fixed = Voucher.builder()
                .voucherId("v-1")
                .code("SMARTAI500")
                .description("Giảm 500k")
                .discountType(VoucherDiscountType.FIXED_AMOUNT)
                .discountValue(500_000L)
                .minOrderAmount(5_000_000L)
                .usageLimit(100)
                .usedCount(1)
                .startsAt(LocalDateTime.now().minusDays(1))
                .expiresAt(LocalDateTime.now().plusDays(10))
                .isActive(true)
                .build();

        Voucher pct = Voucher.builder()
                .voucherId("v-2")
                .code("SMARTPC10")
                .description("Giảm 10% tối đa 1tr")
                .discountType(VoucherDiscountType.PERCENTAGE)
                .discountValue(10L)
                .maxDiscountAmount(1_000_000L)
                .minOrderAmount(10_000_000L)
                .usageLimit(100)
                .usedCount(1)
                .startsAt(LocalDateTime.now().minusDays(1))
                .expiresAt(LocalDateTime.now().plusDays(10))
                .isActive(true)
                .build();

        when(voucherRepository.findByCodeIgnoreCase("SMARTAI500")).thenReturn(Optional.of(fixed));
        when(voucherRepository.findByCodeIgnoreCase("SMARTPC10")).thenReturn(Optional.of(pct));

        VoucherPreviewResponseDTO r1 = voucherService.previewVoucher("smartai500", 16_290_000L);
        assertEquals(500_000L, r1.getDiscountAmount());
        assertEquals(15_790_000L, r1.getFinalAmount());

        VoucherPreviewResponseDTO r2 = voucherService.previewVoucher("SMARTPC10", 25_000_000L);
        assertEquals(1_000_000L, r2.getDiscountAmount());
        assertEquals(24_000_000L, r2.getFinalAmount());
    }

    @Test
    @DisplayName("TC-UC4-11: Chặn voucher không tồn tại, hết hạn, chưa đủ min_order hoặc hết lượt")
    void testRejectsInvalidVouchers() {
        when(voucherRepository.findByCodeIgnoreCase("NOPE")).thenReturn(Optional.empty());
        BusinessException notFound = assertThrows(BusinessException.class,
                () -> voucherService.previewVoucher("NOPE", 10_000_000L));
        assertEquals(ErrorCode.VOUCHER_NOT_FOUND.getCode(), notFound.getErrorCode());

        Voucher expired = Voucher.builder()
                .code("OLD")
                .discountType(VoucherDiscountType.FIXED_AMOUNT)
                .discountValue(100_000L)
                .startsAt(LocalDateTime.now().minusDays(10))
                .expiresAt(LocalDateTime.now().minusDays(1))
                .isActive(true)
                .build();
        when(voucherRepository.findByCodeIgnoreCase("OLD")).thenReturn(Optional.of(expired));
        BusinessException expEx = assertThrows(BusinessException.class,
                () -> voucherService.previewVoucher("OLD", 10_000_000L));
        assertEquals(ErrorCode.VOUCHER_EXPIRED_OR_INACTIVE.getCode(), expEx.getErrorCode());

        Voucher minNotMet = Voucher.builder()
                .code("MIN5M")
                .discountType(VoucherDiscountType.FIXED_AMOUNT)
                .discountValue(500_000L)
                .minOrderAmount(5_000_000L)
                .startsAt(LocalDateTime.now().minusDays(1))
                .expiresAt(LocalDateTime.now().plusDays(1))
                .isActive(true)
                .build();
        when(voucherRepository.findByCodeIgnoreCase("MIN5M")).thenReturn(Optional.of(minNotMet));
        BusinessException minEx = assertThrows(BusinessException.class,
                () -> voucherService.previewVoucher("MIN5M", 3_000_000L));
        assertEquals(ErrorCode.VOUCHER_MIN_ORDER_NOT_MET.getCode(), minEx.getErrorCode());

        Voucher exhausted = Voucher.builder()
                .code("MAXED")
                .discountType(VoucherDiscountType.FIXED_AMOUNT)
                .discountValue(100_000L)
                .minOrderAmount(0L)
                .usageLimit(5)
                .usedCount(5)
                .startsAt(LocalDateTime.now().minusDays(1))
                .expiresAt(LocalDateTime.now().plusDays(1))
                .isActive(true)
                .build();
        when(voucherRepository.findByCodeIgnoreCase("MAXED")).thenReturn(Optional.of(exhausted));
        BusinessException limitEx = assertThrows(BusinessException.class,
                () -> voucherService.previewVoucher("MAXED", 10_000_000L));
        assertEquals(ErrorCode.VOUCHER_USAGE_LIMIT_REACHED.getCode(), limitEx.getErrorCode());
    }
}
