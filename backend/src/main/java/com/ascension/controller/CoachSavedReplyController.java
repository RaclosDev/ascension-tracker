package com.ascension.controller;

import com.ascension.dto.SavedReplyDtos.SaveRequest;
import com.ascension.dto.SavedReplyDtos.SavedReply;
import com.ascension.service.CoachSavedReplyService;
import com.ascension.util.SecurityUtils;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/coach/saved-replies")
public class CoachSavedReplyController {
    private final CoachSavedReplyService service;

    @GetMapping
    public ResponseEntity<List<SavedReply>> list(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(service.list(email));
    }

    @PostMapping
    public ResponseEntity<List<SavedReply>> save(@Valid @RequestBody SaveRequest request, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(service.save(email, request.body()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        service.delete(email, id);
        return ResponseEntity.noContent().build();
    }
}
