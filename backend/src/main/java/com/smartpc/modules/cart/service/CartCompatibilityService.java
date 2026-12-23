package com.smartpc.modules.cart.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.dto.request.CartEvaluateRequest.CartItemInput;
import com.smartpc.modules.cart.dto.response.CartEvaluationResponseDTO;
import com.smartpc.modules.cart.dto.response.CartEvaluationResponseDTO.PowerTelemetryDTO;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.pcbuilder.model.BuilderSlotCode;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.ruleengine.calculator.AggregateCalculator;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import com.smartpc.modules.ruleengine.model.ProductItemContext;
import com.smartpc.modules.ruleengine.service.CompatibilityService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CartCompatibilityService {

    private static final int MIN_RECOMMENDED_PSU_W = 450;
    private static final double PSU_HEADROOM_FACTOR = 1.35;
    private static final double PSU_STEP_W = 50.0;

    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final ProductRepository productRepository;
    private final CompatibilityService compatibilityService;
    private final AggregateCalculator aggregateCalculator;

    private static final int MAX_CART_DISTINCT_ITEMS = 30;
    private static final int MAX_ITEM_QUANTITY = 16;

    public CartEvaluationResponseDTO evaluateSelectedCartItems(String userId, List<String> productIdsOverride) {
        return evaluateSelectedCartItems(userId, null, productIdsOverride);
    }

    public CartEvaluationResponseDTO evaluateSelectedCartItems(
            String userIdOrNull,
            List<CartItemInput> itemsOverride,
            List<String> productIdsOverride
    ) {
        Map<String, Integer> qtyMap = new LinkedHashMap<>();

        if (itemsOverride != null && !itemsOverride.isEmpty()) {
            for (CartItemInput item : itemsOverride) {
                if (item == null || item.getProductId() == null || item.getProductId().isBlank()) {
                    continue;
                }
                int qty = item.getQuantity() != null ? item.getQuantity() : 1;
                if (qty < 1 || qty > MAX_ITEM_QUANTITY) {
                    throw new BusinessException(ErrorCode.CART_QUANTITY_INVALID);
                }
                String pid = item.getProductId().trim();
                int merged = qtyMap.merge(pid, qty, Integer::sum);
                if (merged > MAX_ITEM_QUANTITY) {
                    throw new BusinessException(ErrorCode.CART_QUANTITY_INVALID);
                }
            }
            if (qtyMap.size() > MAX_CART_DISTINCT_ITEMS) {
                throw new BusinessException(ErrorCode.CART_MAX_ITEMS_EXCEEDED);
            }
        } else if (productIdsOverride != null && !productIdsOverride.isEmpty()) {
            for (String pid : productIdsOverride) {
                if (pid != null && !pid.isBlank()) {
                    int merged = qtyMap.merge(pid.trim(), 1, Integer::sum);
                    if (merged > MAX_ITEM_QUANTITY) {
                        throw new BusinessException(ErrorCode.CART_QUANTITY_INVALID);
                    }
                }
            }
            if (qtyMap.size() > MAX_CART_DISTINCT_ITEMS) {
                throw new BusinessException(ErrorCode.CART_MAX_ITEMS_EXCEEDED);
            }
        } else if (userIdOrNull != null && !userIdOrNull.isBlank()) {
            Optional<Cart> cartOpt = cartRepository.findByUserId(userIdOrNull);
            if (cartOpt.isPresent()) {
                List<CartItem> selectedItems = cartItemRepository.findSelectedWithProductByCartId(cartOpt.get().getCartId());
                for (CartItem item : selectedItems) {
                    if (item == null || item.getProduct() == null) {
                        continue;
                    }
                    Product product = item.getProduct();
                    boolean isActive = Boolean.TRUE.equals(product.getIsActive()) && product.getDeletedAt() == null;
                    if (!isActive) {
                        continue;
                    }
                    int qty = item.getQuantity() != null ? Math.max(1, item.getQuantity()) : 1;
                    qtyMap.put(product.getProductId(), qty);
                }
            }
        }

        return evaluateProductQuantities(qtyMap);
    }

    public CartEvaluationResponseDTO evaluateProductQuantities(Map<String, Integer> qtyMap) {
        if (qtyMap == null || qtyMap.isEmpty()) {
            return buildEmptyEvaluation();
        }

        CompatibilityService.validateRequestBounds(qtyMap);

        List<Product> fetched = productRepository.findAllActiveWithCategoryByIds(qtyMap.keySet());
        List<Product> products = fetched != null ? fetched : Collections.emptyList();

        Set<String> foundIds = products.stream()
                .filter(Objects::nonNull)
                .map(Product::getProductId)
                .collect(Collectors.toSet());
        List<String> unresolvedIds = qtyMap.keySet().stream()
                .filter(id -> !foundIds.contains(id))
                .toList();

        if (products.isEmpty()) {
            return buildEmptyEvaluation();
        }

        List<ProductItemContext> contexts = new ArrayList<>(products.size());
        Map<String, Integer> orderedQtyById = new LinkedHashMap<>();
        boolean hasHardwareItems = false;
        int selectedPsuWattageW = 0;
        int gpuMinPsuW = 0;
        List<String> builderItemPairs = new ArrayList<>();

        for (Product product : products) {
            if (product == null || product.getProductId() == null) {
                continue;
            }
            String categoryCode = resolveCategoryCode(product);
            int qty = Math.max(1, qtyMap.getOrDefault(product.getProductId(), 1));
            orderedQtyById.put(product.getProductId(), qty);

            if (BuilderSlotCode.fromCode(categoryCode).isPresent()) {
                hasHardwareItems = true;
            }
            if (BuilderSlotCode.isValidBuilderSlotOrPeripheral(categoryCode)) {
                builderItemPairs.add(product.getProductId() + ":" + qty);
            }

            if ("PSU".equals(categoryCode) && product.getSpecs() != null) {
                int rated = extractInt(product.getSpecs().get("rated_wattage_w"), 0);
                if (rated > selectedPsuWattageW) {
                    selectedPsuWattageW = rated;
                }
            }
            if ("GPU".equals(categoryCode) && product.getSpecs() != null) {
                int rec = extractInt(product.getSpecs().get("recommended_psu_w"), 0);
                if (rec > gpuMinPsuW) {
                    gpuMinPsuW = rec;
                }
            }

            Map<String, Object> defensiveSpecs = product.getSpecs() != null
                    ? new LinkedHashMap<>(product.getSpecs())
                    : new LinkedHashMap<>();

            contexts.add(ProductItemContext.builder()
                    .productId(product.getProductId())
                    .productName(product.getName())
                    .categoryCode(categoryCode)
                    .specs(defensiveSpecs)
                    .quantity(qty)
                    .build());
        }

        CompatibilityResult rawResult = compatibilityService.evaluateContexts(contexts, unresolvedIds);
        CompatibilityResult compatibility = normalizeResult(rawResult, unresolvedIds);

        Set<String> violatingIds = new LinkedHashSet<>();
        collectViolatingProductIds(compatibility.getErrors(), violatingIds);
        collectViolatingProductIds(compatibility.getWarnings(), violatingIds);

        double estimatedTdpW = 0.0;
        int recommendedPsuW = 0;
        Integer selectedPsuObj = selectedPsuWattageW > 0 ? selectedPsuWattageW : null;
        Double psuLoadPercent = null;
        String powerStatus = "NO_PSU";

        if (hasHardwareItems) {
            Map<String, Object> aggregates = aggregateCalculator.calculateAggregates(contexts);
            double rawTdp = extractDouble(
                    aggregates.get(AggregateCalculator.SYSTEM_CATEGORY + ":" + AggregateCalculator.TOTAL_TDP_KEY),
                    0.0
            );
            estimatedTdpW = Math.round(rawTdp * 10.0) / 10.0;
            int headroomW = (int) (Math.ceil((estimatedTdpW * PSU_HEADROOM_FACTOR) / PSU_STEP_W) * PSU_STEP_W);
            recommendedPsuW = Math.max(MIN_RECOMMENDED_PSU_W, Math.max(headroomW, gpuMinPsuW));

            if (selectedPsuObj != null && selectedPsuObj > 0) {
                double load = (estimatedTdpW / selectedPsuObj) * 100.0;
                psuLoadPercent = Math.round(load * 10.0) / 10.0;
                if (load > 90.0) {
                    powerStatus = "OVERLOAD";
                } else if (load > 75.0) {
                    powerStatus = "TIGHT";
                } else {
                    powerStatus = "SAFE";
                }
            }
        }

        String builderFixUrl = builderItemPairs.isEmpty()
                ? "/builder"
                : "/builder?items=" + String.join(",", builderItemPairs);

        boolean requiresBypass = compatibility.getErrors() != null && !compatibility.getErrors().isEmpty();

        return CartEvaluationResponseDTO.builder()
                .compatibility(compatibility)
                .violatingProductIds(new ArrayList<>(violatingIds))
                .requiresBypassOnCheckout(requiresBypass)
                .hasHardwareItems(hasHardwareItems)
                .powerTelemetry(PowerTelemetryDTO.builder()
                        .estimatedTdpW(estimatedTdpW)
                        .recommendedPsuW(recommendedPsuW)
                        .selectedPsuWattageW(selectedPsuObj)
                        .psuLoadPercent(psuLoadPercent)
                        .powerStatus(powerStatus)
                        .build())
                .builderFixUrl(builderFixUrl)
                .build();
    }

    private CartEvaluationResponseDTO buildEmptyEvaluation() {
        return CartEvaluationResponseDTO.builder()
                .compatibility(CompatibilityResult.builder()
                        .isCompatible(true)
                        .errors(new ArrayList<>())
                        .warnings(new ArrayList<>())
                        .info(new ArrayList<>())
                        .unresolvedProductIds(new ArrayList<>())
                        .build())
                .violatingProductIds(new ArrayList<>())
                .requiresBypassOnCheckout(false)
                .hasHardwareItems(false)
                .powerTelemetry(PowerTelemetryDTO.builder()
                        .estimatedTdpW(0.0)
                        .recommendedPsuW(0)
                        .selectedPsuWattageW(null)
                        .psuLoadPercent(null)
                        .powerStatus("NO_PSU")
                        .build())
                .builderFixUrl("/builder")
                .build();
    }

    private CompatibilityResult normalizeResult(CompatibilityResult raw, List<String> unresolved) {
        if (raw == null) {
            return CompatibilityResult.builder()
                    .isCompatible(true)
                    .errors(new ArrayList<>())
                    .warnings(new ArrayList<>())
                    .info(new ArrayList<>())
                    .unresolvedProductIds(unresolved != null ? unresolved : new ArrayList<>())
                    .build();
        }
        List<ViolationDetail> errors = raw.getErrors() != null ? raw.getErrors() : Collections.emptyList();
        List<ViolationDetail> warnings = raw.getWarnings() != null ? raw.getWarnings() : Collections.emptyList();
        List<ViolationDetail> info = raw.getInfo() != null ? raw.getInfo() : Collections.emptyList();
        return CompatibilityResult.builder()
                .isCompatible(raw.isCompatible() && errors.isEmpty())
                .errors(errors)
                .warnings(warnings)
                .info(info)
                .unresolvedProductIds(raw.getUnresolvedProductIds() != null ? raw.getUnresolvedProductIds() : unresolved)
                .build();
    }

    private void collectViolatingProductIds(List<ViolationDetail> violations, Set<String> target) {
        if (violations == null) {
            return;
        }
        for (ViolationDetail v : violations) {
            if (v == null) {
                continue;
            }
            if (v.getSourceProduct() != null && v.getSourceProduct().getId() != null && !v.getSourceProduct().getId().isBlank()) {
                target.add(v.getSourceProduct().getId());
            }
            if (v.getTargetProduct() != null && v.getTargetProduct().getId() != null && !v.getTargetProduct().getId().isBlank()) {
                target.add(v.getTargetProduct().getId());
            }
        }
    }

    private String resolveCategoryCode(Product product) {
        if (product != null && product.getCategory() != null && product.getCategory().getCategoryCode() != null) {
            return product.getCategory().getCategoryCode().trim().toUpperCase();
        }
        return "UNKNOWN";
    }

    private int extractInt(Object value, int defaultVal) {
        if (value == null) return defaultVal;
        if (value instanceof Number n) {
            double d = n.doubleValue();
            return Double.isFinite(d) ? n.intValue() : defaultVal;
        }
        try {
            return (int) Math.round(Double.parseDouble(value.toString().trim()));
        } catch (NumberFormatException e) {
            return defaultVal;
        }
    }

    private double extractDouble(Object value, double defaultVal) {
        if (value == null) return defaultVal;
        if (value instanceof Number n) {
            double d = n.doubleValue();
            return Double.isFinite(d) ? d : defaultVal;
        }
        try {
            double d = Double.parseDouble(value.toString().trim());
            return Double.isFinite(d) ? d : defaultVal;
        } catch (NumberFormatException e) {
            return defaultVal;
        }
    }
}
