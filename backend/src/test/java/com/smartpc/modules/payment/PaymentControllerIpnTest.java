package com.smartpc.modules.payment;

import com.smartpc.common.exception.GlobalExceptionHandler;
import com.smartpc.config.SecurityConfig;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.payment.controller.PaymentController;
import com.smartpc.modules.payment.dto.response.VNPayIpnResponseDTO;
import com.smartpc.modules.payment.service.VNPayPaymentService;
import com.smartpc.security.JwtAuthenticationFilter;
import com.smartpc.security.JwtTokenProvider;
import com.smartpc.security.UserDetailsServiceImpl;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.UnexpectedRollbackException;

import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = PaymentController.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtTokenProvider.class,
        GlobalExceptionHandler.class,
        CurrentUserResolver.class
})
@TestPropertySource(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
class PaymentControllerIpnTest {

    private static final String IPN_URL = "/api/v1/payments/vnpay/ipn?vnp_TxnRef=SPC01&vnp_SecureHash=abc";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private UserDetailsServiceImpl userDetailsService;

    @MockitoBean
    private VNPayPaymentService vnpayPaymentService;

    @Test
    @DisplayName("TC-UC4-40: IPN không cần token, trả JSON gốc 2 trường; lỗi lúc commit trả RspCode 99 với HTTP 200")
    void testIpnRawJsonAndUnexpectedError() throws Exception {
        when(vnpayPaymentService.processIpnCallback(anyMap()))
                .thenReturn(VNPayIpnResponseDTO.of("00", "Confirm Success"))
                .thenThrow(new UnexpectedRollbackException("rollback-only"));

        mockMvc.perform(get(IPN_URL))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"RspCode\":\"00\",\"Message\":\"Confirm Success\"}", JsonCompareMode.STRICT));

        mockMvc.perform(get(IPN_URL))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"RspCode\":\"99\",\"Message\":\"Unknown error\"}", JsonCompareMode.STRICT));
    }
}
