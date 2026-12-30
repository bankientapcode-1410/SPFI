package com.smartpc.modules.dashboard.model;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;

/** Độ dài mỗi mốc trên biểu đồ doanh thu. */
public enum SeriesGranularity {
    HOUR {
        @Override
        public LocalDateTime bucketStart(LocalDateTime time) {
            return time.truncatedTo(ChronoUnit.HOURS);
        }

        @Override
        public LocalDateTime next(LocalDateTime bucketStart) {
            return bucketStart.plusHours(1);
        }
    },
    DAY {
        @Override
        public LocalDateTime bucketStart(LocalDateTime time) {
            return time.truncatedTo(ChronoUnit.DAYS);
        }

        @Override
        public LocalDateTime next(LocalDateTime bucketStart) {
            return bucketStart.plusDays(1);
        }
    },
    MONTH {
        @Override
        public LocalDateTime bucketStart(LocalDateTime time) {
            return time.toLocalDate().withDayOfMonth(1).atStartOfDay();
        }

        @Override
        public LocalDateTime next(LocalDateTime bucketStart) {
            return bucketStart.plusMonths(1);
        }
    };

    public abstract LocalDateTime bucketStart(LocalDateTime time);

    public abstract LocalDateTime next(LocalDateTime bucketStart);
}
