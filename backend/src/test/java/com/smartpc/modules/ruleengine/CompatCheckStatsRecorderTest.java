package com.smartpc.modules.ruleengine;

import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import com.smartpc.modules.ruleengine.model.RuleSeverity;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository.DayDelta;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository.ViolationDelta;
import com.smartpc.modules.ruleengine.service.CompatCheckStatsRecorder;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.SortedMap;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;

class CompatCheckStatsRecorderTest {

    private static final class FakeRepository extends CompatCheckStatsRepository {
        private final List<SortedMap<LocalDate, DayDelta>> saved = new ArrayList<>();
        private boolean failing;
        private Runnable duringSave = () -> { };

        FakeRepository() {
            super(null);
        }

        @Override
        public void addAll(SortedMap<LocalDate, DayDelta> deltas) {
            duringSave.run();
            if (failing) {
                throw new IllegalStateException("DB down");
            }
            saved.add(deltas);
        }
    }

    private final FakeRepository repository = new FakeRepository();
    private final CompatCheckStatsRecorder recorder = new CompatCheckStatsRecorder(repository);

    @Test
    @DisplayName("TC-UC8-08: Bỏ qua cấu hình 1 linh kiện hoặc có mã không tìm thấy")
    void ignoresIncompleteChecks() {
        recorder.record(result(List.of(), List.of()), 1);
        CompatibilityResult unresolved = result(List.of(), List.of());
        unresolved.setUnresolvedProductIds(List.of("missing"));
        recorder.record(unresolved, 3);
        recorder.record(null, 3);
        recorder.flush();
        assertEquals(List.of(), repository.saved);
    }

    @Test
    @DisplayName("TC-UC8-08: Mỗi luật tính 1 lần mỗi lượt; WARNING vẫn là tương thích và không vào lỗi thường gặp")
    void countsErrorsOncePerCheck() {
        recorder.record(result(List.of(error("r-1", "Socket"), error("r-1", "Socket")), List.of()), 2);
        recorder.record(result(List.of(), List.of(warning("r-2"))), 2);
        // Một luật vừa báo lỗi thật, vừa báo "không thể xác minh" vì sản phẩm khác thiếu thông số.
        recorder.record(result(List.of(error("r-1", "Socket")), List.of(warning("r-1"))), 2);
        recorder.flush();
        assertSaved(3, 1, Map.of("r-1", new ViolationDelta("Socket", 2)));
    }

    @Test
    @DisplayName("TC-UC8-09: Ghi lỗi thì giữ lại, kể cả số đếm thêm trong lúc ghi; ghi lại không cộng đôi")
    void retriesFailedFlush() {
        recorder.record(result(List.of(error("r-1", "Tên cũ")), List.of()), 2);
        repository.failing = true;
        repository.duringSave = () -> recorder.record(result(List.of(error("r-1", "Tên mới")), List.of()), 2);
        recorder.flush();

        repository.failing = false;
        repository.duringSave = () -> { };
        recorder.flush();
        recorder.flush();
        assertSaved(2, 0, Map.of("r-1", new ViolationDelta("Tên mới", 2)));
    }

    @Test
    @DisplayName("TC-UC8-11: Kết quả hỏng không ném lỗi ra ngoài")
    void swallowsBrokenResult() {
        CompatibilityResult broken = result(null, List.of());
        assertDoesNotThrow(() -> recorder.record(broken, 2));
    }

    private void assertSaved(long total, long compatible, Map<String, ViolationDelta> violations) {
        assertEquals(1, repository.saved.size());
        assertEquals(1, repository.saved.get(0).size());
        DayDelta delta = repository.saved.get(0).values().iterator().next();
        assertEquals(total, delta.totalChecks());
        assertEquals(compatible, delta.compatibleChecks());
        assertEquals(violations, delta.violations());
    }

    private static CompatibilityResult result(List<ViolationDetail> errors, List<ViolationDetail> warnings) {
        return CompatibilityResult.builder().errors(errors).warnings(warnings).build();
    }

    private static ViolationDetail error(String ruleId, String name) {
        return ViolationDetail.builder().ruleId(ruleId).ruleName(name).severity(RuleSeverity.ERROR).build();
    }

    private static ViolationDetail warning(String ruleId) {
        return ViolationDetail.builder().ruleId(ruleId).ruleName("W").severity(RuleSeverity.WARNING).build();
    }
}
