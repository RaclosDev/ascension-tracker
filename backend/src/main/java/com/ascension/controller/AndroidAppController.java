package com.ascension.controller;

import com.ascension.service.AndroidAppVersionService;
import com.ascension.util.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** La app de Android de Google Play apunta en la cuenta con qué versión se usa. */
@RestController
@RequestMapping("/api/android-app")
public class AndroidAppController {

    private final AndroidAppVersionService versions;

    public AndroidAppController(AndroidAppVersionService versions) {
        this.versions = versions;
    }

    public record VersionRequest(@Min(1) @Max(1_000_000) int version) {}

    @PutMapping("/version")
    public ResponseEntity<Void> report(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody VersionRequest request) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(401).build();
        versions.record(email, request.version());
        return ResponseEntity.noContent().build();
    }
}
