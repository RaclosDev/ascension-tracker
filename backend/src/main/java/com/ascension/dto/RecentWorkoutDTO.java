package com.ascension.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * A workout in the "recent" lists (calendars, charts, previous sets, records), with only what those screens
 * read. The full workout, with notes, videos and set ids, comes from the detail and the paged history.
 * Empty fields are left out of the JSON.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record RecentWorkoutDTO(String id, String name, Long startedAt, Long finishedAt, String notes,
                               List<Exercise> exercises) {

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Exercise(String id, String exerciseId, Variant variant, String supersetId,
                           List<Set> sets) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Variant(String grip, String machine) {
    }

    /** Every set is kept, completed or not: "repeat workout" and previous-set hints count positions. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Set(String type, String weight, String reps, String distance, String duration, String rpe, String rir,
                      Boolean completed) {
    }

    /**
     * The athlete's own screens read dates, exercises, variants and the weight, reps, distance, time, type and
     * state of each set; the turns are for "repeat workout". A coach also reads the workout notes (calendar), RPE and RIR (editor and powerlifting charts) and
     * the exercise id, which keys the rows of the week list.
     */
    public static RecentWorkoutDTO of(WorkoutDTO w, boolean forCoach) {
        List<Exercise> exercises = w.getExercises() == null ? List.of() : w.getExercises().stream()
                .map(e -> new Exercise(forCoach ? e.getId() : null, e.getExerciseId(), variant(e.getVariant()),
                        e.getSupersetId(),
                        e.getSets() == null ? List.of() : e.getSets().stream()
                                .map(s -> new Set(s.getType(), s.getWeight(), s.getReps(), s.getDistance(), s.getDuration(),
                                        forCoach ? s.getRpe() : null, forCoach ? s.getRir() : null, s.getCompleted()))
                                .toList()))
                .toList();
        return new RecentWorkoutDTO(w.getId(), w.getName(), w.getStartedAt(), w.getFinishedAt(),
                forCoach ? w.getNotes() : null, exercises);
    }

    private static Variant variant(WorkoutExerciseDTO.VariantDTO v) {
        if (v == null || (v.getGrip() == null && v.getMachine() == null)) return null;
        return new Variant(v.getGrip(), v.getMachine());
    }
}
