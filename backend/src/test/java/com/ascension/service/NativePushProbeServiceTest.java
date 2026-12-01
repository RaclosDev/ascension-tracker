package com.ascension.service;

import com.ascension.model.PushSubscription;
import com.ascension.repository.PushSubscriptionRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class NativePushProbeServiceTest {

    private static final String TOKEN = "device:" + "x".repeat(40);
    private static final String ENDPOINT = FcmSender.endpointFor(TOKEN);
    private static final String OWNER = "atleta@example.com";

    private final PushSubscriptionRepository subscriptions = mock(PushSubscriptionRepository.class);
    private final FcmSender fcm = mock(FcmSender.class);
    private final MutableClock clock = new MutableClock();
    private final NativePushProbeService service = new NativePushProbeService(subscriptions, fcm, clock);

    private void registered() {
        when(fcm.isEnabled()).thenReturn(true);
        when(subscriptions.findByEndpoint(ENDPOINT)).thenReturn(Optional.of(
                PushSubscription.builder().endpoint(ENDPOINT).userEmail(OWNER).p256dh("fcm").auth("fcm").build()));
        when(fcm.sendData(eq(ENDPOINT), any(), anyInt())).thenReturn(FcmSender.Result.SENT);
    }

    @Test
    @DisplayName("La app contesta a la consulta y solo la cuenta que preguntó ve la respuesta")
    void answerReachesOwner() {
        registered();
        UUID probe = service.start(OWNER, TOKEN);
        verify(fcm).sendData(ENDPOINT, Map.of("estado", probe.toString()), 60);
        assertThat(service.result(OWNER, probe)).isNull();

        service.answer(probe, false);
        assertThat(service.result(OWNER, probe)).isFalse();
        assertThat(service.result("otra@example.com", probe)).isNull();
    }

    @Test
    @DisplayName("No se puede preguntar a un móvil de otra cuenta")
    void foreignDevice() {
        registered();
        assertThatThrownBy(() -> service.start("otra@example.com", TOKEN))
                .isInstanceOf(ResponseStatusException.class);
        verify(fcm, never()).sendData(any(), any(), anyInt());
    }

    @Test
    @DisplayName("Las consultas caducan a los dos minutos")
    void expires() {
        registered();
        UUID probe = service.start(OWNER, TOKEN);
        clock.advance(Duration.ofMinutes(3));
        service.answer(probe, true);
        assertThat(service.result(OWNER, probe)).isNull();
    }

    @Test
    @DisplayName("Si FCM dice que el móvil ya no existe, se borra")
    void goneDevice() {
        registered();
        when(fcm.sendData(eq(ENDPOINT), any(), anyInt())).thenReturn(FcmSender.Result.GONE);
        service.start(OWNER, TOKEN);
        verify(subscriptions).deleteByEndpointAndUserEmail(ENDPOINT, OWNER);
    }

    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-12-01T10:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
