package com.ascension.controller;

import com.ascension.service.NativePushProbeService;
import com.ascension.service.PushNotificationService;
import com.ascension.service.auth.EmailVerificationService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(NativePushController.class)
@org.springframework.context.annotation.Import({com.ascension.config.SecurityConfig.class,
        com.ascension.security.AccessTokenIssuer.class, com.ascension.security.RefreshCookies.class,
        com.ascension.security.TrustedOrigins.class})
@org.springframework.test.context.TestPropertySource(properties = {
    "app.jwt.secret=this_is_a_very_long_secret_that_is_at_least_32_bytes_long_for_tests",
    "google.client-id=test-google-client-id"
})
class NativePushControllerTest {

    private static final String EMAIL = "athlete@example.com";
    private static final String TOKEN = "device:" + "x".repeat(40);
    private static final String BODY = "{\"token\":\"" + TOKEN + "\"}";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private PushNotificationService pushService;

    @MockitoBean
    private NativePushProbeService probes;

    @MockitoBean
    private EmailVerificationService verification;

    @MockitoBean
    private com.ascension.service.UserService userService;

    private SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor jwt() {
        return SecurityMockMvcRequestPostProcessors.jwt().jwt(builder -> builder.claim("email", EMAIL));
    }

    @Test
    @DisplayName("Registra el móvil de la app con su token de FCM")
    void registers() throws Exception {
        mockMvc.perform(post("/api/push/native-devices").with(jwt())
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isOk());
        verify(verification).requireVerified(EMAIL);
        verify(pushService).saveNativeDevice(EMAIL, TOKEN);
    }

    @Test
    @DisplayName("Sin sesión no se puede registrar un móvil")
    void registerNeedsSession() throws Exception {
        mockMvc.perform(post("/api/push/native-devices")
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(pushService);
    }

    @Test
    @DisplayName("Da de baja el móvil al cerrar sesión")
    void unregisters() throws Exception {
        mockMvc.perform(delete("/api/push/native-devices").with(jwt())
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isOk());
        verify(pushService).removeNativeDevice(EMAIL, TOKEN);
    }

    @Test
    @DisplayName("La consulta del estado de los avisos devuelve lo que contestó la app")
    void probesState() throws Exception {
        UUID probe = UUID.randomUUID();
        when(probes.start(EMAIL, TOKEN)).thenReturn(probe);
        mockMvc.perform(post("/api/push/native-devices/probes").with(jwt())
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.probe").value(probe.toString()));

        when(probes.result(EMAIL, probe)).thenReturn(true);
        mockMvc.perform(get("/api/push/native-devices/probes/" + probe).with(jwt()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true));
    }

    @Test
    @DisplayName("La app contesta a la consulta sin sesión")
    void appAnswersWithoutSession() throws Exception {
        UUID probe = UUID.randomUUID();
        mockMvc.perform(post("/api/push/native-state")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"probe\":\"" + probe + "\",\"enabled\":true}"))
                .andExpect(status().isNoContent());
        verify(probes).answer(probe, true);
    }
}
