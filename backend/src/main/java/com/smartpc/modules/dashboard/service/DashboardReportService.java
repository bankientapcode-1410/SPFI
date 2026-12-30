package com.smartpc.modules.dashboard.service;

import com.smartpc.modules.dashboard.dto.DashboardDTO;
import com.smartpc.modules.dashboard.dto.DashboardDTO.LowStockProduct;
import com.smartpc.modules.dashboard.dto.DashboardDTO.RevenuePoint;
import com.smartpc.modules.dashboard.dto.DashboardDTO.StatusCount;
import com.smartpc.modules.dashboard.dto.DashboardDTO.TopProduct;
import com.smartpc.modules.dashboard.dto.DashboardDTO.TopViolation;
import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.model.PeriodRange;
import com.smartpc.modules.dashboard.model.SeriesGranularity;
import com.smartpc.modules.dashboard.repository.DashboardReadRepository;
import com.smartpc.modules.dashboard.repository.DashboardReadRepository.PaidOrderRow;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import lombok.RequiredArgsConstructor;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/** Dựng báo cáo Excel phục vụ đối soát (DD-UC8 §5.5). Không ghi thông tin cá nhân của khách. */
@Service
@RequiredArgsConstructor
public class DashboardReportService {

    private static final String NUMBER = "#,##0";
    private static final String PERCENT = "0.0\"%\"";
    private static final String DATE_TIME = "dd/mm/yyyy hh:mm";
    private static final String HEADER_FILL = "1A2332";

    private final DashboardService dashboardService;
    private final DashboardReadRepository readRepository;

    public record ReportFile(String fileName, byte[] content) {
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ReportFile buildWorkbook(DashboardPeriod period) {
        PeriodRange range = period.resolve(LocalDateTime.now());
        DashboardDTO data = dashboardService.build(period, range, Integer.MAX_VALUE);
        List<PaidOrderRow> paidOrders = readRepository.findPaidOrders(range.from(), range.to());
        Map<String, String> vnpayNumbers = readRepository.findVnpayTransactionNos(range.from(), range.to());

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (Workbook workbook = new Workbook(out, "MTPC", "1.0")) {
            writeSummary(workbook, data);
            writeRevenue(workbook, data);
            writePaidOrders(workbook, paidOrders, vnpayNumbers);
            writeTopProducts(workbook, data.topProducts());
            writeLowStock(workbook, data.lowStock().items());
            writeViolations(workbook, data.compatibility().topViolations());
        } catch (IOException ex) {
            throw new UncheckedIOException("Could not build dashboard report", ex);
        }
        return new ReportFile("Bao-cao-MTPC-" + data.fromDate() + "_" + data.toDate() + ".xlsx", out.toByteArray());
    }

    private static void writeSummary(Workbook workbook, DashboardDTO data) {
        Worksheet sheet = workbook.newWorksheet("Tổng quan");
        header(sheet, new String[]{"Chỉ số", "Giá trị"}, 36, 24);
        int row = 1;
        row = date(sheet, row, "Từ", data.fromDate().atStartOfDay());
        row = date(sheet, row, "Đến", data.generatedAt());
        row = date(sheet, row, "Lập lúc", data.generatedAt());
        row = number(sheet, row, "Doanh thu (đ)", data.revenue().total());
        row = number(sheet, row, "Doanh thu kỳ trước (đ)", data.revenue().previousTotal());
        row = percent(sheet, row, "Tăng trưởng", data.revenue().growthPercent());
        row = number(sheet, row, "Đơn đã thanh toán", data.revenue().paidOrderCount());
        row = number(sheet, row, "Đơn hàng mới", data.orders().total());
        for (StatusCount status : data.orders().byStatus()) {
            row = number(sheet, row, "Đơn hàng mới: " + statusLabel(status.status()), status.count());
        }
        row = number(sheet, row, "Lượt kiểm tra cấu hình", data.compatibility().totalChecks());
        row = number(sheet, row, "Lượt kiểm tra tương thích", data.compatibility().compatibleChecks());
        percent(sheet, row, "Tỷ lệ tương thích", data.compatibility().compatiblePercent());
    }

    private static void writeRevenue(Workbook workbook, DashboardDTO data) {
        Worksheet sheet = workbook.newWorksheet("Doanh thu");
        header(sheet, new String[]{"Thời gian", "Số đơn", "Doanh thu (đ)"}, 20, 12, 20);
        String format = bucketFormat(data.revenueSeries().granularity());
        int row = 1;
        for (RevenuePoint point : data.revenueSeries().points()) {
            sheet.value(row, 0, point.bucketStart());
            sheet.style(row, 0).format(format).set();
            number(sheet, row, 1, point.orderCount());
            number(sheet, row, 2, point.revenue());
            row++;
        }
        sheet.value(row, 0, "Tổng");
        number(sheet, row, 1, data.revenue().paidOrderCount());
        number(sheet, row, 2, data.revenue().total());
        bold(sheet, row, 3);
    }

