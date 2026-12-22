package com.ascension.filter;

import com.ascension.util.AppClock;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class TimeZoneFilterTest {

    private ZoneId zoneDuring(String header) throws Exception {
        var request = new MockHttpServletRequest("GET", "/api/weights/dashboard");
        if (header != null) request.addHeader(TimeZoneFilter.HEADER, header);
        var seen = new AtomicReference<ZoneId>();
        new TimeZoneFilter().doFilter(request, new MockHttpServletResponse(), (req, res) -> seen.set(AppClock.zone()));
        assertThat(AppClock.zone()).as("nothing is left for the next request").isEqualTo(AppClock.ZONE);
        return seen.get();
    }

    @Test
    void todayFollowsThePhoneAndFallsBackToMadrid() throws Exception {
        assertThat(zoneDuring("Atlantic/Canary")).isEqualTo(ZoneId.of("Atlantic/Canary"));
        assertThat(zoneDuring("America/Mexico_City")).isEqualTo(ZoneId.of("America/Mexico_City"));
        assertThat(zoneDuring(null)).isEqualTo(AppClock.ZONE);
        assertThat(zoneDuring("Marte/Olimpo")).isEqualTo(AppClock.ZONE);
    }
}
