package com.smartpc.modules.dashboard.model;

import java.time.LocalDateTime;

/** Hai khoảng nửa mở: kỳ này {@code [from, to)} và kỳ trước {@code [previousFrom, previousTo)}. */
public record PeriodRange(
        LocalDateTime from,
        LocalDateTime to,
        LocalDateTime previousFrom,
        LocalDateTime previousTo,
        SeriesGranularity granularity
) {
}
