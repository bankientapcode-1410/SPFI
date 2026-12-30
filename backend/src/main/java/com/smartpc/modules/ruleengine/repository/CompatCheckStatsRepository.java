package com.smartpc.modules.ruleengine.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.SortedMap;

/** Số lượt kiểm tra cấu hình gộp theo ngày (DD-UC8 §5.4). */
@Repository
@RequiredArgsConstructor
public class CompatCheckStatsRepository {

    private final JdbcTemplate jdbcTemplate;

    /** Số liệu cộng thêm của một ngày; {@code violations} có khóa là {@code rule_id}. */
    public record DayDelta(long totalChecks, long compatibleChecks, SortedMap<String, ViolationDelta> violations) {
    }

    public record ViolationDelta(String ruleName, long count) {
    }

    public record CheckTotal(long totalChecks, long compatibleChecks) {
    }

    public record ViolationTotal(String ruleId, String ruleName, long count) {
    }

    /** Cộng dồn trong một transaction, luôn theo thứ tự ngày rồi luật để các lần ghi không khóa chéo nhau. */
    @Transactional
    public void addAll(SortedMap<LocalDate, DayDelta> deltas) {
        List<Object[]> checks = new ArrayList<>();
        List<Object[]> violations = new ArrayList<>();
        for (Map.Entry<LocalDate, DayDelta> day : deltas.entrySet()) {
            DayDelta delta = day.getValue();
            checks.add(new Object[]{day.getKey(), delta.totalChecks(), delta.compatibleChecks(),
                    delta.totalChecks(), delta.compatibleChecks()});
            delta.violations().forEach((ruleId, violation) -> violations.add(new Object[]{day.getKey(), ruleId,
                    violation.ruleName(), violation.count(), violation.ruleName(), violation.count()}));
        }
        jdbcTemplate.batchUpdate("""
                INSERT INTO compat_check_daily_stats (stat_date, total_checks, compatible_checks) VALUES (?, ?, ?)
                ON DUPLICATE KEY UPDATE total_checks = total_checks + ?, compatible_checks = compatible_checks + ?
                """, checks);
        if (!violations.isEmpty()) {
            jdbcTemplate.batchUpdate("""
                    INSERT INTO compat_violation_daily_stats (stat_date, rule_id, rule_name, violation_count)
                    VALUES (?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE rule_name = ?, violation_count = violation_count + ?
                    """, violations);
        }
    }

    /** Hai đầu ngày đều được tính. */
    public CheckTotal sumChecks(LocalDate from, LocalDate to) {
        return jdbcTemplate.queryForObject("""
                SELECT COALESCE(SUM(total_checks), 0), COALESCE(SUM(compatible_checks), 0)
                FROM compat_check_daily_stats WHERE stat_date BETWEEN ? AND ?
                """, (rs, i) -> new CheckTotal(rs.getLong(1), rs.getLong(2)), from, to);
    }

    /** Luật có thể đã bị xóa hoặc đổi tên, nên lấy tên của ngày gần nhất trong kỳ. */
    public List<ViolationTotal> findTopViolations(LocalDate from, LocalDate to, int limit) {
        return jdbcTemplate.query("""
                SELECT v.rule_id,
                       (SELECT n.rule_name FROM compat_violation_daily_stats n
                        WHERE n.rule_id = v.rule_id AND n.stat_date BETWEEN ? AND ?
                        ORDER BY n.stat_date DESC LIMIT 1) AS latest_name,
                       SUM(v.violation_count) AS total
                FROM compat_violation_daily_stats v
                WHERE v.stat_date BETWEEN ? AND ?
                GROUP BY v.rule_id
                ORDER BY total DESC, v.rule_id ASC
                LIMIT ?
                """, (rs, i) -> new ViolationTotal(rs.getString(1), rs.getString(2), rs.getLong(3)),
                from, to, from, to, limit);
    }
}
