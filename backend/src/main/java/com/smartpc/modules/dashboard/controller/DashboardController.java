package com.smartpc.modules.dashboard.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.dashboard.dto.DashboardDTO;
import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.service.DashboardReportService;
import com.smartpc.modules.dashboard.service.DashboardReportService.ReportFile;
import com.smartpc.modules.dashboard.service.DashboardService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Dashboard & Thống kê quản trị (UC8). */
@RestController
@RequestMapping("/api/v1/admin/dashboard")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class DashboardController {

    private static final MediaType XLSX =
            MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final DashboardService dashboardService;
    private final DashboardReportService reportService;

    @GetMapping
    public ApiResponse<DashboardDTO> getDashboard(
            @RequestParam(value = "period", defaultValue = "THIS_MONTH") DashboardPeriod period) {
        return ApiResponse.success(dashboardService.getDashboard(period), "Lấy số liệu thống kê thành công");
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> exportReport(
            @RequestParam(value = "period", defaultValue = "THIS_MONTH") DashboardPeriod period) {
        ReportFile file = reportService.buildWorkbook(period);
        return ResponseEntity.ok()
                .contentType(XLSX)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(file.fileName()).build().toString())
                .body(file.content());
    }
}
