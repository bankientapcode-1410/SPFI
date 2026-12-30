package com.smartpc.modules.ruleengine.service;

import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository.DayDelta;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository.ViolationDelta;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.SortedMap;
import java.util.TreeMap;

/**
 * Đếm lượt kiểm tra cấu hình của PC Builder trong RAM rồi ghi gộp xuống DB (DD-UC8 §5.4).
 * Lỗi thống kê không bao giờ được làm hỏng việc kiểm tra cấu hình.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CompatCheckStatsRecorder {

    /** Ít hơn 2 linh kiện thì chưa có gì để kiểm tra tương thích. */
    private static final int MIN_CORE_SLOTS = 2;

    private final CompatCheckStatsRepository repository;

    private final Object lock = new Object();
    private SortedMap<LocalDate, DayDelta> pending = new TreeMap<>();

    public void record(CompatibilityResult result, int selectedCoreSlots) {
        try {
            if (result == null || selectedCoreSlots < MIN_CORE_SLOTS || !result.getUnresolvedProductIds().isEmpty()) {
                return;
            }
            // Chỉ đếm ERROR: WARNING cùng rule_id còn được dùng khi sản phẩm thiếu thông số.
            SortedMap<String, ViolationDelta> violations = new TreeMap<>();
            for (ViolationDetail error : result.getErrors()) {
                if (error.getRuleId() != null) {
                    violations.put(error.getRuleId(), new ViolationDelta(error.getRuleName(), 1));
                }
            }
            DayDelta check = new DayDelta(1, result.getErrors().isEmpty() ? 1 : 0, violations);
            synchronized (lock) {
                pending.merge(LocalDate.now(), check, CompatCheckStatsRecorder::add);
            }
        } catch (RuntimeException ex) {
            log.warn("Could not record compatibility check stats", ex);
        }
    }

    @PreDestroy
    @Scheduled(fixedDelayString = "${smartpc.dashboard.compat-flush-ms:30000}")
    public void flush() {
        SortedMap<LocalDate, DayDelta> batch;
        synchronized (lock) {
            if (pending.isEmpty()) {
                return;
            }
            batch = pending;
            pending = new TreeMap<>();
        }
        try {
            repository.addAll(batch);
        } catch (RuntimeException ex) {
            log.warn("Could not save compatibility check stats, will retry: {}", ex.getMessage());
            synchronized (lock) {
                // Số vừa đếm thêm trong lúc ghi là mới hơn, nên giữ tên luật của nó.
                batch.forEach((date, delta) -> pending.merge(date, delta, (newer, older) -> add(older, newer)));
            }
        }
    }

    private static DayDelta add(DayDelta older, DayDelta newer) {
        SortedMap<String, ViolationDelta> violations = new TreeMap<>(older.violations());
        newer.violations().forEach((ruleId, violation) -> violations.merge(ruleId, violation,
                (a, b) -> new ViolationDelta(b.ruleName(), a.count() + b.count())));
        return new DayDelta(older.totalChecks() + newer.totalChecks(),
                older.compatibleChecks() + newer.compatibleChecks(), violations);
    }
}
