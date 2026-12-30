package com.smartpc.modules.dashboard;

import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.model.PeriodRange;
import com.smartpc.modules.dashboard.model.SeriesGranularity;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;

class DashboardPeriodTest {

    @ParameterizedTest(name = "{0}")
    @CsvSource({
            "TODAY,         2026-12-28T00:00, 2026-12-27T00:00, 2026-12-27T14:05, HOUR",
            "LAST_7_DAYS,   2026-12-22T00:00, 2026-12-15T00:00, 2026-12-21T14:05, DAY",
            "LAST_30_DAYS,  2026-11-29T00:00, 2026-10-30T00:00, 2026-11-28T14:05, DAY",
            "THIS_MONTH,    2026-12-01T00:00, 2026-11-01T00:00, 2026-11-28T14:05, DAY",
            "THIS_QUARTER,  2026-10-01T00:00, 2026-07-01T00:00, 2026-09-27T14:05, DAY",
            "THIS_YEAR,     2026-01-01T00:00, 2025-01-01T00:00, 2025-12-28T14:05, MONTH"
    })
    @DisplayName("TC-UC8-01: Mỗi kỳ có đúng khoảng thời gian, kỳ trước và mốc biểu đồ")
    void resolvesEveryPeriod(DashboardPeriod period, LocalDateTime from, LocalDateTime previousFrom,
                             LocalDateTime previousTo, SeriesGranularity granularity) {
        LocalDateTime now = LocalDateTime.of(2026, 12, 28, 14, 5);
        assertEquals(new PeriodRange(from, now, previousFrom, previousTo, granularity), period.resolve(now));
    }

    @Test
    @DisplayName("TC-UC8-02: Kỳ trước ngắn hơn thì dừng ở đầu kỳ này, không lấn sang")
    void clampsShorterPreviousPeriod() {
        PeriodRange month = DashboardPeriod.THIS_MONTH.resolve(LocalDateTime.of(2026, 3, 31, 9, 0));
        assertEquals(LocalDateTime.of(2026, 2, 1, 0, 0), month.previousFrom());
        assertEquals(LocalDateTime.of(2026, 3, 1, 0, 0), month.previousTo());

        PeriodRange leapYear = DashboardPeriod.THIS_YEAR.resolve(LocalDateTime.of(2028, 12, 31, 23, 0));
        assertEquals(LocalDateTime.of(2028, 1, 1, 0, 0), leapYear.previousTo());
    }
}
