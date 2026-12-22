package com.ascension.controller;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

class ClientErrorControllerTest {

    private final ClientErrorController controller = new ClientErrorController(new ObjectMapper());

    private String line(String json) {
        return controller.line(json.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void keepsWhatHelpsAndDropsWhatPointsToAPerson() {
        String line = line("""
                {"kind":"render","version":"c937508","route":"/entrenador/atletas/7d1f0c52-1111-2222-3333-444455556666",
                 "message":"Fallo de ana@example.com\\nen \\"x\\"",
                 "stack":"at f (https://ascension.raclos.es/assets/a.js?token=secreto:1:2) 7d1f0c52-1111-2222-3333-444455556666"}
                """);
        assertThat(line).startsWith("client_error kind=render version=c937508 route=/entrenador/atletas/:id")
                .contains("[email]", "/assets/a.js", "[id]")
                .doesNotContain("ana@", "secreto", "7d1f0c52", "\n");
    }

    @Test
    void anythingUnexpectedIsIgnoredOrNamedOther() {
        assertThat(line("no es json")).isNull();
        assertThat(line("[]")).isNull();
        assertThat(line("{\"kind\":\"x\\ny\"}")).startsWith("client_error kind=other version=unknown route=other");
    }
}
