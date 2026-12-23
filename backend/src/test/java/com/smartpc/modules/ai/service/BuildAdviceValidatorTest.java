package com.smartpc.modules.ai.service;

import com.smartpc.modules.pcbuilder.dto.response.PCBuilderEvaluateResponse;
import com.smartpc.modules.pcbuilder.service.PCBuilderEvaluationService;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class BuildAdviceValidatorTest {

    private final PCBuilderEvaluationService evaluationService = mock(PCBuilderEvaluationService.class);
    private final BuildAdviceValidator validator = new BuildAdviceValidator(evaluationService);

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "build pc tầm 15 triệu | 15000000",
            "BUILD PC 15TR chơi game | 15000000",
            "máy khoảng 15tr5 | 15500000",
            "pc 12,5 triệu | 12500000",
            "cấu hình 15-20 triệu | 20000000",
            "từ 15 triệu đến 20 triệu | 20000000",
            "ngân sách 15.000.000đ | 15000000",
            "ngân sách 15000000 | 15000000",
            "pc trên 30 triệu | -1",
            "pc chơi LOL 144Hz RAM 16GB | -1",
            "pc 2 trạm làm việc | -1"
    })
    @DisplayName("Đọc ngân sách tối đa từ câu hỏi")
    void parsesBudget(String message, long expected) {
        assertThat(BuildAdviceValidator.parseBudget(message))
                .isEqualTo(expected < 0 ? OptionalLong.empty() : OptionalLong.of(expected));
    }

    @Test
    @DisplayName("Linh kiện lẻ không bị xem là cấu hình PC")
    void ignoresSingleParts() {
        BuildAdviceValidator.Result result = validator.validate("card 5 triệu", List.of(part("GPU", 8_000_000)));

        assertThat(result.build()).isFalse();
        assertThat(result.issues()).isEmpty();
    }

    @Test
    @DisplayName("Lỗi từ Rule Engine được đưa vào danh sách lỗi")
    void reportsCompatibilityErrors() {
        stubCompatibility(List.of(ViolationDetail.builder().message("Sai socket").build()));

        BuildAdviceValidator.Result result = validator.validate("build pc 30 triệu", fullBuild());

        assertThat(result.issues()).containsExactly("Không tương thích: Sai socket");
        assertThat(result.verified()).isFalse();
    }

    @Test
    @DisplayName("Nhiều lựa chọn cùng danh mục: tính món rẻ nhất, không đối soát tương thích")
    void alternativesAreNotOneBuild() {
        List<Product> products = new ArrayList<>(fullBuild());
        products.add(part("GPU", 25_000_000));

        BuildAdviceValidator.Result result = validator.validate("build pc 24 triệu", products);

        assertThat(result.issues()).isEmpty();
        assertThat(result.verified()).isFalse();
        verify(evaluationService, never()).evaluateFetchedProducts(any(), any(), any());
    }

    @Test
    @DisplayName("Cấu hình đúng ngân sách và tương thích thì được xác nhận")
    void verifiesValidBuild() {
        stubCompatibility(List.of());

        assertThat(validator.validate("build pc 24 triệu", fullBuild()).verified()).isTrue();
    }

    private void stubCompatibility(List<ViolationDetail> errors) {
        when(evaluationService.evaluateFetchedProducts(any(), any(), any())).thenReturn(
                PCBuilderEvaluateResponse.builder()
                        .compatibility(CompatibilityResult.builder().errors(errors).build())
                        .build());
    }

    /** Tổng 24 triệu, có card màn hình. */
    private static List<Product> fullBuild() {
        return List.of(part("CPU", 4_000_000), part("MOTHERBOARD", 3_000_000), part("RAM", 3_000_000),
                part("GPU", 10_000_000), part("SSD_SATA", 1_000_000), part("PSU", 2_000_000), part("CASE", 1_000_000));
    }

    private static Product part(String categoryCode, int price) {
        return Product.builder()
                .productId(categoryCode + "-" + price)
                .name(categoryCode)
                .price(price)
                .specs(Map.of())
                .category(Category.builder().categoryCode(categoryCode).build())
                .build();
    }
}