    private static void writePaidOrders(Workbook workbook, List<PaidOrderRow> orders, Map<String, String> vnpayNumbers) {
        Worksheet sheet = workbook.newWorksheet("Đơn đã thanh toán");
        header(sheet, new String[]{"Mã đơn", "Ngày đặt", "Ngày thanh toán", "Trạng thái", "Phương thức",
                        "Mã giao dịch VNPAY", "Tạm tính (đ)", "Giảm giá (đ)", "Phí vận chuyển (đ)", "Tổng tiền (đ)"},
                24, 18, 18, 18, 26, 24, 16, 16, 18, 18);
        int row = 1;
        long[] totals = new long[4];
        for (PaidOrderRow order : orders) {
            sheet.value(row, 0, order.orderCode());
            dateTime(sheet, row, 1, order.createdAt());
            dateTime(sheet, row, 2, order.paidAt());
            sheet.value(row, 3, statusLabel(order.status()));
            sheet.value(row, 4, paymentLabel(order.paymentMethod()));
            sheet.value(row, 5, vnpayNumbers.getOrDefault(order.orderId(), ""));
            long[] amounts = {order.subtotal(), order.discount(), order.shippingFee(), order.total()};
            for (int i = 0; i < amounts.length; i++) {
                number(sheet, row, 6 + i, amounts[i]);
                totals[i] += amounts[i];
            }
            row++;
        }
        sheet.value(row, 0, "Tổng");
        for (int i = 0; i < totals.length; i++) {
            number(sheet, row, 6 + i, totals[i]);
        }
        bold(sheet, row, 10);
    }

    private static void writeTopProducts(Workbook workbook, List<TopProduct> products) {
        Worksheet sheet = workbook.newWorksheet("Bán chạy");
        header(sheet, new String[]{"Sản phẩm", "Danh mục", "Số lượng", "Tiền hàng (đ)"}, 48, 26, 12, 20);
        int row = 1;
        for (TopProduct product : products) {
            sheet.value(row, 0, product.name());
            sheet.value(row, 1, product.categoryName());
            number(sheet, row, 2, product.quantitySold());
            number(sheet, row, 3, product.amount());
            row++;
        }
    }

    private static void writeLowStock(Workbook workbook, List<LowStockProduct> products) {
        Worksheet sheet = workbook.newWorksheet("Sắp hết hàng");
        header(sheet, new String[]{"Sản phẩm", "Danh mục", "Tồn kho"}, 48, 26, 12);
        int row = 1;
        for (LowStockProduct product : products) {
            sheet.value(row, 0, product.name());
            sheet.value(row, 1, product.categoryName());
            number(sheet, row, 2, product.stockQuantity());
            row++;
        }
    }

    private static void writeViolations(Workbook workbook, List<TopViolation> violations) {
        Worksheet sheet = workbook.newWorksheet("Lỗi tương thích");
        header(sheet, new String[]{"Lỗi", "Số lượt"}, 48, 12);
        int row = 1;
        for (TopViolation violation : violations) {
            sheet.value(row, 0, violation.ruleName());
            number(sheet, row, 1, violation.count());
            row++;
        }
    }

    private static void header(Worksheet sheet, String[] titles, int... widths) {
        for (int column = 0; column < titles.length; column++) {
            sheet.value(0, column, titles[column]);
            sheet.width(column, widths[column]);
        }
        sheet.range(0, 0, 0, titles.length - 1).style().bold().fontColor("FFFFFF").fillColor(HEADER_FILL).set();
        sheet.freezePane(0, 1);
    }

    private static void bold(Worksheet sheet, int row, int columns) {
        for (int column = 0; column < columns; column++) {
            sheet.style(row, column).bold().set();
        }
    }

    private static int date(Worksheet sheet, int row, String label, LocalDateTime value) {
        sheet.value(row, 0, label);
        dateTime(sheet, row, 1, value);
        return row + 1;
    }

    private static int number(Worksheet sheet, int row, String label, long value) {
        sheet.value(row, 0, label);
        number(sheet, row, 1, value);
        return row + 1;
    }

    private static int percent(Worksheet sheet, int row, String label, BigDecimal value) {
        sheet.value(row, 0, label);
        if (value == null) {
            sheet.value(row, 1, "Chưa có dữ liệu");
        } else {
            sheet.value(row, 1, value);
            sheet.style(row, 1).format(PERCENT).set();
        }
        return row + 1;
    }

    private static void number(Worksheet sheet, int row, int column, long value) {
        sheet.value(row, column, value);
        sheet.style(row, column).format(NUMBER).set();
    }

    private static void dateTime(Worksheet sheet, int row, int column, LocalDateTime value) {
        if (value != null) {
            sheet.value(row, column, value);
            sheet.style(row, column).format(DATE_TIME).set();
        }
    }

    private static String bucketFormat(SeriesGranularity granularity) {
        return switch (granularity) {
            case HOUR -> DATE_TIME;
            case DAY -> "dd/mm/yyyy";
            case MONTH -> "mm/yyyy";
        };
    }

    private static String statusLabel(OrderStatus status) {
        return switch (status) {
            case PENDING -> "Chờ xác nhận";
            case CONFIRMED -> "Đã xác nhận";
            case SHIPPING -> "Đang giao hàng";
            case DELIVERED -> "Giao thành công";
            case CANCELLED -> "Đã hủy";
        };
    }

    private static String paymentLabel(PaymentMethod method) {
        return switch (method) {
            case COD -> "Thanh toán khi nhận hàng";
            case TRANSFER -> "Chuyển khoản VNPAY-QR";
            case CARD -> "Thẻ ngân hàng";
            case EWALLET -> "Ví điện tử";
            case INSTALLMENT -> "Trả góp";
        };
    }
}
