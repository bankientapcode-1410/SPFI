package com.smartpc.modules.dashboard.service;

import com.smartpc.modules.dashboard.dto.DashboardDTO;
import com.smartpc.modules.dashboard.dto.DashboardDTO.Compatibility;
import com.smartpc.modules.dashboard.dto.DashboardDTO.LowStock;
import com.smartpc.modules.dashboard.dto.DashboardDTO.Orders;
import com.smartpc.modules.dashboard.dto.DashboardDTO.Revenue;
import com.smartpc.modules.dashboard.dto.DashboardDTO.RevenuePoint;
import com.smartpc.modules.dashboard.dto.DashboardDTO.RevenueSeries;
import com.smartpc.modules.dashboard.dto.DashboardDTO.StatusCount;
import com.smartpc.modules.dashboard.dto.DashboardDTO.TopViolation;
import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.model.PeriodRange;
import com.smartpc.modules.dashboard.model.SeriesGranularity;
import com.smartpc.modules.dashboard.repository.DashboardReadRepository;
import com.smartpc.modules.dashboard.repository.DashboardReadRepository.RevenueSlice;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository.CheckTotal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Gom số liệu Dashboard. Trang web, Excel và PDF đều lấy số từ đây (DD-UC8 §4). */
@Service
public class DashboardService {

    private static final int TOP_LIMIT = 5;
    private static final int LOW_STOCK_PREVIEW = 10;

    private final DashboardReadRepository readRepository;
    private final CompatCheckStatsRepository compatStatsRepository;
    private final int lowStockThreshold;

    public DashboardService(DashboardReadRepository readRepository,
                            CompatCheckStatsRepository compatStatsRepository,
                            @Value("${smartpc.dashboard.low-stock-threshold:5}") int lowStockThreshold) {
        this.readRepository = readRepository;
        this.compatStatsRepository = compatStatsRepository;
        this.lowStockThreshold = lowStockThreshold;
    }

    /** REPEATABLE_READ để mọi truy vấn của một báo cáo thấy cùng một thời điểm dữ liệu. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public DashboardDTO getDashboard(DashboardPeriod period) {
        return build(period, period.resolve(LocalDateTime.now()), LOW_STOCK_PREVIEW);
    }

    /** Chạy trong transaction của nơi gọi. */
    DashboardDTO build(DashboardPeriod period, PeriodRange range, int lowStockLimit) {
        List<RevenuePoint> points = toSeries(readRepository.sumRevenueByHour(range.from(), range.to()), range);
        long total = points.stream().mapToLong(RevenuePoint::revenue).sum();
        long paidOrders = points.stream().mapToLong(RevenuePoint::orderCount).sum();
        long previousTotal = readRepository.sumRevenue(range.previousFrom(), range.previousTo());

        return new DashboardDTO(
                period,
                range.from().toLocalDate(),
                range.to().toLocalDate(),
                range.to(),
                new Revenue(total, previousTotal, growthPercent(total, previousTotal), paidOrders),
                new RevenueSeries(range.granularity(), points),
                countOrders(range),
                readRepository.findTopProducts(range.from(), range.to(), TOP_LIMIT),
                new LowStock(lowStockThreshold, readRepository.countLowStock(lowStockThreshold),
                        readRepository.findLowStock(lowStockThreshold, lowStockLimit)),
                compatibility(range.from().toLocalDate(), range.to().toLocalDate())
        );
    }

    private Orders countOrders(PeriodRange range) {
        Map<OrderStatus, Long> counts = readRepository.countOrdersByStatus(range.from(), range.to());
        List<StatusCount> byStatus = Arrays.stream(OrderStatus.values())
                .map(status -> new StatusCount(status, counts.getOrDefault(status, 0L)))
                .toList();
        return new Orders(byStatus.stream().mapToLong(StatusCount::count).sum(), byStatus);
    }

    private Compatibility compatibility(LocalDate from, LocalDate to) {
        CheckTotal checks = compatStatsRepository.sumChecks(from, to);
        BigDecimal percent = checks.totalChecks() == 0
                ? null
                : percent(checks.compatibleChecks(), checks.totalChecks());
        List<TopViolation> violations = compatStatsRepository.findTopViolations(from, to, TOP_LIMIT).stream()
                .map(v -> new TopViolation(v.ruleId(), v.ruleName(), v.count()))
                .toList();
        return new Compatibility(checks.totalChecks(), checks.compatibleChecks(), percent, violations);
    }

    /** Xếp doanh thu vào từng mốc, mốc không có đơn thì bằng 0, dừng ở mốc chứa thời điểm lập báo cáo. */
    private static List<RevenuePoint> toSeries(List<RevenueSlice> slices, PeriodRange range) {
        SeriesGranularity granularity = range.granularity();
        Map<LocalDateTime, long[]> buckets = new HashMap<>();
        for (RevenueSlice slice : slices) {
            long[] sum = buckets.computeIfAbsent(granularity.bucketStart(slice.firstPaidAt()), key -> new long[2]);
            sum[0] += slice.revenue();
            sum[1] += slice.orderCount();
        }
        LocalDateTime last = granularity.bucketStart(range.to());
        List<RevenuePoint> points = new ArrayList<>();
        for (LocalDateTime start = range.from(); !start.isAfter(last); start = granularity.next(start)) {
            long[] sum = buckets.getOrDefault(start, new long[2]);
            points.add(new RevenuePoint(start, sum[0], sum[1]));
        }
        return points;
    }

    private static BigDecimal growthPercent(long total, long previousTotal) {
        return previousTotal == 0 ? null : percent(total - previousTotal, previousTotal);
    }

    private static BigDecimal percent(long part, long whole) {
        return BigDecimal.valueOf(part).multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(whole), 1, RoundingMode.HALF_UP);
    }
}
