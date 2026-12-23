package com.ascension.controller;

import com.ascension.util.AppClock;
import com.ascension.dto.CheckinDtos.Checkin;
import com.ascension.dto.CheckinDtos.CheckinRequest;
import com.ascension.dto.CheckinDtos.ClientCheckin;
import com.ascension.dto.CoachDtos.AccessLogEntry;
import com.ascension.dto.CoachDtos.InvitationPreview;
import com.ascension.dto.CoachDtos.MyCoach;
import com.ascension.dto.CoachDtos.Permissions;
import com.ascension.dto.CoachDtos.WorkoutComment;
import com.ascension.dto.NutritionPlanDtos.NutritionPlan;
import com.ascension.dto.ProgramDtos.TodayPlan;
import com.ascension.exception.InvalidInputException;
import com.ascension.service.CheckinNotifier;
import com.ascension.service.CheckinService;
import com.ascension.service.ClientProgramService;
import com.ascension.service.CoachSessionService;
import com.ascension.service.CoachService;
import com.ascension.service.NutritionPlanService;
import com.ascension.util.SecurityUtils;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** The client's side of coaching: accepting an invitation, choosing what to share, and leaving. */
@RestController
@RequestMapping("/api/coaching")
@RequiredArgsConstructor
public class CoachingController {

    private final CoachService coachService;
    private final ClientProgramService clientProgramService;
    private final CoachSessionService sessionService;
    private final com.ascension.service.CoachDayCommentService dayCommentService;
    private final com.ascension.service.CommentReplyService commentReplyService;
    private final NutritionPlanService nutritionPlanService;
    private final CheckinService checkinService;
    private final CheckinNotifier checkinNotifier;
    private final com.ascension.service.PowerliftingService powerliftingService;

    /** The athlete's best mark per lift as their coach records it, so the app shows the same record. */
    @GetMapping("/powerlifting/marks")
    public ResponseEntity<List<com.ascension.dto.PowerliftingDtos.OwnMark>> powerMarks(
            @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(powerliftingService.ownBestMarks(email));
    }

    /**
     * What each active program prescribes on {@code date}: the client's local day, since the server's
     * may differ near midnight. Defaults to the server's today.
     */
    @GetMapping("/today")
    public ResponseEntity<List<TodayPlan>> today(@RequestParam(required = false)
                                                 @org.springframework.format.annotation.DateTimeFormat(
                                                         iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE)
                                                 LocalDate date,
                                                 @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        LocalDate serverToday = AppClock.today();
        LocalDate day = date == null ? serverToday : date;
        if (day.isBefore(serverToday.minusDays(2)) || day.isAfter(serverToday.plusDays(2))) {
            throw new InvalidInputException("La fecha debe ser la de hoy");
        }
        return ResponseEntity.ok(clientProgramService.today(email, day));
    }

    /**
     * The nutrition targets a coach sets for this user, while in force; 204 when there are none. A past
     * {@code date} gets the plan that was in force that day: a new plan never rewrites yesterday.
     */
    @GetMapping("/nutrition-plan")
    public ResponseEntity<NutritionPlan> nutritionPlan(@RequestParam(required = false)
                                                       @org.springframework.format.annotation.DateTimeFormat(
                                                               iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE)
                                                       LocalDate date,
                                                       @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        boolean past = date != null && date.isBefore(AppClock.today());
        return (past ? nutritionPlanService.inForceOn(email, date) : nutritionPlanService.inForce(email))
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/programs/{assignmentId}/end")
    public ResponseEntity<Void> endProgram(@PathVariable UUID assignmentId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        clientProgramService.end(email, assignmentId);
        return ResponseEntity.noContent().build();
    }

    /** What the client's coaches said about one of the client's own workouts. */
    @GetMapping("/workouts/{workoutId}/comments")
    public ResponseEntity<List<WorkoutComment>> workoutComments(@PathVariable String workoutId,
                                                                @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(sessionService.commentsFor(email, workoutId));
    }

    /** What this coach said about the client's days between two dates, both included. */
    @GetMapping("/coaches/{linkId}/day-comments")
    public ResponseEntity<List<com.ascension.dto.CoachDtos.DayComment>> dayComments(
            @PathVariable UUID linkId,
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(
                    iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(
                    iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) LocalDate to,
            @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(dayCommentService.forClient(email, linkId, from, to));
    }

    /** The invitation code goes in the body: addresses end up in the logs of every server on the way. */
    public record InvitationToken(@jakarta.validation.constraints.NotBlank String token, Permissions permissions) {
        @Override
        public String toString() {
            return "InvitationToken[]";
        }
    }

    @PostMapping("/invitations/preview")
    public ResponseEntity<InvitationPreview> preview(@Valid @RequestBody InvitationToken body, @AuthenticationPrincipal Jwt jwt) {
        return preview(body.token(), jwt);
    }

    @PostMapping("/invitations/accept")
    public ResponseEntity<MyCoach> accept(@Valid @RequestBody InvitationToken body, @AuthenticationPrincipal Jwt jwt) {
        return accept(body.token(), body.permissions(), jwt);
    }

    /** Kept, with the accept below, for copies of the app installed before the code moved to the body. */
    @GetMapping("/invitations/{token}")
    public ResponseEntity<InvitationPreview> preview(@PathVariable String token, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.previewInvitation(email, token));
    }

    @PostMapping("/invitations/{token}/accept")
    public ResponseEntity<MyCoach> accept(@PathVariable String token, @RequestBody Permissions permissions,
                                          @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.acceptInvitation(email, token, permissions));
    }

