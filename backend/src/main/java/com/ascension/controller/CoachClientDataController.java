package com.ascension.controller;

import com.ascension.util.AppClock;
import com.ascension.dto.CoachDtos.CommentRequest;
import com.ascension.dto.CoachDtos.Targets;
import com.ascension.dto.CustomExerciseDTO;
import com.ascension.dto.DashboardDTO;
import com.ascension.dto.FoodLogDTO;
import com.ascension.dto.MacrosDTO;
import com.ascension.dto.ProgressPhotoDtos.PhotoList;
import com.ascension.dto.ProgramDtos.TodayDay;
import com.ascension.dto.RecentWorkoutDTO;
import com.ascension.dto.UserSettingsDTO;
import com.ascension.dto.WeekSummaryDTO;
import com.ascension.dto.WeightEntryDTO;
import com.ascension.dto.WorkoutDTO;
import com.ascension.dto.WorkoutStatsDTO;
import com.ascension.service.CoachAccessPolicy;
import com.ascension.service.CoachAccessPolicy.Action;
import com.ascension.service.CoachSessionService;
import com.ascension.service.CustomExerciseService;
import com.ascension.service.MacroCalculatorService;
import com.ascension.service.NutritionLogService;
import com.ascension.service.ProgressPhotoService;
import com.ascension.service.SettingsService;
import com.ascension.service.StepsService;
import com.ascension.service.WeightService;
import com.ascension.service.WorkoutService;
import com.ascension.util.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;

/**
 * Read-only view of a client's data for their coach. Every endpoint resolves the client through
 * {@link CoachAccessPolicy#require}, then reuses the client's own read path with the client's email,
 * so a coach never sees more than the client would. The only write is the coach's own comment on a workout.
 */
@Validated
@RestController
@RequestMapping("/api/coach/clients/{linkId}")
@RequiredArgsConstructor
public class CoachClientDataController {

    private final CoachAccessPolicy accessPolicy;
    private final WeightService weightService;
    private final StepsService stepsService;
    private final WorkoutService workoutService;
    private final NutritionLogService nutritionLogService;
    private final SettingsService settingsService;
    private final MacroCalculatorService macroCalculator;
    private final CustomExerciseService customExerciseService;
    private final CoachSessionService sessionService;
    private final com.ascension.service.CoachDayCommentService dayCommentService;
    private final ProgressPhotoService photoService;
    private final com.ascension.service.CoachSetupService setupService;

    @GetMapping("/weights")
    public ResponseEntity<List<WeightEntryDTO>> weights(
            @PathVariable UUID linkId,
            @RequestParam(defaultValue = "365") @Min(value = 1, message = "Indica al menos 1 día") @Max(value = 3660, message = "Como mucho 10 años") int days,
            @AuthenticationPrincipal Jwt jwt) {
        LocalDate from = AppClock.today().minusDays(days);
        return read(jwt, linkId, Action.VIEW_WEIGHT, email -> weightService.getEntriesSince(email, from));
    }

    @GetMapping("/weights/dashboard")
    public ResponseEntity<DashboardDTO> weightDashboard(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        var agreed = setupService.agreedGoal(linkId);
        return read(jwt, linkId, Action.VIEW_WEIGHT, email -> weightService.getDashboard(email, agreed.weight(), agreed.start()));
    }

