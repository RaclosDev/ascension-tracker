package com.ascension.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Point 30 of the performance audit: what a Web Vitals beacon may put in the log. */
class WebVitalsControllerTest {
    private final WebVitalsController controller = new WebVitalsController(new ObjectMapper());

    private java.util.List<WebVitalsController.Metric> parse(String json) {
        return controller.parse(json.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void keepsValidMetricsAsAggregableLines() {
        var metrics = parse("""
                {"metrics":[
                  {"name":"LCP","value":2893.4,"rating":"needs-improvement","route":"/login","nav":"navigate","device":"mobile"},
                  {"name":"CLS","value":0.15312,"rating":"needs-improvement","route":"/entrenador/atletas/:id","nav":"reload","device":"desktop"},
                  {"name":"INP","value":120,"rating":"good","route":"/nutrition","nav":"back-forward-cache","device":"mobile"}
                ]}""");
        assertThat(metrics).extracting(WebVitalsController.Metric::line).containsExactly(
                "web_vital name=LCP route=/login value=2893 rating=needs-improvement nav=navigate device=mobile",
                "web_vital name=CLS route=/entrenador/atletas/:id value=0.1531 rating=needs-improvement nav=reload device=desktop",
                "web_vital name=INP route=/nutrition value=120 rating=good nav=back-forward-cache device=mobile");
    }

    @Test
    void dropsUnknownOrImpossibleMetrics() {
        assertThat(parse("""
                {"metrics":[
                  {"name":"FID","value":10,"rating":"good","route":"/"},
                  {"name":"LCP","value":-1,"rating":"good","route":"/"},
                  {"name":"LCP","value":"9","rating":"good","route":"/"},
                  {"name":"CLS","value":42,"rating":"poor","route":"/"},
                  {"name":"INP","value":80,"rating":"excellent","route":"/"}
                ]}""")).isEmpty();
        assertThat(parse("not json")).isEmpty();
        assertThat(parse("{}")).isEmpty();
        assertThat(parse("[]")).isEmpty();
    }

    @Test
    void neverLogsIdsDatesTokensOrEmailsEvenIfTheBrowserSendsThem() {
        assertThat(WebVitalsController.routeTemplate("/entrenador/atletas/3f2a9c1e-77aa-4b1b-9c1d-0e0f1a2b3c4d/comidas/2026-12-14"))
                .isEqualTo("/entrenador/atletas/:id/comidas/:id");
        assertThat(WebVitalsController.routeTemplate("/invitacion/atleta@example.com")).isEqualTo("/invitacion/:id");
        assertThat(WebVitalsController.routeTemplate("/checkin/AbCdEf")).isEqualTo("/checkin/:id");
        assertThat(WebVitalsController.routeTemplate("/login?email=a@b.c")).isEqualTo("/:id");
        assertThat(WebVitalsController.routeTemplate("/")).isEqualTo("/");
        assertThat(WebVitalsController.routeTemplate("https://evil.example/x")).isEqualTo("other");
        assertThat(WebVitalsController.routeTemplate("/a/b/c/d/e/f/g/h/i")).isEqualTo("other");
        var odd = parse("{\"metrics\":[{\"name\":\"LCP\",\"value\":1,\"rating\":\"good\",\"route\":\"/x\",\"nav\":\"x\\ny\",\"device\":\"Android 14\"}]}");
        assertThat(odd.getFirst().line()).isEqualTo("web_vital name=LCP route=/x value=1 rating=good nav=other device=unknown");
    }

    @Test
    void capsTheMetricsPerBeacon() {
        String one = "{\"name\":\"INP\",\"value\":50,\"rating\":\"good\",\"route\":\"/\"}";
        String many = "{\"metrics\":[" + String.join(",", java.util.Collections.nCopies(40, one)) + "]}";
        assertThat(parse(many)).hasSize(WebVitalsController.MAX_METRICS);
    }
}
