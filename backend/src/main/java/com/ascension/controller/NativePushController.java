package com.ascension.controller;

import com.ascension.service.NativePushProbeService;
import com.ascension.service.PushNotificationService;
import com.ascension.service.auth.EmailVerificationService;
import com.ascension.util.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Avisos nativos de la app de Android de Google Play: el móvil se registra con su token de Firebase
 * Cloud Messaging y el servidor le manda por ahí los mismos avisos que a la web (ver FcmSender).
 */
@RestController
@RequestMapping("/api/push")
public class NativePushController {

    private final PushNotificationService pushService;
    private final NativePushProbeService probes;
    private final EmailVerificationService verification;

    public NativePushController(PushNotificationService pushService, NativePushProbeService probes,
                                EmailVerificationService verification) {
        this.pushService = pushService;
        this.probes = probes;
        this.verification = verification;
    }

    public record NativeDeviceRequest(@NotBlank @Size(max = 4096) String token) {}

    public record NativeProbeResponse(UUID probe) {}

    public record NativeStateResponse(Boolean enabled) {}

    public record NativeState(@NotNull UUID probe, boolean enabled) {}

    @PostMapping("/native-devices")
    public ResponseEntity<Void> register(@AuthenticationPrincipal Jwt jwt,
                                         @Valid @RequestBody NativeDeviceRequest request) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(401).build();
        // Como en /subscribe: avisos de una dirección que nadie ha demostrado todavía, no.
        verification.requireVerified(email);
        pushService.saveNativeDevice(email, request.token());
        return ResponseEntity.ok().build();
    }

    @DeleteMapping("/native-devices")
    public ResponseEntity<Void> unregister(@AuthenticationPrincipal Jwt jwt,
                                           @Valid @RequestBody NativeDeviceRequest request) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(401).build();
        pushService.removeNativeDevice(email, request.token());
        return ResponseEntity.ok().build();
    }

    /** Pregunta a la app de este móvil si tiene los avisos activados (ver NativePushProbeService). */
    @PostMapping("/native-devices/probes")
    public ResponseEntity<NativeProbeResponse> probe(@AuthenticationPrincipal Jwt jwt,
                                                     @Valid @RequestBody NativeDeviceRequest request) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(401).build();
        return ResponseEntity.ok(new NativeProbeResponse(probes.start(email, request.token())));
    }

    @GetMapping("/native-devices/probes/{probe}")
    public ResponseEntity<NativeStateResponse> probeResult(@AuthenticationPrincipal Jwt jwt,
                                                           @PathVariable UUID probe) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(401).build();
        return ResponseEntity.ok(new NativeStateResponse(probes.result(email, probe)));
    }

    /**
     * La app de Android contesta a la consulta, sin sesión: el identificador aleatorio de la
     * consulta viaja en el mensaje de FCM y es lo único que autoriza la respuesta.
     */
    @PostMapping("/native-state")
    public ResponseEntity<Void> answer(@Valid @RequestBody NativeState state) {
        probes.answer(state.probe(), state.enabled());
        return ResponseEntity.noContent().build();
    }
}
