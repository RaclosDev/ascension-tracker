package com.ascension.controller;

import com.ascension.dto.ClientStatusDtos.ClientStatus;
import com.ascension.dto.CoachDtos.CoachClient;
import com.ascension.dto.CoachDtos.CoachStatus;
import com.ascension.dto.CoachDtos.CreatedInvitation;
import com.ascension.dto.CoachDtos.InvitationRequest;
import com.ascension.dto.CoachDtos.PendingInvitation;
import com.ascension.service.ClientStatusService;
import com.ascension.service.CoachService;
import com.ascension.util.SecurityUtils;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** The coach managing their own profile, invitations and client list. */
@RestController
@RequestMapping("/api/coach")
@RequiredArgsConstructor
public class CoachController {

    private final CoachService coachService;
    private final com.ascension.service.ConsentService consentService;
    private final ClientStatusService clientStatusService;
    private final com.ascension.service.CoachHomeService homeService;
    private final com.ascension.service.CoachSetupService setupService;
    private final com.ascension.service.CoachScheduleService scheduleService;
    private final com.ascension.service.CoachAccessService accessService;
    private final com.ascension.service.CoachWeekReviewService weekReviewService;
    private final com.ascension.service.CommentReplyService commentReplyService;

    @GetMapping("/profile")
    public ResponseEntity<CoachStatus> profile(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        boolean coach = coachService.isCoach(email);
        return ResponseEntity.ok(new CoachStatus(coach, coach || accessService.allowed(email)));
    }

    @PostMapping("/profile")
    public ResponseEntity<CoachStatus> activate(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        // Invite-only: whoever is not a coach yet needs an admin to grant the access first.
        if (!coachService.isCoach(email)) accessService.requireAllowed(email);
        coachService.activateCoach(email);
        // Turning coach mode on is the act of accepting the coach terms shown on that screen.
        consentService.grant(email, com.ascension.dto.ConsentDtos.Kind.COACH_TERMS);
        return ResponseEntity.ok(new CoachStatus(true, true));
    }

    @GetMapping("/subscription")
    public ResponseEntity<com.ascension.dto.CoachSubscriptionDtos.Subscription> subscription(
            @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.subscription(email));
    }

    @GetMapping("/billing")
    public ResponseEntity<com.ascension.dto.CoachSubscriptionDtos.Billing> billing(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.billing(email));
    }

    @GetMapping("/invitations")
    public ResponseEntity<List<PendingInvitation>> invitations(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.listInvitations(email));
    }

    @PostMapping("/invitations")
    public ResponseEntity<CreatedInvitation> invite(@Valid @RequestBody(required = false) InvitationRequest request,
                                                    @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.status(HttpStatus.CREATED).body(coachService.createInvitation(email, request));
    }

    @PostMapping("/invitations/{id}/renew")
    public ResponseEntity<CreatedInvitation> renew(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.renewInvitation(email, id));
    }

    @DeleteMapping("/invitations/{id}")
    public ResponseEntity<Void> revoke(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        coachService.revokeInvitation(email, id);
        return ResponseEntity.noContent().build();
    }

    /** The Monday review of every active client; {@code start} is any day of the week, by default the last full one. */
    @GetMapping("/clients/week")
    public ResponseEntity<com.ascension.dto.CoachWeekReviewDtos.Week> week(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false)
            @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE)
            java.time.LocalDate start) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(weekReviewService.week(email, start));
    }

    public record ContactPhone(@jakarta.validation.constraints.Size(max = 30) String phone) {
    }

    @PutMapping("/clients/{linkId}/contact")
    public ResponseEntity<Void> contactPhone(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID linkId,
                                             @Valid @RequestBody ContactPhone body) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        weekReviewService.setPhone(email, linkId, body.phone());
        return ResponseEntity.noContent().build();
    }

    public record Contacted(Instant at) {
    }

    @PostMapping("/clients/{linkId}/contacted")
    public ResponseEntity<Contacted> contacted(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID linkId) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(new Contacted(weekReviewService.markContacted(email, linkId)));
    }

    @GetMapping("/clients/former")
    public ResponseEntity<List<com.ascension.dto.CoachDtos.FormerClient>> formerClients(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.listFormerClients(email));
    }

    @GetMapping("/clients")
    public ResponseEntity<List<CoachClient>> clients(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.listClients(email));
    }

    @GetMapping("/clients/{linkId}")
    public ResponseEntity<CoachClient> client(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.client(email, linkId));
    }

    /** The traffic light for every active client: who needs attention today and why. */
    @GetMapping("/clients/status")
    public ResponseEntity<List<ClientStatus>> clientStatus(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(clientStatusService.forCoach(email, Instant.now()));
    }

    /** Key lifts and upcoming meets for the coach's home. */
    @GetMapping("/home")
    public ResponseEntity<com.ascension.dto.CoachHomeDtos.Home> home(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(homeService.home(email, Instant.now()));
    }

    /** The athlete's answer just read, so that it is no longer news. */
    @PutMapping("/comments/{commentId}/reply-read")
    public ResponseEntity<Void> commentReplyRead(@PathVariable UUID commentId,
            @Valid @RequestBody com.ascension.dto.CoachDtos.CommentReplyRead request,
            @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        commentReplyService.markRead(email, commentId, request.repliedAt());
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/clients/{linkId}/setup")
    public ResponseEntity<com.ascension.dto.CoachSetupDtos.Setup> setup(
            @PathVariable UUID linkId, @Valid @RequestBody com.ascension.dto.CoachSetupDtos.Setup setup,
            @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(setupService.save(email, linkId, setup));
    }

    @PutMapping("/clients/{linkId}/notes")
    public ResponseEntity<com.ascension.dto.CoachSetupDtos.CoachNotes> notes(
            @PathVariable UUID linkId, @Valid @RequestBody com.ascension.dto.CoachSetupDtos.CoachNotes notes,
            @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(setupService.saveNotes(email, linkId, notes));
    }

    @GetMapping("/clients/{linkId}/status")
    public ResponseEntity<ClientStatus> status(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(clientStatusService.forClient(email, linkId, Instant.now()));
    }

    @PutMapping("/clients/{linkId}/schedule")
    public ResponseEntity<com.ascension.dto.CoachScheduleDtos.Followup> schedule(
            @PathVariable UUID linkId, @Valid @RequestBody com.ascension.dto.CoachScheduleDtos.Schedule schedule,
            @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(scheduleService.save(email, linkId, schedule));
    }

    @PostMapping("/clients/{linkId}/end")
    public ResponseEntity<Void> endClient(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        coachService.endLinkAsCoach(email, linkId);
        return ResponseEntity.noContent().build();
    }
}
