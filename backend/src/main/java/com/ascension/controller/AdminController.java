package com.ascension.controller;

import com.ascension.config.AdminProperties;
import com.ascension.dto.AdminDtos.AdminCoach;
import com.ascension.dto.AdminDtos.AdminStatus;
import com.ascension.dto.AdminDtos.CoachPlans;
import com.ascension.dto.AdminDtos.PlanChange;
import com.ascension.dto.ContactDtos.AdminContactRequest;
import com.ascension.service.CoachSubscriptionService;
import com.ascension.service.ContactRequestService;
import com.ascension.service.auth.EmailVerificationService;
import com.ascension.util.PiiMasker;
import com.ascension.util.SecurityUtils;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Back office: coaches' plans, set by hand while billing is a monthly bank transfer. */
@Slf4j
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminController {

    private final AdminProperties adminProperties;
    private final CoachSubscriptionService subscriptionService;
    private final ContactRequestService contactRequestService;
    private final EmailVerificationService verification;
    private final com.ascension.service.CoachAccessService coachAccessService;

    @GetMapping("/me")
    public ResponseEntity<AdminStatus> me(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(new AdminStatus(isAdmin(email)));
    }

    @GetMapping("/coaches")
    public ResponseEntity<CoachPlans> coaches(@AuthenticationPrincipal Jwt jwt) {
        requireAdmin(jwt);
        return ResponseEntity.ok(subscriptionService.adminOverview());
    }

    @PutMapping("/coaches/{coachId}/plan")
    public ResponseEntity<AdminCoach> setPlan(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID coachId,
                                              @Valid @RequestBody PlanChange change) {
        String admin = requireAdmin(jwt);
        AdminCoach updated = subscriptionService.setPlan(coachId, change, admin);
        log.info("Admin {} set coach {} to plan {} until {}", PiiMasker.maskEmail(admin), coachId,
                updated.plan(), updated.currentPeriodEnd());
        return ResponseEntity.ok(updated);
    }

    @GetMapping("/contact-requests")
    public ResponseEntity<List<AdminContactRequest>> contactRequests(@AuthenticationPrincipal Jwt jwt) {
        requireAdmin(jwt);
        return ResponseEntity.ok(contactRequestService.listForAdmin());
    }

    @PutMapping("/contact-requests/{id}/handled")
    public ResponseEntity<Void> setHandled(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                           @RequestBody HandledChange change) {
        requireAdmin(jwt);
        contactRequestService.setHandled(id, change.handled());
        return ResponseEntity.noContent().build();
    }

    public record HandledChange(boolean handled) {
    }

    /** Emails allowed to turn coach mode on, newest first. */
    @GetMapping("/coach-access")
    public ResponseEntity<List<com.ascension.service.CoachAccessService.Grant>> coachAccess(
            @AuthenticationPrincipal Jwt jwt) {
        requireAdmin(jwt);
        return ResponseEntity.ok(coachAccessService.list());
    }

    @PostMapping("/coach-access")
    public ResponseEntity<Void> grantCoachAccess(@AuthenticationPrincipal Jwt jwt,
                                                 @Valid @RequestBody AccessChange change) {
        String admin = requireAdmin(jwt);
        coachAccessService.grant(change.email());
        String person = PiiMasker.maskEmail(change.email());
        log.info("Admin {} granted coach access to {}", PiiMasker.maskEmail(admin), person);
        return ResponseEntity.noContent().build();
    }

    /** The email goes in the body, not the path, so it stays out of access logs. */
    @PostMapping("/coach-access/revoke")
    public ResponseEntity<Void> revokeCoachAccess(@AuthenticationPrincipal Jwt jwt,
                                                  @Valid @RequestBody AccessChange change) {
        String admin = requireAdmin(jwt);
        coachAccessService.revoke(change.email());
        String person = PiiMasker.maskEmail(change.email());
        log.info("Admin {} revoked coach access of {}", PiiMasker.maskEmail(admin), person);
        return ResponseEntity.noContent().build();
    }

    public record AccessChange(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Email
                               @jakarta.validation.constraints.Size(max = 320) String email) {
    }

    private String requireAdmin(Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (!isAdmin(email)) {
            throw new SecurityException("Solo para administradores");
        }
        return email;
    }

    /** Being in the list is not enough: anyone can sign up with an address they do not own, so it must be verified. */
    private boolean isAdmin(String email) {
        return adminProperties.isAdmin(email) && verification.isVerified(email);
    }
}
