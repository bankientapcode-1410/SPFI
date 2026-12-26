package com.smartpc.modules.product;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.smartpc.modules.product.validator.ProductFilterValidator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

class ProductFilterValidatorTest {

    private final ProductFilterValidator validator = new ProductFilterValidator(mock(CategorySpecSchemaRegistry.class));

    private static ProductFilterCriteria searching(int length) {
        return ProductFilterCriteria.builder().search("a".repeat(length)).build();
    }

    @Test
    @DisplayName("TC-CHAT-33: Từ khóa tối đa 200 ký tự")
    void limitsSearchLength() {
        assertDoesNotThrow(() -> validator.validate(searching(200)));

        BusinessException error = assertThrows(BusinessException.class, () -> validator.validate(searching(201)));
        assertEquals(ErrorCode.PROD_INVALID_FILTER.getCode(), error.getErrorCode());
        assertEquals("search", error.getErrors().get(0).getField());
    }
}
