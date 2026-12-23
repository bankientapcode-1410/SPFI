package com.smartpc.modules.pcbuilder.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.FieldErrorDTO;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.pcbuilder.dto.request.BuildItemInput;
import com.smartpc.modules.pcbuilder.dto.request.SaveBuildRequest;
import com.smartpc.modules.pcbuilder.dto.response.SavedBuildDTO;
import com.smartpc.modules.pcbuilder.entity.SavedBuild;
import com.smartpc.modules.pcbuilder.entity.SavedBuildComponent;
import com.smartpc.modules.pcbuilder.repository.SavedBuildComponentRepository;
import com.smartpc.modules.pcbuilder.repository.SavedBuildRepository;
import com.smartpc.modules.pcbuilder.validator.PCBuilderRequestValidator;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Quản lý 5 ô lưu cấu hình PC Builder theo tài khoản (WBS 7.5.7).
 */
@Service
@RequiredArgsConstructor
public class SavedBuildService {

    public static final int MAX_SLOTS = 5;
    public static final int MAX_NAME_LENGTH = 60;

    private final SavedBuildRepository savedBuildRepository;
    private final SavedBuildComponentRepository componentRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;
    private final PCBuilderRequestValidator requestValidator;

    @Transactional(readOnly = true)
    public List<SavedBuildDTO> list(String userId) {
        List<SavedBuild> builds = savedBuildRepository.findByUserIdOrderBySlotNoAsc(userId);
        if (builds.isEmpty()) {
            return Collections.emptyList();
        }

        Map<String, List<SavedBuildComponent>> componentsByBuild = componentRepository
                .findByProfileIdInOrderByProductIdAsc(builds.stream().map(SavedBuild::getProfileId).toList())
                .stream()
                .collect(Collectors.groupingBy(SavedBuildComponent::getProfileId));
        Map<String, Product> productById = fetchProducts(componentsByBuild.values().stream()
                .flatMap(List::stream)
                .map(SavedBuildComponent::getProductId)
                .collect(Collectors.toSet()));

        return builds.stream()
                .map(build -> toDto(
                        build,
                        componentsByBuild.getOrDefault(build.getProfileId(), Collections.emptyList()),
                        productById))
                .toList();
    }

    /**
     * Ghi cấu hình vào một ô. Cấu hình có xung đột, hết hàng hoặc ngừng bán vẫn lưu được;
     * việc chặn chỉ áp dụng khi thêm vào giỏ hàng.
     */
    @Transactional
    public SavedBuildDTO save(String userId, int slotNo, SaveBuildRequest request) {
        requireValidSlot(slotNo);
        String name = requireValidName(request != null ? request.getName() : null);
        Map<String, Integer> qtyMap = requestValidator.validateEvaluateItems(
                request != null ? request.getItems() : null, true);

        // Phải khóa trước mọi lệnh đọc khác: ô trống chưa có dòng để khóa, và snapshot chỉ được tạo sau khi có khóa.
        lockOwner(userId);

        Map<String, Product> productById = fetchProducts(qtyMap.keySet());
        requireAllProductsExist(qtyMap.keySet(), productById);

        SavedBuild build = savedBuildRepository.findByUserIdAndSlotNo(userId, slotNo).orElse(null);
        boolean replacing = build != null;
        if (replacing && !request.isOverwrite()) {
            throw new BusinessException(ErrorCode.SAVED_BUILD_SLOT_OCCUPIED);
        }
        if (!replacing) {
            build = SavedBuild.builder().userId(userId).slotNo(slotNo).build();
        }
        build.setProfileName(name);
        build.setSavedTotalPrice(calculateTotalPrice(qtyMap, productById));
        // Cột TIMESTAMP chỉ giữ tới giây; cắt sẵn để giá trị trả về khớp với lần đọc lại sau đó.
        build.setUpdatedAt(LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS));

        SavedBuild saved = persistSlot(build);
        if (replacing) {
            componentRepository.deleteByProfileId(saved.getProfileId());
        }

