package com.smartpc.modules.pcbuilder;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.pcbuilder.dto.request.BuildItemInput;
import com.smartpc.modules.pcbuilder.dto.request.SaveBuildRequest;
import com.smartpc.modules.pcbuilder.dto.response.SavedBuildDTO;
import com.smartpc.modules.pcbuilder.entity.SavedBuild;
import com.smartpc.modules.pcbuilder.entity.SavedBuildComponent;
import com.smartpc.modules.pcbuilder.repository.SavedBuildComponentRepository;
import com.smartpc.modules.pcbuilder.repository.SavedBuildRepository;
import com.smartpc.modules.pcbuilder.service.SavedBuildService;
import com.smartpc.modules.pcbuilder.validator.PCBuilderRequestValidator;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.function.Executable;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.jpa.repository.Modifying;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SavedBuildServiceTest {

    private static final String USER_ID = "user-a";
    private static final LocalDateTime OLD_TIME = LocalDateTime.of(2026, 1, 1, 8, 0);

    @Mock
    private SavedBuildRepository savedBuildRepository;
    @Mock
    private SavedBuildComponentRepository componentRepository;
    @Mock
    private ProductRepository productRepository;
    @Mock
    private UserRepository userRepository;

    private SavedBuildService service;

    @BeforeEach
    void setUp() {
        service = new SavedBuildService(savedBuildRepository, componentRepository, productRepository,
                userRepository, new PCBuilderRequestValidator());
    }

    @Test
    @DisplayName("TC-UC2-35: Lưu ô trống tính saved_total_price từ giá DB và khóa user trước khi đọc dữ liệu")
    void testSaveIntoEmptySlot() {
        stubOwner();
        stubProducts(product("cpu", "CPU", 7_990_000), product("ram", "RAM", 1_500_000), product("psu", "PSU", 2_000_000));
        when(savedBuildRepository.findByUserIdAndSlotNo(USER_ID, 1)).thenReturn(Optional.empty());
        stubPersistSlot();

        SavedBuildDTO dto = service.save(USER_ID, 1, request("  PC Gaming 25tr  ", false,
                item("cpu", 1, "CPU"), item("ram", 2, "RAM"), item("psu", 1, "PSU")));

        assertEquals(1, dto.getSlotNo());
        assertEquals("PC Gaming 25tr", dto.getName());
        assertEquals(3, dto.getItemsCount());
        assertEquals(12_990_000L, dto.getSavedTotalPrice());
        assertNotNull(dto.getUpdatedAt());
        assertEquals(List.of("CPU", "RAM", "PSU"), dto.getItems().stream().map(BuildItemInput::getSlotCode).toList());

        List<SavedBuildComponent> saved = captureSavedComponents();
        assertEquals(List.of("cpu", "ram", "psu"), saved.stream().map(SavedBuildComponent::getProductId).toList());
        assertEquals(List.of(1, 2, 1), saved.stream().map(SavedBuildComponent::getQuantity).toList());
        assertTrue(saved.stream().allMatch(component -> "build-1".equals(component.getProfileId())));

        InOrder order = inOrder(userRepository, productRepository, savedBuildRepository);
        order.verify(userRepository).findByIdForUpdate(USER_ID);
        order.verify(productRepository).findAllWithCategoryByIds(anyCollection());
        order.verify(savedBuildRepository).findByUserIdAndSlotNo(USER_ID, 1);
        verify(componentRepository, never()).deleteByProfileId(anyString());
    }

    @Test
    @DisplayName("TC-UC2-36: Ô ngoài 1..5 và tên rỗng / quá 60 ký tự bị từ chối, không chạm DB")
    void testRejectInvalidSlotAndName() {
        BuildItemInput cpu = item("cpu", 1, "CPU");
        for (int slot : new int[]{0, 6, -1}) {
            assertError(ErrorCode.SAVED_BUILD_INVALID_SLOT, () -> service.save(USER_ID, slot, request("PC", false, cpu)));
            assertError(ErrorCode.SAVED_BUILD_INVALID_SLOT, () -> service.delete(USER_ID, slot));
        }
        for (String name : new String[]{null, "", "   ", "a".repeat(61)}) {
            assertError(ErrorCode.VALIDATION_ERROR, () -> service.save(USER_ID, 1, request(name, false, cpu)));
        }
        assertError(ErrorCode.BUILDER_EMPTY_CONFIG, () -> service.save(USER_ID, 1, request("PC", false)));

        verifyNoInteractions(savedBuildRepository, componentRepository, productRepository, userRepository);
    }

    @Test
    @DisplayName("TC-UC2-36b: Tên đúng 60 ký tự được chấp nhận")
    void testAcceptNameAtMaxLength() {
        stubOwner();
        stubProducts(product("cpu", "CPU", 1_000));
        when(savedBuildRepository.findByUserIdAndSlotNo(USER_ID, 5)).thenReturn(Optional.empty());
        stubPersistSlot();

        assertEquals("a".repeat(60),
                service.save(USER_ID, 5, request("a".repeat(60), false, item("cpu", 1, "CPU"))).getName());
    }

    @Test
    @DisplayName("TC-UC2-37: Ô đã có: overwrite=false trả 409 và giữ nguyên; overwrite=true thay toàn bộ linh kiện và updated_at")
    void testOverwriteRequiresConfirmation() {
        stubOwner();
        stubProducts(product("gpu", "GPU", 20_000_000));
        SavedBuild existing = existingBuild(2);
        when(savedBuildRepository.findByUserIdAndSlotNo(USER_ID, 2)).thenReturn(Optional.of(existing));

        assertError(ErrorCode.SAVED_BUILD_SLOT_OCCUPIED,
                () -> service.save(USER_ID, 2, request("Mới", false, item("gpu", 1, "GPU"))));
        assertEquals("Bản cũ", existing.getProfileName());
        verify(savedBuildRepository, never()).saveAndFlush(any());
        verifyNoInteractions(componentRepository);

        when(savedBuildRepository.saveAndFlush(existing)).thenReturn(existing);
        SavedBuildDTO dto = service.save(USER_ID, 2, request("Mới", true, item("gpu", 1, "GPU")));

        assertEquals("Mới", dto.getName());
        assertEquals(20_000_000L, dto.getSavedTotalPrice());
        // Phải là thời điểm thật, không lệch theo múi giờ của máy chủ.
        assertTrue(Duration.between(dto.getUpdatedAt(), Instant.now()).abs().compareTo(Duration.ofMinutes(1)) < 0);
        InOrder order = inOrder(savedBuildRepository, componentRepository);
        order.verify(savedBuildRepository).saveAndFlush(existing);
        order.verify(componentRepository).deleteByProfileId("build-old");
        order.verify(componentRepository).saveAll(any());
    }

    @Test
    @DisplayName("TC-UC2-37b: Xóa linh kiện cũ phải flush trước khi clear để không mất tên và giá vừa sửa")
    void testComponentDeleteFlushesBeforeClearing() throws NoSuchMethodException {
        Modifying modifying = SavedBuildComponentRepository.class
                .getMethod("deleteByProfileId", String.class)
                .getAnnotation(Modifying.class);
        assertTrue(modifying.flushAutomatically());
        assertTrue(modifying.clearAutomatically());
    }

    @Test
    @DisplayName("TC-UC2-38: Vi phạm UNIQUE khi chèn ô trống trả 409 SAVED_BUILD_SLOT_OCCUPIED, không ghi linh kiện")
    void testConcurrentInsertBecomesConflict() {
        stubOwner();
        stubProducts(product("cpu", "CPU", 1_000));
        when(savedBuildRepository.findByUserIdAndSlotNo(USER_ID, 3)).thenReturn(Optional.empty());
        when(savedBuildRepository.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("uq_pc_profiles_user_slot"));

        assertError(ErrorCode.SAVED_BUILD_SLOT_OCCUPIED,
                () -> service.save(USER_ID, 3, request("PC", false, item("cpu", 1, "CPU"))));
        verifyNoInteractions(componentRepository);
    }

    @Test
    @DisplayName("TC-UC2-39: ID không tồn tại trả 409 BUILDER_PRODUCT_UNAVAILABLE; sản phẩm ngừng bán vẫn lưu được")
    void testMissingProductRejectedButDiscontinuedAccepted() {
        stubOwner();
        Product discontinued = product("cpu-old", "CPU", 5_000_000);
        discontinued.setIsActive(false);
        stubProducts(discontinued);

        BusinessException ex = assertError(ErrorCode.BUILDER_PRODUCT_UNAVAILABLE, () -> service.save(USER_ID, 1,
                request("PC", false, item("cpu-old", 1, "CPU"), item("ghost", 1, "RAM"))));
        assertEquals(List.of("ghost"), ex.getErrors().stream().map(error -> error.getField()).toList());
        verify(savedBuildRepository, never()).saveAndFlush(any());

        when(savedBuildRepository.findByUserIdAndSlotNo(USER_ID, 1)).thenReturn(Optional.empty());
        stubPersistSlot();
        SavedBuildDTO dto = service.save(USER_ID, 1, request("PC", false, item("cpu-old", 1, "CPU")));
        assertEquals(5_000_000L, dto.getSavedTotalPrice());
    }

    @Test
    @DisplayName("TC-UC2-40: Mọi truy vấn đều theo user_id của người gọi; xóa ô không thuộc về mình trả 404")
    void testOwnershipScope() {
        when(userRepository.findByIdForUpdate("user-b")).thenReturn(Optional.of(User.builder().userId("user-b").build()));
        when(savedBuildRepository.findByUserIdAndSlotNo("user-b", 2)).thenReturn(Optional.empty());

        assertTrue(service.list("user-b").isEmpty());
        assertError(ErrorCode.SAVED_BUILD_NOT_FOUND, () -> service.delete("user-b", 2));

        verify(savedBuildRepository).findByUserIdOrderBySlotNoAsc("user-b");
        verify(savedBuildRepository, never()).delete(any());
        verifyNoInteractions(componentRepository);
    }

    @Test
    @DisplayName("TC-UC2-40b: Danh sách ghép đúng linh kiện cho từng ô; xóa ô của mình thành công")
    void testListAndDeleteOwnBuilds() {
        SavedBuild first = existingBuild(1);
        first.setProfileId("build-1");
        SavedBuild second = existingBuild(4);
        second.setProfileId("build-4");
        when(savedBuildRepository.findByUserIdOrderBySlotNoAsc(USER_ID)).thenReturn(List.of(first, second));
        when(componentRepository.findByProfileIdInOrderByProductIdAsc(List.of("build-1", "build-4"))).thenReturn(List.of(
                component("build-1", "cpu", 1), component("build-4", "cpu", 1), component("build-4", "ram", 4)));
        stubProducts(product("cpu", "CPU", 1_000), product("ram", "RAM", 2_000));

        List<SavedBuildDTO> builds = service.list(USER_ID);

        assertEquals(List.of(1, 4), builds.stream().map(SavedBuildDTO::getSlotNo).toList());
        assertEquals(1, builds.get(0).getItemsCount());
        assertEquals(2, builds.get(1).getItemsCount());
        assertEquals(item("ram", 4, "RAM"), builds.get(1).getItems().get(1));

        stubOwner();
        when(savedBuildRepository.findByUserIdAndSlotNo(USER_ID, 4)).thenReturn(Optional.of(second));
        service.delete(USER_ID, 4);
        verify(savedBuildRepository).delete(second);
    }

    private void stubOwner() {
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.of(User.builder().userId(USER_ID).build()));
    }

    private void stubProducts(Product... products) {
        when(productRepository.findAllWithCategoryByIds(anyCollection())).thenReturn(List.of(products));
    }

    private void stubPersistSlot() {
        when(savedBuildRepository.saveAndFlush(any())).thenAnswer(invocation -> {
            SavedBuild build = invocation.getArgument(0);
            build.setProfileId("build-1");
            return build;
        });
    }

    @SuppressWarnings("unchecked")
    private List<SavedBuildComponent> captureSavedComponents() {
        ArgumentCaptor<List<SavedBuildComponent>> captor = ArgumentCaptor.forClass(List.class);
        verify(componentRepository).saveAll(captor.capture());
        return captor.getValue();
    }

    private BusinessException assertError(ErrorCode expected, Executable action) {
        BusinessException ex = assertThrows(BusinessException.class, action);
        assertEquals(expected.getCode(), ex.getErrorCode());
        assertEquals(expected.getHttpStatus(), ex.getHttpStatus());
        return ex;
    }

    private SaveBuildRequest request(String name, boolean overwrite, BuildItemInput... items) {
        return SaveBuildRequest.builder().name(name).overwrite(overwrite).items(List.of(items)).build();
    }

    private BuildItemInput item(String productId, int quantity, String slotCode) {
        return BuildItemInput.builder().productId(productId).quantity(quantity).slotCode(slotCode).build();
    }

    private SavedBuildComponent component(String profileId, String productId, int quantity) {
        return SavedBuildComponent.builder().profileId(profileId).productId(productId).quantity(quantity).build();
    }

    private SavedBuild existingBuild(int slotNo) {
        return SavedBuild.builder()
                .profileId("build-old")
                .userId(USER_ID)
                .slotNo(slotNo)
                .profileName("Bản cũ")
                .savedTotalPrice(1_000L)
                .updatedAt(OLD_TIME)
                .build();
    }

    private Product product(String productId, String categoryCode, int price) {
        return Product.builder()
                .productId(productId)
                .name(productId)
                .category(Category.builder().categoryCode(categoryCode).categoryName(categoryCode).build())
                .price(price)
                .stockQuantity(10)
                .specs(Map.of())
                .build();
    }
}
