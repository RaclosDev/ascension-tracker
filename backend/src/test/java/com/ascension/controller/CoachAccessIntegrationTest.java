package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.UserService;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Coach mode is invite-only: an account turns it on only after an admin grants it. */
@SpringBootTest(properties = {"app.coach.access.open=false", "app.admin.emails=boss@access.test"})
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import({TestcontainersConfiguration.class, PasswordAuthIntegrationTest.Mail.class})
class CoachAccessIntegrationTest {

    private static final String ADMIN = "boss@access.test";

    @Autowired MockMvc mvc;
    @Autowired UserService users;
    @Autowired PasswordAuthIntegrationTest.CapturingEmailSender mail;

    @Test
    void anAccountWithoutAccessCannotTurnCoachModeOnUntilAnAdminGrantsIt() throws Exception {
        String email = user();
        mvc.perform(as(get("/api/coach/profile"), email))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.coach").value(false))
                .andExpect(jsonPath("$.access").value(false));
        mvc.perform(as(post("/api/coach/profile"), email)).andExpect(status().isForbidden());
        mvc.perform(as(get("/api/coach/profile"), email)).andExpect(jsonPath("$.coach").value(false));

        mvc.perform(as(post("/api/coach/profile"), email)).andExpect(status().isForbidden());
        mvc.perform(as(post("/api/admin/coach-access"), email)
                        .contentType("application/json").content(body(email)))
                .andExpect(status().isForbidden());

        mvc.perform(as(post("/api/admin/coach-access"), ADMIN)
                        .contentType("application/json").content(body(email.toUpperCase())))
                .andExpect(status().isNoContent());
        // The person hears about it by email once, not again when the access is granted twice.
        mvc.perform(as(post("/api/admin/coach-access"), ADMIN)
                        .contentType("application/json").content(body(email)))
                .andExpect(status().isNoContent());
        org.assertj.core.api.Assertions.assertThat(mail.sent.stream().filter(m -> m.to().equals(email)).toList())
                .singleElement()
                .satisfies(m -> org.assertj.core.api.Assertions.assertThat(m.subject()).contains("modo entrenador"));
        mvc.perform(as(get("/api/admin/coach-access"), ADMIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.email == '" + email + "')]").exists());
        mvc.perform(as(get("/api/coach/profile"), email)).andExpect(jsonPath("$.access").value(true));
        mvc.perform(as(post("/api/coach/profile"), email))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.coach").value(true));

        // Taking the access back stops new activations, not the workspace of a coach who already has one.
        mvc.perform(as(post("/api/admin/coach-access/revoke"), ADMIN)
                        .contentType("application/json").content(body(email)))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/profile"), email))
                .andExpect(jsonPath("$.coach").value(true))
                .andExpect(jsonPath("$.access").value(true));
        mvc.perform(as(post("/api/coach/profile"), email)).andExpect(status().isOk());
    }

    @Test
    void anAdminCanAlwaysTurnCoachModeOnAndAnyoneCanAskForAccess() throws Exception {
        users.ensureUserExists(ADMIN, "Boss", null);
        mvc.perform(as(get("/api/coach/profile"), ADMIN)).andExpect(jsonPath("$.access").value(true));

        String email = user();
        mvc.perform(as(post("/api/contact-requests"), email)
                        .contentType("application/json")
                        .content("{\"topic\":\"COACH_ACCESS\",\"message\":\"Llevo 12 atletas de fuerza.\"}"))
                .andExpect(status().is2xxSuccessful());
        mvc.perform(as(get("/api/admin/contact-requests"), ADMIN))
                .andExpect(jsonPath("$[?(@.email == '" + email + "')].topic").value("COACH_ACCESS"));
    }

    @Test
    void anInvalidEmailIsRejected() throws Exception {
        mvc.perform(as(post("/api/admin/coach-access"), ADMIN)
                        .contentType("application/json").content(body("no es un correo")))
                .andExpect(status().isBadRequest());
    }

    private static String body(String email) {
        return "{\"email\":\"" + email + "\"}";
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)));
    }

    private String user() {
        String email = UUID.randomUUID() + "@access.test";
        users.ensureUserExists(email, "Access Test", null);
        return email;
    }
}
