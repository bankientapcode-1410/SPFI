package com.smartpc.modules.pcbuilder;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.exception.GlobalExceptionHandler;
import com.smartpc.config.SecurityConfig;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.pcbuilder.controller.SavedBuildController;
import com.smartpc.modules.pcbuilder.dto.request.BuildItemInput;
import com.smartpc.modules.pcbuilder.dto.request.SaveBuildRequest;
import com.smartpc.modules.pcbuilder.dto.response.SavedBuildDTO;
import com.smartpc.modules.pcbuilder.service.SavedBuildService;
import com.smartpc.security.JwtAuthenticationFilter;
import com.smartpc.security.JwtTokenProvider;
import com.smartpc.security.UserDetailsServiceImpl;
import com.smartpc.security.UserPrincipal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = SavedBuildController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class,
        GlobalExceptionHandler.class, CurrentUserResolver.class})
@TestPropertySource(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
class SavedBuildControllerTest {

    private static final String BASE_URL = "/api/v1/users/me/pc-builds";
    private static final String BODY = """
            {
              "name": "PC Gaming 25tr",
              "overwrite": true,
              "user_id": "u-victim",
              "items": [ { "product_id": "cpu-1", "quantity": 1, "slot_code": "CPU" } ]
            }
            """;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @MockitoBean
    private SavedBuildService savedBuildService;

    @MockitoBean
    private UserDetailsServiceImpl userDetailsService;

    @Test
    @DisplayName("TC-UC2-40c: Cả 3 endpoint trả 401 khi chưa đăng nhập và không gọi service")
    void testRequiresAuthentication() throws Exception {
        mockMvc.perform(get(BASE_URL)).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error_code").value("UNAUTHORIZED"));
        mockMvc.perform(put(BASE_URL + "/1").contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(delete(BASE_URL + "/1")).andExpect(status().isUnauthorized());

        verifyNoInteractions(savedBuildService);
    }

    @Test
    @DisplayName("TC-UC2-40d: user_id lấy từ token, bỏ qua user_id trong body; response đúng hợp đồng snake_case")
    void testUsesTokenOwnerAndSnakeCaseContract() throws Exception {
        when(savedBuildService.save(eq("u-user-1"), eq(1), any())).thenReturn(sampleBuild());
        when(savedBuildService.list("u-user-1")).thenReturn(List.of(sampleBuild()));
        String authorization = bearerFor("u-user-1");

        mockMvc.perform(put(BASE_URL + "/1").header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slot_no").value(1))
                .andExpect(jsonPath("$.data.items_count").value(1))
                .andExpect(jsonPath("$.data.saved_total_price").value(7990000))
                .andExpect(jsonPath("$.data.updated_at").value("2026-12-24T03:15:00Z"))
                .andExpect(jsonPath("$.data.items[0].product_id").value("cpu-1"));

        ArgumentCaptor<SaveBuildRequest> captor = ArgumentCaptor.forClass(SaveBuildRequest.class);
        verify(savedBuildService).save(eq("u-user-1"), eq(1), captor.capture());
        assertEquals("PC Gaming 25tr", captor.getValue().getName());
        assertTrue(captor.getValue().isOverwrite());
        assertEquals("CPU", captor.getValue().getItems().get(0).getSlotCode());

        mockMvc.perform(get(BASE_URL).header("Authorization", authorization))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].name").value("PC Gaming 25tr"));
        mockMvc.perform(delete(BASE_URL + "/1").header("Authorization", authorization)).andExpect(status().isOk());
        verify(savedBuildService).delete("u-user-1", 1);
    }

    @Test
    @DisplayName("TC-UC2-37c: Lỗi nghiệp vụ và ô không phải số trả đúng mã HTTP")
    void testErrorStatuses() throws Exception {
        String authorization = bearerFor("u-user-1");
        when(savedBuildService.save(any(), eq(2), any()))
                .thenThrow(new BusinessException(ErrorCode.SAVED_BUILD_SLOT_OCCUPIED));
        doThrow(new BusinessException(ErrorCode.SAVED_BUILD_NOT_FOUND)).when(savedBuildService).delete("u-user-1", 3);

        mockMvc.perform(put(BASE_URL + "/2").header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error_code").value("SAVED_BUILD_SLOT_OCCUPIED"));
        mockMvc.perform(delete(BASE_URL + "/3").header("Authorization", authorization))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error_code").value("SAVED_BUILD_NOT_FOUND"));
        mockMvc.perform(delete(BASE_URL + "/abc").header("Authorization", authorization))
                .andExpect(status().isBadRequest());
    }

    private String bearerFor(String userId) {
        User user = User.builder()
                .userId(userId)
                .name("Regular User")
                .email("user@smartpc.vn")
                .role(UserRole.USER)
                .isActive(true)
                .build();
        when(userDetailsService.loadUserById(userId)).thenReturn(new UserPrincipal(user));
        return "Bearer " + jwtTokenProvider.generateAccessToken(user);
    }

    private SavedBuildDTO sampleBuild() {
        return SavedBuildDTO.builder()
                .slotNo(1)
                .name("PC Gaming 25tr")
                .itemsCount(1)
                .savedTotalPrice(7_990_000L)
                .updatedAt(Instant.parse("2026-12-24T03:15:00Z"))
                .items(List.of(BuildItemInput.builder().productId("cpu-1").quantity(1).slotCode("CPU").build()))
                .build();
    }
}
