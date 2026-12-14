package com.ascension.service;

import com.ascension.model.PushSubscription;
import com.ascension.repository.PushSubscriptionRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;

/**
 * Pregunta a la app de Android si tiene los avisos activados.
 *
 * <p>Al volver a la app desde los ajustes del móvil, la pantalla que se reanuda es la de Chrome con
 * la web: el código de la app no llega a ejecutarse y la web no sabe si se han activado o
 * desactivado. La web pide una consulta; el servidor manda al móvil un mensaje silencioso de FCM
 * (llega aunque las notificaciones estén desactivadas) y la app contesta con el estado real, que la
 * web recoge unos instantes después.
 *
 * <p>Las consultas viven en memoria un par de minutos: si se pierden (un reinicio), la web se queda
 * como estaba.
 *
 * <p>El mensaje a FCM sale en el ejecutor de avisos, no en el hilo de la petición: la web ya espera la
 * respuesta preguntando por la consulta, así que no gana nada esperando a FCM (hasta 10 s de conexión
 * y 15 s de respuesta) con un hilo de Tomcat ocupado.
 */
@Slf4j
@Service
public class NativePushProbeService {

    private static final Duration LIFETIME = Duration.ofMinutes(2);
    private static final int MAX_PENDING = 10_000;

    private final PushSubscriptionRepository subscriptions;
    private final FcmSender fcm;
    private final Clock clock;
    private final Executor sender;
    private final Map<UUID, Probe> probes = new ConcurrentHashMap<>();

    @Autowired
    public NativePushProbeService(PushSubscriptionRepository subscriptions, FcmSender fcm,
                                  @Qualifier("pushNotificationExecutor") Executor sender) {
        this(subscriptions, fcm, Clock.systemUTC(), sender);
    }

    NativePushProbeService(PushSubscriptionRepository subscriptions, FcmSender fcm, Clock clock, Executor sender) {
        this.subscriptions = subscriptions;
        this.fcm = fcm;
        this.clock = clock;
        this.sender = sender;
    }

    private static final class Probe {
        final String userEmail;
        final Instant createdAt;
        volatile Boolean enabled;

        Probe(String userEmail, Instant createdAt) {
            this.userEmail = userEmail;
            this.createdAt = createdAt;
        }
    }

    /** Manda la consulta al móvil de {@code token}, que tiene que estar registrado con esta cuenta. */
    public UUID start(String userEmail, String token) {
        if (!FcmSender.isValidToken(token) || !fcm.isEnabled()) {
            throw new IllegalArgumentException("Dispositivo no válido");
        }
        PushSubscription device = subscriptions.findByEndpoint(FcmSender.endpointFor(token))
                .filter(sub -> userEmail.equals(sub.getUserEmail()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Este móvil no tiene los avisos registrados"));
        cleanUp();
        if (probes.size() >= MAX_PENDING) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Inténtalo de nuevo en un momento");
        }
        UUID id = UUID.randomUUID();
        probes.put(id, new Probe(userEmail, clock.instant()));
        String endpoint = device.getEndpoint();
        try {
            sender.execute(() -> send(endpoint, userEmail, id));
        } catch (RejectedExecutionException busy) {
            probes.remove(id);
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Inténtalo de nuevo en un momento");
        }
        return id;
    }

    private void send(String endpoint, String userEmail, UUID id) {
        FcmSender.Result result = fcm.sendData(endpoint, Map.of("estado", id.toString()), 60);
        if (result == FcmSender.Result.GONE) {
            subscriptions.deleteByEndpointAndUserEmail(endpoint, userEmail);
        } else if (result == FcmSender.Result.FAILED) {
            log.warn("No se pudo mandar la consulta de estado al móvil");
        }
    }

    /** La respuesta de la app. El identificador aleatorio de la consulta es lo que la autoriza. */
    public void answer(UUID id, boolean enabled) {
        if (id == null) return;
        Probe probe = probes.get(id);
        if (probe != null && !expired(probe)) probe.enabled = enabled;
    }

    /** Lo que ha contestado la app, o null si todavía no ha contestado. */
    public Boolean result(String userEmail, UUID id) {
        Probe probe = id == null ? null : probes.get(id);
        if (probe == null || expired(probe) || !probe.userEmail.equals(userEmail)) return null;
        return probe.enabled;
    }

    private boolean expired(Probe probe) {
        return probe.createdAt.plus(LIFETIME).isBefore(clock.instant());
    }

    private void cleanUp() {
        probes.values().removeIf(this::expired);
    }
}
