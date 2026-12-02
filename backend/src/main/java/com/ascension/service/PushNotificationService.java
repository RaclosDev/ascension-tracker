package com.ascension.service;

import com.ascension.model.PushSubscription;
import com.ascension.model.RestTimer;
import com.ascension.repository.PushSubscriptionRepository;
import tools.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import nl.martijndwars.webpush.Subscription;
import nl.martijndwars.webpush.Urgency;
import org.apache.http.HttpResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

@Slf4j
@Service
public class PushNotificationService {

    /** Devices one account can keep registered; past that the oldest are dropped. */
    static final int MAX_SUBSCRIPTIONS_PER_USER = 10;

    @Value("${app.push.vapid-public-key:CHANGE_ME}")
    private String vapidPublicKey;

    @Value("${app.push.http-timeout-sec:10}")
    private int httpTimeoutSec;

    private PushService pushService;

    private final PushSubscriptionRepository subscriptionRepo;
    private final RestTimerService restTimerService;
    private final ThreadPoolTaskExecutor pushExecutor;
    private final FcmSender fcm;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public PushNotificationService(
            PushSubscriptionRepository subscriptionRepo,
            RestTimerService restTimerService,
            @Qualifier("pushNotificationExecutor") ThreadPoolTaskExecutor pushExecutor,
            @Autowired(required = false) PushService pushService,
            FcmSender fcm
    ) {
        this.subscriptionRepo = subscriptionRepo;
        this.restTimerService = restTimerService;
        this.pushExecutor = pushExecutor;
        this.pushService = pushService;
        this.fcm = fcm;
    }

    public void setPushService(PushService pushService) {
        this.pushService = pushService;
    }

    public String getVapidPublicKey() {
        return vapidPublicKey;
    }

    @Transactional
    public void saveSubscription(String userEmail, Subscription subscription) {
        subscriptionRepo.findByEndpoint(subscription.endpoint).ifPresentOrElse(
                sub -> {
                    // Another account may take over an endpoint only from the same browser, which
                    // proves it by sending the same keys; knowing the endpoint URL is not enough.
                    boolean sameAccount = userEmail.equals(sub.getUserEmail());
                    boolean sameKeys = java.util.Objects.equals(sub.getP256dh(), subscription.keys.p256dh)
                            && java.util.Objects.equals(sub.getAuth(), subscription.keys.auth);
                    if (!sameAccount && !sameKeys) {
                        throw new SecurityException("Push endpoint belongs to another subscription");
                    }
                    sub.setUserEmail(userEmail);
                    sub.setP256dh(subscription.keys.p256dh);
                    sub.setAuth(subscription.keys.auth);
                    subscriptionRepo.save(sub);
                },
                () -> {
                    List<PushSubscription> existing = new java.util.ArrayList<>(subscriptionRepo.findByUserEmail(userEmail));
                    existing.sort(java.util.Comparator.comparing(PushSubscription::getId));
                    int excess = existing.size() - (MAX_SUBSCRIPTIONS_PER_USER - 1);
                    if (excess > 0) {
                        subscriptionRepo.deleteAll(existing.subList(0, excess));
                        subscriptionRepo.flush();
                    }
                    PushSubscription sub = PushSubscription.builder()
                            .userEmail(userEmail)
                            .endpoint(subscription.endpoint)
                            .p256dh(subscription.keys.p256dh)
                            .auth(subscription.keys.auth)
                            .build();
                    subscriptionRepo.save(sub);
                }
        );
    }

    /** Los móviles de la app no usan las claves de Web Push: las columnas no admiten vacíos. */
    static final String NATIVE_KEY = "fcm";

    /** Si el servidor puede enviar avisos a la app de Android por FCM. */
    public boolean isNativePushEnabled() {
        return fcm.isEnabled();
    }