    @GetMapping("/coaches")
    public ResponseEntity<List<MyCoach>> coaches(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.listMyCoaches(email));
    }

    @PatchMapping("/coaches/{linkId}")
    public ResponseEntity<Void> updatePermissions(@PathVariable UUID linkId, @RequestBody Permissions permissions,
                                                  @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        coachService.updatePermissions(email, linkId, permissions);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/coaches/{linkId}/end")
    public ResponseEntity<Void> end(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        coachService.endLinkAsClient(email, linkId);
        return ResponseEntity.noContent().build();
    }

    /** This week's questions from this coach and what was already sent. */
    @GetMapping("/coaches/{linkId}/checkin")
    public ResponseEntity<ClientCheckin> checkin(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(checkinService.current(email, linkId, java.time.Instant.now()));
    }

    /** Sends this week's check-in, or changes it while the coach has not replied. */
    @PutMapping("/coaches/{linkId}/checkin")
    public ResponseEntity<Checkin> sendCheckin(@PathVariable UUID linkId, @Valid @RequestBody CheckinRequest request,
                                               @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        Checkin sent = checkinService.submit(email, linkId, request, java.time.Instant.now());
        checkinNotifier.submitted(linkId, sent);
        return ResponseEntity.ok(sent);
    }

    @GetMapping("/coaches/{linkId}/checkins")
    public ResponseEntity<List<Checkin>> checkins(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(checkinService.history(email, linkId));
    }

    /** The reply just read, so that it is not news on another device. */
    @PutMapping("/coaches/{linkId}/reply-read")
    public ResponseEntity<Void> replyRead(@PathVariable UUID linkId,
            @Valid @RequestBody com.ascension.dto.CheckinDtos.ReplyReadRequest request, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        checkinService.markReplyRead(email, linkId, request.repliedAt());
        return ResponseEntity.noContent().build();
    }

    /** The client's answer to a comment of their coach; without text it is taken back. */
    @PutMapping("/comments/{commentId}/reply")
    public ResponseEntity<Void> replyToComment(@PathVariable UUID commentId,
            @Valid @RequestBody com.ascension.dto.CoachDtos.ReplyRequest request, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        commentReplyService.reply(email, commentId, request.text());
        return ResponseEntity.noContent().build();
    }

    /** The comments just read, for the same reason. */
    @PutMapping("/comments-read")
    public ResponseEntity<Void> commentsRead(@Valid @RequestBody com.ascension.dto.CheckinDtos.CommentsReadRequest request,
                                             @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        checkinService.markCommentsRead(email, request.updatedAt());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/coaches/{linkId}/checkins/{checkinId}/updates")
    public ResponseEntity<Checkin> addCheckinUpdate(@PathVariable UUID linkId, @PathVariable UUID checkinId,
            @Valid @RequestBody com.ascension.dto.CheckinDtos.UpdateRequest request, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        Checkin updated = checkinService.addUpdate(email, linkId, checkinId, request, java.time.Instant.now());
        checkinNotifier.submitted(linkId, updated);
        return ResponseEntity.ok(updated);
    }

    @GetMapping("/access-log")
    public ResponseEntity<List<AccessLogEntry>> accessLog(@AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(coachService.accessLog(email));
    }
}
