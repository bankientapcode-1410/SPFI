package com.smartpc.modules.payment;

import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.VoucherRepository;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.data.jpa.repository.Modifying;

import java.util.Arrays;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Các query này chạy sau khi đơn hàng, tồn kho hoặc giao dịch vừa được sửa trong cùng transaction.
 * Nếu clear mà không flush trước, Hibernate bỏ mất những thay đổi đó; test dùng mock không phát hiện được.
 */
class BulkQueryFlushTest {

    static Stream<Arguments> bulkQueriesInCheckoutFlow() {
        return Stream.of(
                Arguments.of(PaymentTransactionRepository.class, "expirePendingByOrderId"),
                Arguments.of(VoucherRepository.class, "consumeVoucherAtomically"),
                Arguments.of(VoucherRepository.class, "releaseVoucherAtomically"),
                Arguments.of(CartItemRepository.class, "deleteByCartIdAndIsSelectedTrue")
        );
    }

    @ParameterizedTest(name = "{1}")
    @MethodSource("bulkQueriesInCheckoutFlow")
    @DisplayName("TC-UC4-44: Bulk query trong luồng checkout/hủy đơn phải flush trước khi clear")
    void testBulkQueryFlushesBeforeClearing(Class<?> repository, String methodName) {
        Modifying modifying = Arrays.stream(repository.getDeclaredMethods())
                .filter(method -> method.getName().equals(methodName))
                .findFirst()
                .orElseThrow()
                .getAnnotation(Modifying.class);
        assertTrue(modifying.flushAutomatically());
    }
}
