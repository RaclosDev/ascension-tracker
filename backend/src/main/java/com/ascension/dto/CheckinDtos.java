package com.ascension.dto;

import com.ascension.dto.CoachDtos.Person;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Weekly check-ins: the questions a coach asks and what the client answers each week. */
public final class CheckinDtos {

    private CheckinDtos() {
    }

    /** {@code custom} is false while the coach still uses the default questions. */
    public record Template(List<String> questions, boolean custom) {
    }

    public record TemplateRequest(@NotNull @Size(max = 10) List<@NotBlank @Size(max = 200) String> questions) {
    }

    public record Answer(String question, String answer) {
    }

    /** {@code answers} follow the order of the coach's questions; missing ones are left blank. */
    public record CheckinRequest(@Min(1) @Max(5) int energy, @Min(1) @Max(5) int sleep,
                                 @Min(1) @Max(5) Integer trainingAdherence, @Min(1) @Max(5) Integer dietAdherence,
                                 @Size(max = 10) List<@Size(max = 1000) String> answers,
                                 @Size(max = 2000) String notes,
                                 @jakarta.validation.constraints.Pattern(regexp = "PARTIAL|FINAL") String submissionStatus) {
    }

    /** {@code edit} corrects the reply already sent instead of answering again. */
    public record ReplyRequest(@NotBlank @Size(max = 2000) String reply, Instant expectedUpdatedAt, Boolean edit) {
    }
    public record Update(String role, String body, Instant createdAt) { }
    public record UpdateRequest(@NotBlank @Size(max = 2000) String body, @NotNull Instant expectedUpdatedAt, boolean finalReview) { }

    /**
     * The newest check-in of one client still waiting for the coach's reply, with only what the review list shows
     * before opening it: energy, sleep and the answers (to spot pain).
     */
    public record PendingCheckin(UUID linkId, UUID id, LocalDate weekStart, int energy, int sleep, List<Answer> answers) {
    }

    /** {@code weightAvg} is the week's average weight, only while the client shares body data. */
    public record Checkin(UUID id, UUID linkId, LocalDate weekStart, Double weightAvg, int energy, int sleep,
                          Integer trainingAdherence, Integer dietAdherence, List<Answer> answers, String notes,
                          String coachReply, Instant repliedAt, Instant createdAt, Instant updatedAt,
                          List<Update> updates, String submissionStatus) {
    }

    /** {@code repliedAt} of the reply the client has just read. */
    public record ReplyReadRequest(@NotNull Instant repliedAt) {
    }

    /**
     * This week's check-in for one coach: the questions to answer and what was sent, if anything.
     * {@code previous} is one of an earlier week whose reply is recent: most are answered with their week over.
     * {@code replyReadAt} is when the last reply they read was written; only the client is told.
     */
    public record ClientCheckin(UUID linkId, Person coach, LocalDate weekStart, List<String> questions,
                                Checkin current, CoachScheduleDtos.Followup followup, List<String> scoreKeys,
                                List<CoachComment> comments, Instant replyReadAt, Checkin previous) {
    }

    /** The comments the client has just had in front of them, by when each was written. */
    public record CommentsReadRequest(@NotNull @Size(max = 60) List<@NotNull Instant> updatedAt) {
    }

    /** What the coach said lately about one workout or, without one, about a day. */
    public record CoachComment(String workoutId, LocalDate day, String text, Instant updatedAt, boolean read) {
    }

    /**
     * {@code role} is CLIENT for check-ins the exporting user sent, COACH for ones they received.
     * {@code replyRead} only goes with their own.
     */
    public record CheckinExport(String role, Person other, Checkin checkin, Boolean replyRead) {
    }
}