    /**
     * Guarda el móvil de la app de Android (su token de FCM). El token solo lo conoce la app de ese
     * móvil, que se lo da a la web al abrirla: si estaba con otra cuenta (cambio de sesión en el mismo
     * móvil), pasa a esta.
     */
    @Transactional
    public void saveNativeDevice(String userEmail, String token) {
        if (!FcmSender.isValidToken(token)) throw new IllegalArgumentException("Dispositivo no válido");
        if (!fcm.isEnabled()) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "Los avisos de la app no están disponibles ahora mismo");
        }
        String endpoint = FcmSender.endpointFor(token);
        java.util.Optional<PushSubscription> existing = subscriptionRepo.findByEndpoint(endpoint);
        if (existing.isPresent()) {
            PushSubscription sub = existing.get();
            if (!userEmail.equals(sub.getUserEmail())) {
                sub.setUserEmail(userEmail);
                subscriptionRepo.save(sub);
            }
            return;
        }
        List<PushSubscription> current = new java.util.ArrayList<>(subscriptionRepo.findByUserEmail(userEmail));
        current.sort(java.util.Comparator.comparing(PushSubscription::getId));
        int excess = current.size() - (MAX_SUBSCRIPTIONS_PER_USER - 1);
        if (excess > 0) {
            subscriptionRepo.deleteAll(current.subList(0, excess));
            subscriptionRepo.flush();
        }
        subscriptionRepo.save(PushSubscription.builder()
                .userEmail(userEmail)
                .endpoint(endpoint)
                .p256dh(NATIVE_KEY)
                .auth(NATIVE_KEY)
                .build());
    }

    @Transactional
    public void removeNativeDevice(String userEmail, String token) {
        if (!FcmSender.isValidToken(token)) return;
        subscriptionRepo.deleteByEndpointAndUserEmail(FcmSender.endpointFor(token), userEmail);
    }

    @Transactional
    public void removeSubscription(String userEmail) {
        subscriptionRepo.deleteByUserEmail(userEmail);
    }

    @Transactional
    public void removeSubscriptionByEndpoint(String endpoint) {
        subscriptionRepo.deleteByEndpoint(endpoint);
    }

    @Transactional
    public void removeSubscriptionByEndpoint(String endpoint, String userEmail) {
        subscriptionRepo.deleteByEndpointAndUserEmail(endpoint, userEmail);
    }

    /**
     * Schedule a persisted rest notification to fire after `delaySec` seconds.
     * Cancels any pending rest timer for this user.
     */
    public Long scheduleRestNotification(String userEmail, int delaySec) {
        return restTimerService.scheduleTimer(userEmail, delaySec).getId();
    }

    public void cancelRestNotification(String userEmail) {
        restTimerService.cancelTimers(userEmail);
    }

    /**
     * Claims due timers with FOR UPDATE SKIP LOCKED and hands HTTP delivery to pushExecutor,
     * so the scheduler thread never blocks on a push.
     */
    @Scheduled(fixedDelayString = "${app.push.timer-poll-delay-ms:1000}")
    public void pollDueTimers() {
        List<RestTimer> dueTimers = restTimerService.claimDueTimers(Instant.now(), 50);
        for (RestTimer timer : dueTimers) {
            try {
                pushExecutor.submit(() -> {
                    try {
                        if (!restTimerService.renewClaim(timer)) return;
                        boolean delivered = sendPush(timer.getUserEmail(), "¡Descanso terminado!",
                                "Es hora de la siguiente serie.", timer);
                        restTimerService.finishDelivery(timer, delivered);
                    } catch (Exception e) {
                        restTimerService.finishDelivery(timer, false);
                        log.error("Failed to deliver rest timer push notification for user {}", com.ascension.util.PiiMasker.maskEmail(timer.getUserEmail()), e);
                    }
                });
            } catch (java.util.concurrent.RejectedExecutionException e) {
                log.warn("Push executor rejected timer {}, reverting status to PENDING", timer.getId());
                try {
                    restTimerService.finishDelivery(timer, false);
                } catch (Exception re) {
                    log.error("Failed to revert timer {} to PENDING", timer.getId(), re);
                }
            }
        }
    }

    @Scheduled(cron = "${app.push.timer-cleanup-cron:0 0 3 * * *}")
    public void cleanupOldRestTimers() {
        try {
            restTimerService.purgeOldTimers(Instant.now().minus(1, java.time.temporal.ChronoUnit.DAYS));
        } catch (Exception e) {
            log.error("Failed to execute rest timer cleanup job", e);
        }
    }

    public void sendPush(String userEmail, String title, String body) {
        sendPush(userEmail, title, body, null);
    }

    /**
     * Sends a push off the caller's thread, for notifications that must never slow down or fail a request.
     * The service worker opens {@code url} when the notification is tapped.
     */
    public void sendAsync(String userEmail, String title, String body, String tag, String url) {
        try {
            pushExecutor.submit(() -> {
                try {
                    deliver(userEmail, Map.of("title", title, "body", body, "tag", tag, "url", url), null);
                } catch (Exception e) {
                    log.error("Failed to deliver push notification for user {}", com.ascension.util.PiiMasker.maskEmail(userEmail), e);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException e) {
            log.warn("Push executor rejected a notification for user {}", com.ascension.util.PiiMasker.maskEmail(userEmail));
        }
    }

    private boolean sendPush(String userEmail, String title, String body, RestTimer timer) {
        return deliver(userEmail, Map.of(
                "title", title,
                "body", body,
                "tag", timer == null ? "ascension-rest-timer" : "ascension-rest-timer-" + timer.getId()
        ), timer);
    }

    private boolean deliver(String userEmail, Map<String, String> fields, RestTimer timer) {
        if (pushService == null && !fcm.isEnabled()) {
            log.warn("PushService is not initialized. Skipping push to {}", com.ascension.util.PiiMasker.maskEmail(userEmail));
            return false;
        }

        List<PushSubscription> subscriptions = subscriptionRepo.findByUserEmail(userEmail);
        if (subscriptions.isEmpty()) {
            log.debug("No push subscriptions found for {}", com.ascension.util.PiiMasker.maskEmail(userEmail));
            return true;
        }

        String payload;
        try {
            payload = objectMapper.writeValueAsString(fields);
        } catch (Exception e) {
            log.error("Failed to serialize push payload for {}", com.ascension.util.PiiMasker.maskEmail(userEmail), e);
            return false;
        }

        boolean delivered = true;
        for (PushSubscription sub : subscriptions) {
            if (timer != null && !restTimerService.renewClaim(timer)) return false;
            delivered = deliverToSubscription(sub, payload) && delivered;
        }
        return delivered;
    }

    private boolean deliverToSubscription(PushSubscription sub, String payload) {
        if (FcmSender.isNativeEndpoint(sub.getEndpoint())) return deliverToNativeDevice(sub, payload);
        if (pushService == null) return false;
        try {
            Notification notification = new Notification(
                    sub.getEndpoint(),
                    sub.getP256dh(),
                    sub.getAuth(),
                    payload,
                    Urgency.HIGH
            );

            HttpResponse response = executePushSend(notification);
            int statusCode = (response != null && response.getStatusLine() != null)
                    ? response.getStatusLine().getStatusCode()
                    : -1;

            if (statusCode == 404 || statusCode == 410) {
                log.warn("Subscription {} returned HTTP {}, removing dead endpoint", sub.getId(), statusCode);
                removeSubscriptionByEndpoint(sub.getEndpoint());
                return true;
            } else if (statusCode >= 200 && statusCode < 300) {
                log.debug("Push successfully delivered to subscription {}", sub.getId());
                return true;
            } else {
                log.warn("Push to subscription {} returned unexpected HTTP status {}", sub.getId(), statusCode);
            }
        } catch (TimeoutException te) {
            log.warn("Push delivery to subscription {} timed out after {}s", sub.getId(), httpTimeoutSec);
        } catch (Exception e) {
            Throwable cause = (e instanceof ExecutionException || e instanceof CompletionException) && e.getCause() != null
                    ? e.getCause()
                    : e;
            log.error("Failed to send push to subscription {}: {}", sub.getId(), cause.getMessage());
        }
        return false;
    }

    /** Móvil con la app de Android: el aviso va por FCM y lo muestra la propia app. */
    private boolean deliverToNativeDevice(PushSubscription sub, String payload) {
        FcmSender.Result result = fcm.send(sub.getEndpoint(), payload, NATIVE_TTL_SECONDS);
        if (result == FcmSender.Result.GONE) {
            log.warn("Native device {} is no longer registered, removing it", sub.getId());
            removeSubscriptionByEndpoint(sub.getEndpoint());
            return true;
        }
        return result == FcmSender.Result.SENT;
    }

    /** Un aviso de descanso o de seguimiento que llega horas tarde ya no sirve. */
    private static final int NATIVE_TTL_SECONDS = 6 * 60 * 60;

    private HttpResponse executePushSend(Notification notification) throws Exception {
        Future<HttpResponse> future = pushService.sendAsync(notification);
        if (future == null) throw new IllegalStateException("Push provider did not return an asynchronous result");
        try {
            return future.get(httpTimeoutSec, TimeUnit.SECONDS);
        } catch (TimeoutException e) {
            future.cancel(true);
            throw e;
        } catch (InterruptedException e) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw e;
        }
    }
}