        List<SavedBuildComponent> components = qtyMap.entrySet().stream()
                .map(entry -> SavedBuildComponent.builder()
                        .profileId(saved.getProfileId())
                        .productId(entry.getKey())
                        .quantity(entry.getValue())
                        .build())
                .toList();
        componentRepository.saveAll(components);

        return toDto(saved, components, productById);
    }

    @Transactional
    public void delete(String userId, int slotNo) {
        requireValidSlot(slotNo);
        lockOwner(userId);
        SavedBuild build = savedBuildRepository.findByUserIdAndSlotNo(userId, slotNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.SAVED_BUILD_NOT_FOUND));
        // profile_components bị xóa theo nhờ ON DELETE CASCADE.
        savedBuildRepository.delete(build);
    }

    private SavedBuild persistSlot(SavedBuild build) {
        try {
            return savedBuildRepository.saveAndFlush(build);
        } catch (DataIntegrityViolationException ex) {
            throw new BusinessException(ErrorCode.SAVED_BUILD_SLOT_OCCUPIED);
        }
    }

    private void lockOwner(String userId) {
        userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
    }

    private void requireValidSlot(int slotNo) {
        if (slotNo < 1 || slotNo > MAX_SLOTS) {
            throw new BusinessException(ErrorCode.SAVED_BUILD_INVALID_SLOT);
        }
    }

    private String requireValidName(String rawName) {
        String name = rawName != null ? rawName.strip() : "";
        if (name.isEmpty() || name.length() > MAX_NAME_LENGTH) {
            String message = "Tên cấu hình phải từ 1 đến " + MAX_NAME_LENGTH + " ký tự";
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    message,
                    List.of(FieldErrorDTO.builder().field("name").message(message).build())
            );
        }
        return name;
    }

    private Map<String, Product> fetchProducts(Collection<String> productIds) {
        if (productIds.isEmpty()) {
            return Collections.emptyMap();
        }
        return productRepository.findAllWithCategoryByIds(productIds).stream()
                .collect(Collectors.toMap(Product::getProductId, Function.identity(), (a, b) -> a, LinkedHashMap::new));
    }

    private void requireAllProductsExist(Collection<String> productIds, Map<String, Product> productById) {
        List<FieldErrorDTO> missing = productIds.stream()
                .filter(id -> !productById.containsKey(id))
                .map(id -> FieldErrorDTO.builder()
                        .field(id)
                        .message("Linh kiện không tồn tại: " + id)
                        .build())
                .toList();
        if (!missing.isEmpty()) {
            throw new BusinessException(
                    ErrorCode.BUILDER_PRODUCT_UNAVAILABLE,
                    "Một hoặc nhiều linh kiện không tồn tại, không thể lưu cấu hình",
                    missing
            );
        }
    }

    private long calculateTotalPrice(Map<String, Integer> qtyMap, Map<String, Product> productById) {
        long total = 0L;
        for (Map.Entry<String, Integer> entry : qtyMap.entrySet()) {
            Integer price = productById.get(entry.getKey()).getPrice();
            total += (price != null ? Math.max(0L, price.longValue()) : 0L) * entry.getValue();
        }
        return total;
    }

    private SavedBuildDTO toDto(
            SavedBuild build,
            List<SavedBuildComponent> components,
            Map<String, Product> productById
    ) {
        List<BuildItemInput> items = components.stream()
                .map(component -> BuildItemInput.builder()
                        .productId(component.getProductId())
                        .quantity(component.getQuantity())
                        .slotCode(resolveSlotCode(productById.get(component.getProductId())))
                        .build())
                .toList();
        return SavedBuildDTO.builder()
                .slotNo(build.getSlotNo())
                .name(build.getProfileName())
                .itemsCount(items.size())
                .savedTotalPrice(build.getSavedTotalPrice() != null ? build.getSavedTotalPrice() : 0L)
                .updatedAt(build.getUpdatedAt().atZone(ZoneId.systemDefault()).toInstant())
                .items(items)
                .build();
    }

    private String resolveSlotCode(Product product) {
        if (product == null || product.getCategory() == null || product.getCategory().getCategoryCode() == null) {
            return null;
        }
        return product.getCategory().getCategoryCode().trim().toUpperCase();
    }
}
