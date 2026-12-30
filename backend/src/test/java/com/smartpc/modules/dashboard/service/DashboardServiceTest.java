package com.smartpc.modules.dashboard.service;

import com.smartpc.modules.dashboard.dto.DashboardDTO;
import com.smartpc.modules.dashboard.dto.DashboardDTO.RevenuePoint;
import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.model.PeriodRange;
import com.smartpc.modules.dashboard.repository.DashboardReadRepository;
import com.smartpc.modules.dashboard.repository.DashboardReadRepository.RevenueSlice;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository.CheckTotal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DashboardServiceTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 3, 14, 5);

    private final DashboardReadRepository readRepository = mock(DashboardReadRepository.class);
    private final CompatCheckStatsRepository statsRepository = mock(CompatCheckStatsRepository.class);
    private final DashboardService service = new DashboardService(readRepository, statsRepository, 5);
    private final PeriodRange month = DashboardPeriod.THIS_MONTH.resolve(NOW);

    @BeforeEach
    void setUp() {
        when(statsRepository.sumChecks(any(), any())).thenReturn(new CheckTotal(0, 0));
    }

    @Test
    @DisplayName("TC-UC8-03: Tăng trưởng làm tròn 1 chữ số, null khi kỳ trước bằng 0")
    void computesGrowth() {
        when(readRepository.sumRevenueByHour(month.from(), month.to()))
                .thenReturn(List.of(new RevenueSlice(NOW, 152_300_000L, 12)));

        when(readRepository.sumRevenue(month.previousFrom(), month.previousTo())).thenReturn(120_000_000L);
        assertEquals(new BigDecimal("26.9"), build().revenue().growthPercent());

        when(readRepository.sumRevenue(month.previousFrom(), month.previousTo())).thenReturn(304_600_000L);
        assertEquals(new BigDecimal("-50.0"), build().revenue().growthPercent());

        when(readRepository.sumRevenue(month.previousFrom(), month.previousTo())).thenReturn(0L);
        assertNull(build().revenue().growthPercent());
    }

    @Test
    @DisplayName("TC-UC8-03: Chuỗi biểu đồ gộp theo ngày, mốc trống bằng 0, tổng khớp thẻ doanh thu")
    void fillsSeries() {
        when(readRepository.sumRevenueByHour(month.from(), month.to())).thenReturn(List.of(
                new RevenueSlice(LocalDateTime.of(2026, 12, 1, 0, 30), 100, 1),
                new RevenueSlice(LocalDateTime.of(2026, 12, 1, 23, 30), 50, 2),
                new RevenueSlice(LocalDateTime.of(2026, 12, 3, 9, 0), 7, 1)));

        DashboardDTO data = build();

        assertEquals(List.of(
                new RevenuePoint(LocalDateTime.of(2026, 12, 1, 0, 0), 150, 3),
                new RevenuePoint(LocalDateTime.of(2026, 12, 2, 0, 0), 0, 0),
                new RevenuePoint(LocalDateTime.of(2026, 12, 3, 0, 0), 7, 1)), data.revenueSeries().points());
        assertEquals(157, data.revenue().total());
        assertEquals(4, data.revenue().paidOrderCount());
    }

    @Test
    @DisplayName("TC-UC8-03: Năm nay có mốc theo tháng, hôm nay có mốc theo giờ")
    void usesGranularityOfPeriod() {
        PeriodRange year = DashboardPeriod.THIS_YEAR.resolve(NOW);
        when(readRepository.sumRevenueByHour(year.from(), year.to()))
                .thenReturn(List.of(new RevenueSlice(LocalDateTime.of(2026, 11, 30, 23, 0), 9, 1)));
        List<RevenuePoint> months = service.build(DashboardPeriod.THIS_YEAR, year, 10).revenueSeries().points();
        assertEquals(12, months.size());
        assertEquals(new RevenuePoint(LocalDateTime.of(2026, 11, 1, 0, 0), 9, 1), months.get(10));

        PeriodRange today = DashboardPeriod.TODAY.resolve(NOW);
        assertEquals(15, service.build(DashboardPeriod.TODAY, today, 10).revenueSeries().points().size());
    }

    @Test
    @DisplayName("TC-UC8-05: Luôn đủ 5 trạng thái, tỷ lệ tương thích null khi chưa có lượt kiểm tra")
    void fillsMissingStatusesAndCompatibility() {
        when(readRepository.countOrdersByStatus(month.from(), month.to()))
                .thenReturn(Map.of(OrderStatus.SHIPPING, 4L));
        DashboardDTO empty = build();
        assertEquals(List.of(0L, 0L, 4L, 0L, 0L), empty.orders().byStatus().stream().map(s -> s.count()).toList());
        assertEquals(4, empty.orders().total());
        assertNull(empty.compatibility().compatiblePercent());

        when(statsRepository.sumChecks(month.from().toLocalDate(), month.to().toLocalDate()))
                .thenReturn(new CheckTotal(400, 370));
        assertEquals(new BigDecimal("92.5"), build().compatibility().compatiblePercent());
    }

    private DashboardDTO build() {
        return service.build(DashboardPeriod.THIS_MONTH, month, 10);
    }
}
