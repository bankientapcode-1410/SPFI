package com.smartpc.common.exception;

import lombok.Getter;
import org.springframework.http.HttpStatus;

@Getter
public enum ErrorCode {

    // General & System Error Codes
    VALIDATION_ERROR(HttpStatus.BAD_REQUEST, "Dữ liệu đầu vào không hợp lệ"),
    INTERNAL_SERVER_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau"),
    RESOURCE_NOT_FOUND(HttpStatus.NOT_FOUND, "Không tìm thấy tài nguyên yêu cầu"),
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "Yêu cầu xác thực tài khoản"),
    FORBIDDEN(HttpStatus.FORBIDDEN, "Bạn không có quyền thực hiện thao tác này"),
    BAD_REQUEST(HttpStatus.BAD_REQUEST, "Yêu cầu không hợp lệ"),

    // Product & Category Subsystem (UC5 & UC1a)
    PROD_NOT_FOUND(HttpStatus.NOT_FOUND, "Không tìm thấy thông tin sản phẩm hoặc sản phẩm đã ngừng kinh doanh"),
    PROD_CATEGORY_NOT_FOUND(HttpStatus.NOT_FOUND, "Danh mục không tồn tại"),
    PROD_CATEGORY_NOT_LEAF(HttpStatus.BAD_REQUEST, "Gắn sản phẩm vào danh mục nhóm hoặc danh mục chưa có schema thông số kỹ thuật"),
    PROD_INVALID_SPECS(HttpStatus.BAD_REQUEST, "Thông số kỹ thuật linh kiện không hợp lệ đối với danh mục này"),
    PROD_INVALID_FILTER(HttpStatus.BAD_REQUEST, "Tham số lọc, sắp xếp hoặc phân trang không hợp lệ"),
    PROD_CONCURRENT_MODIFICATION(HttpStatus.CONFLICT, "Sản phẩm đã được người khác cập nhật. Vui lòng tải lại dữ liệu mới nhất"),
    PROD_CATEGORY_CODE_EXISTS(HttpStatus.CONFLICT, "Mã danh mục đã tồn tại trong hệ thống"),
    PROD_CATEGORY_CODE_IMMUTABLE(HttpStatus.BAD_REQUEST, "Mã danh mục là bất biến, không được phép thay đổi"),
    PROD_CATEGORY_CIRCULAR_REF(HttpStatus.BAD_REQUEST, "Không thể chọn danh mục này làm cha vì sẽ tạo vòng lặp quan hệ"),
    PROD_CATEGORY_INVALID_PARENT(HttpStatus.BAD_REQUEST, "Cây danh mục tối đa 2 cấp hoặc danh mục cha đang chứa sản phẩm"),
    PROD_CATEGORY_HAS_CHILDREN(HttpStatus.CONFLICT, "Không thể xóa danh mục đang chứa danh mục con"),
    PROD_CATEGORY_HAS_PRODUCTS(HttpStatus.CONFLICT, "Không thể xóa danh mục đang có sản phẩm liên kết"),
    PROD_CATEGORY_IN_USE_BY_RULES(HttpStatus.CONFLICT, "Không thể xóa danh mục đang được tham chiếu bởi luật tương thích"),
    PROD_OUT_OF_STOCK(HttpStatus.CONFLICT, "Sản phẩm đã hết hàng hoặc không đủ số lượng tồn kho"),
    PROD_SYNC_IN_PROGRESS(HttpStatus.CONFLICT, "Sản phẩm đang trong quá trình đồng bộ vector, vui lòng thử lại sau ít phút"),
    PROD_BATCH_TOO_LARGE(HttpStatus.BAD_REQUEST, "Số lượng sản phẩm yêu cầu đồng bộ vượt quá giới hạn tối đa cho phép"),
    PROD_AI_GATEWAY_ERROR(HttpStatus.BAD_GATEWAY, "Không thể kết nối đến dịch vụ AI Embedding"),
    PROD_AI_GATEWAY_TIMEOUT(HttpStatus.GATEWAY_TIMEOUT, "Dịch vụ AI Embedding phản hồi quá chậm (quá thời gian chờ)"),

    // Core Rule Engine Subsystem (UC6)
    RULE_NOT_FOUND(HttpStatus.NOT_FOUND, "Không tìm thấy quy tắc tương thích yêu cầu"),
    RULE_SELF_REFERENCE(HttpStatus.BAD_REQUEST, "Danh mục nguồn và danh mục đích không được trùng nhau"),
    RULE_INVALID_CATEGORY(HttpStatus.BAD_REQUEST, "Danh mục nguồn hoặc đích không tồn tại hoặc chưa hỗ trợ thông số kỹ thuật"),
    RULE_INVALID_SPEC_KEY(HttpStatus.BAD_REQUEST, "Khóa thông số kỹ thuật không đúng định dạng snake_case hoặc dùng khóa tổng hợp sai vị trí"),
    RULE_UNKNOWN_AGGREGATE_KEY(HttpStatus.BAD_REQUEST, "Khóa tổng hợp động không được hỗ trợ bởi Rule Engine"),
    RULE_INCOMPATIBLE_OPERATOR(HttpStatus.BAD_REQUEST, "Toán tử so sánh không tương thích với khóa thông số hoặc kiểu dữ liệu"),
    RULE_INVALID_TEMPLATE_SYNTAX(HttpStatus.BAD_REQUEST, "Mẫu thông báo lỗi phải từ 10 đến 500 ký tự và có cặp dấu ngoặc nhọn '{}' cân bằng"),
    RULE_UNKNOWN_PLACEHOLDER(HttpStatus.BAD_REQUEST, "Mẫu thông báo lỗi chứa biến nội suy không nằm trong danh sách hỗ trợ"),
    RULE_DUPLICATE_DEFINITION(HttpStatus.CONFLICT, "Quy tắc tương thích với cùng cặp danh mục, khóa thông số và toán tử này đã tồn tại"),
    RULE_DRY_RUN_EMPTY_PRODUCTS(HttpStatus.BAD_REQUEST, "Vui lòng chọn ít nhất một sản phẩm mẫu để chạy thử quy tắc"),
    RULE_CHECK_TOO_MANY_PRODUCTS(HttpStatus.BAD_REQUEST, "Số lượng sản phẩm khác nhau trong một lần kiểm tra tương thích vượt quá giới hạn cho phép"),
    RULE_CHECK_QUANTITY_EXCEEDED(HttpStatus.BAD_REQUEST, "Số lượng của một sản phẩm trong cấu hình vượt quá giới hạn cho phép"),

    // Auth & User Management Subsystem (UC0 & UC7)
    AUTH_INVALID_CREDENTIALS(HttpStatus.UNAUTHORIZED, "Email hoặc mật khẩu không chính xác"),
    AUTH_ACCOUNT_BANNED(HttpStatus.FORBIDDEN, "Tài khoản của bạn đã bị khóa do vi phạm chính sách. Vui lòng liên hệ Admin"),
    AUTH_ACCOUNT_TEMP_LOCKED(HttpStatus.LOCKED, "Tài khoản tạm thời bị khóa 15 phút do đăng nhập sai quá 5 lần liên tiếp"),
    AUTH_EMAIL_ALREADY_EXISTS(HttpStatus.CONFLICT, "Email đã được đăng ký sử dụng trong hệ thống"),
    AUTH_INVALID_TOKEN(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập không hợp lệ hoặc đã hết hạn"),
    AUTH_REFRESH_TOKEN_REVOKED(HttpStatus.UNAUTHORIZED, "Refresh token đã bị thu hồi hoặc hết hạn. Vui lòng đăng nhập lại"),
    AUTH_PASSWORD_MISMATCH(HttpStatus.BAD_REQUEST, "Mật khẩu hiện tại không chính xác"),
    AUTH_PASSWORD_CONFIRM_MISMATCH(HttpStatus.BAD_REQUEST, "Mật khẩu xác nhận không khớp"),
    AUTH_RESET_OTP_INVALID(HttpStatus.BAD_REQUEST, "Mã xác nhận (OTP) không chính xác hoặc đã hết hạn"),
    AUTH_OAUTH2_FAILED(HttpStatus.UNAUTHORIZED, "Xác thực qua mạng xã hội thất bại"),
    USER_NOT_FOUND(HttpStatus.NOT_FOUND, "Không tìm thấy tài khoản người dùng"),
    USER_SELF_LOCK_FORBIDDEN(HttpStatus.BAD_REQUEST, "Không thể tự khóa hoặc hạ quyền tài khoản Quản trị viên đang đăng nhập"),
    USER_LAST_ADMIN_FORBIDDEN(HttpStatus.CONFLICT, "Hệ thống phải giữ lại ít nhất một tài khoản Quản trị viên đang hoạt động");

    private final HttpStatus httpStatus;
    private final String defaultMessage;

    ErrorCode(HttpStatus httpStatus, String defaultMessage) {
        this.httpStatus = httpStatus;
        this.defaultMessage = defaultMessage;
    }

    public String getCode() {
        return this.name();
    }
}
