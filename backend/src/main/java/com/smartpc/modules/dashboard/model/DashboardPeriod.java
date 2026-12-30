package com.smartpc.modules.dashboard.model;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** Các mốc thời gian của Dashboard (DD-UC8 §5.1). */
public enum DashboardPeriod {
    TODAY,
    LAST_7_DAYS,
    LAST_30_DAYS,
    THIS_MONTH,
    THIS_QUARTER,
    THIS_YEAR;

    public PeriodRange resolve(LocalDateTime now) {
        LocalDate today = now.toLocalDate();
        return switch (this) {
            case TODAY -> range(today, today.minusDays(1), now, SeriesGranularity.HOUR);
            case LAST_7_DAYS -> range(today.minusDays(6), today.minusDays(13), now, SeriesGranularity.DAY);
            case LAST_30_DAYS -> range(today.minusDays(29), today.minusDays(59), now, SeriesGranularity.DAY);
            case THIS_MONTH -> {
                LocalDate first = today.withDayOfMonth(1);
                yield range(first, first.minusMonths(1), now, SeriesGranularity.DAY);
            }
            case THIS_QUARTER -> {
                LocalDate first = today.withDayOfMonth(1).withMonth((today.getMonthValue() - 1) / 3 * 3 + 1);
                yield range(first, first.minusMonths(3), now, SeriesGranularity.DAY);
            }
            case THIS_YEAR -> {
                LocalDate first = today.withDayOfYear(1);
                yield range(first, first.minusYears(1), now, SeriesGranularity.MONTH);
            }
        };
    }

    /** Kỳ trước chỉ lấy đúng bằng thời gian đã trôi qua của kỳ này, và không lấn sang kỳ này. */
    private static PeriodRange range(LocalDate fromDate, LocalDate previousFromDate, LocalDateTime now,
                                     SeriesGranularity granularity) {
        LocalDateTime from = fromDate.atStartOfDay();
        LocalDateTime previousFrom = previousFromDate.atStartOfDay();
        LocalDateTime previousTo = previousFrom.plus(Duration.between(from, now));
        return new PeriodRange(from, now, previousFrom, previousTo.isAfter(from) ? from : previousTo, granularity);
    }
}