    @GetMapping("/weights/weekly")
    public ResponseEntity<List<WeekSummaryDTO>> weightWeekly(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_WEIGHT, weightService::getWeeklySummaries);
    }

    @GetMapping("/progress-photos")
    public ResponseEntity<PhotoList> progressPhotos(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_PHOTOS, photoService::list);
    }

    @GetMapping("/steps/weekly")
    public ResponseEntity<List<WeekSummaryDTO>> stepsWeekly(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_STEPS, stepsService::getWeeklySummaries);
    }

    @GetMapping("/workouts")
    public ResponseEntity<Page<WorkoutDTO>> workouts(
            @PathVariable UUID linkId,
            @RequestParam(defaultValue = "0") @Min(value = 0, message = "La página debe ser mayor o igual a 0") int page,
            @RequestParam(defaultValue = "10") @Min(value = 1, message = "El tamaño de página debe ser al menos 1") @Max(value = 100, message = "El tamaño de página no puede exceder 100") int size,
            @RequestParam(defaultValue = "ALL") @jakarta.validation.constraints.Pattern(regexp = "ALL|FREE|PRESCRIBED") String origin,
            @RequestParam(defaultValue = "") @jakarta.validation.constraints.Size(max = 120) String search,
            @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_WORKOUTS, email -> workoutService.getCoachHistory(email, page, size, origin, search));
    }

    @GetMapping("/workouts/stats")
    public ResponseEntity<WorkoutStatsDTO> workoutStats(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_WORKOUTS, workoutService::getStats);
    }

    /** Workouts started in [since, until), at most a year, with only what the coach's screens read. */
    @GetMapping("/workouts/recent")
    public ResponseEntity<List<RecentWorkoutDTO>> recentWorkouts(
            @PathVariable UUID linkId,
            @RequestParam @Min(value = 0, message = "El parámetro 'since' no puede ser negativo") Long since,
            @RequestParam(required = false) @Min(value = 0, message = "El parámetro 'until' no puede ser negativo") Long until,
            @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_WORKOUTS, email -> workoutService.getRecentWorkouts(email, since, until, true));
    }

    /** The client's own exercises, so the coach sees their names in workouts and charts. */
    @GetMapping("/workouts/custom-exercises")
    public ResponseEntity<List<CustomExerciseDTO>> customExercises(@PathVariable UUID linkId,
                                                                   @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_WORKOUTS, email -> customExerciseService.getCustomExercises(email)
                .stream()
                .map(ex -> CustomExerciseDTO.builder().id(ex.getId()).name(ex.getName())
                        .muscle(ex.getMuscle()).equipment(ex.getEquipment()).build())
                .toList());
    }

    /** The coach's exercises this client was prescribed, deleted ones too, to put a name to what was done. */
    @GetMapping("/workouts/given-exercises")
    public ResponseEntity<List<CustomExerciseDTO>> givenExercises(@PathVariable UUID linkId,
                                                                  @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_WORKOUTS,
                email -> customExerciseService.getExercisesGivenBy(SecurityUtils.extractEmail(jwt), email));
    }

    @GetMapping("/workouts/{workoutId}")
    public ResponseEntity<WorkoutDTO> workout(@PathVariable UUID linkId, @PathVariable String workoutId,
                                              @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_WORKOUTS, email -> workoutService.getWorkoutDetail(email, workoutId));
    }

    @GetMapping("/workouts/{workoutId}/comment")
    public ResponseEntity<com.ascension.dto.CoachDtos.OwnComment> workoutComment(
            @PathVariable UUID linkId, @PathVariable String workoutId, @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(sessionService.comment(
                accessPolicy.require(email, linkId, Action.VIEW_WORKOUTS), workoutId));
    }

    @GetMapping("/workouts/{workoutId}/prescription")
    public ResponseEntity<TodayDay> workoutPrescription(@PathVariable UUID linkId, @PathVariable String workoutId,
                                                         @AuthenticationPrincipal Jwt jwt) {
        String email = SecurityUtils.extractEmail(jwt);
        if (email == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return sessionService.workoutPrescription(accessPolicy.require(email, linkId, Action.VIEW_WORKOUTS), workoutId)
                .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }


    /** The coach's comment on one of the client's workouts; saving again replaces it. */
    @PutMapping("/workouts/{workoutId}/comment")
    public ResponseEntity<Void> comment(@PathVariable UUID linkId, @PathVariable String workoutId,
                                        @Valid @RequestBody CommentRequest request,
                                        @AuthenticationPrincipal Jwt jwt) {
        String coachEmail = SecurityUtils.extractEmail(jwt);
        if (coachEmail == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        sessionService.comment(accessPolicy.require(coachEmail, linkId, Action.COMMENT_WORKOUT), workoutId,
                request.text());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/workouts/{workoutId}/comment")
    public ResponseEntity<Void> deleteComment(@PathVariable UUID linkId, @PathVariable String workoutId,
                                              @AuthenticationPrincipal Jwt jwt) {
        String coachEmail = SecurityUtils.extractEmail(jwt);
        if (coachEmail == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        sessionService.deleteComment(accessPolicy.require(coachEmail, linkId, Action.COMMENT_WORKOUT), workoutId);
        return ResponseEntity.noContent().build();
    }

    /** The coach's own comments on the client's days between two dates, both included. */
    @GetMapping("/day-comments")
    public ResponseEntity<List<com.ascension.dto.CoachDtos.DayComment>> dayComments(
            @PathVariable UUID linkId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @AuthenticationPrincipal Jwt jwt) {
        String coachEmail = SecurityUtils.extractEmail(jwt);
        if (coachEmail == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(dayCommentService.list(
                accessPolicy.require(coachEmail, linkId, Action.COMMENT_DAY), from, to));
    }

    /** The coach's comment on one day of the client's week; saving again replaces it. */
    @PutMapping("/day-comments/{day}")
    public ResponseEntity<Void> dayComment(@PathVariable UUID linkId,
                                           @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
                                           @Valid @RequestBody CommentRequest request,
                                           @AuthenticationPrincipal Jwt jwt) {
        String coachEmail = SecurityUtils.extractEmail(jwt);
        if (coachEmail == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        dayCommentService.save(accessPolicy.require(coachEmail, linkId, Action.COMMENT_DAY), day, request.text());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/day-comments/{day}")
    public ResponseEntity<Void> deleteDayComment(@PathVariable UUID linkId,
                                                 @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
                                                 @AuthenticationPrincipal Jwt jwt) {
        String coachEmail = SecurityUtils.extractEmail(jwt);
        if (coachEmail == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        dayCommentService.delete(accessPolicy.require(coachEmail, linkId, Action.COMMENT_DAY), day);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/nutrition/logs")
    public ResponseEntity<List<FoodLogDTO>> foodLogs(
            @PathVariable UUID linkId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_NUTRITION, email -> nutritionLogService.getFoodLogsByDate(email, date));
    }

    @GetMapping("/nutrition/calories/weekly")
    public ResponseEntity<List<WeekSummaryDTO>> caloriesWeekly(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        return read(jwt, linkId, Action.VIEW_NUTRITION, nutritionLogService::getWeeklyCalories);
    }

    @GetMapping("/targets")
    public ResponseEntity<Targets> targets(@PathVariable UUID linkId, @AuthenticationPrincipal Jwt jwt) {
        String coachEmail = SecurityUtils.extractEmail(jwt);
        if (coachEmail == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        CoachAccessPolicy.ClientAccess access = accessPolicy.require(coachEmail, linkId, Action.VIEW_TARGETS);
        UserSettingsDTO settings = settingsService.getSettings(access.clientEmail());
        return ResponseEntity.ok(toTargets(settings == null ? new UserSettingsDTO() : settings,
                macroCalculator.ownTargets(access.clientEmail()), access.body()));
    }

    private <T> ResponseEntity<T> read(Jwt jwt, UUID linkId, Action action, Function<String, T> loader) {
        String coachEmail = SecurityUtils.extractEmail(jwt);
        if (coachEmail == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        String clientEmail = accessPolicy.require(coachEmail, linkId, action).clientEmail();
        return ResponseEntity.ok(loader.apply(clientEmail));
    }

    /**
     * The targets in force, as the client's diary reads them, not the figures left over from another strategy.
     * The balanced split comes from the body weight: its grams are only told to a coach who may see the weight.
     */
    private static Targets toTargets(UserSettingsDTO settings, MacrosDTO own, boolean body) {
        String strategy = settings.getMacroStrategy();
        boolean grams = body || "CUSTOM_GRAMS".equals(strategy) || "CUSTOM_PCT".equals(strategy);
        return new Targets(own.getKcal(), strategy,
                settings.getCustomProteinPct(), settings.getCustomFatPct(), settings.getCustomCarbsPct(),
                grams ? whole(own.getProtein()) : null, grams ? whole(own.getFat()) : null,
                grams ? whole(own.getCarbs()) : null);
    }

    private static Double whole(Double grams) {
        return grams == null ? null : (double) Math.round(grams);
    }
}
