package com.smartpc.modules.order.model;

/** Người thực hiện một thay đổi trên đơn hàng, dùng để ghi lịch sử đơn. */
public record OrderActor(OrderActorType type, String userId, String name) {

    private static final String DEFAULT_ADMIN_NAME = "Quản trị viên";

    public static OrderActor system() {
        return new OrderActor(OrderActorType.SYSTEM, null, "Hệ thống");
    }

    public static OrderActor admin(String userId, String name) {
        String displayName = name == null || name.isBlank() ? DEFAULT_ADMIN_NAME : name.trim();
        return new OrderActor(OrderActorType.ADMIN, userId, displayName);
    }

    /** {@code userId} là {@code null} với khách vãng lai. */
    public static OrderActor customer(String userId, String name) {
        String displayName = name == null || name.isBlank() ? "Khách hàng" : name.trim();
        return new OrderActor(OrderActorType.CUSTOMER, userId, displayName);
    }
}
