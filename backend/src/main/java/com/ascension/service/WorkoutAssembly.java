package com.ascension.service;

import com.ascension.dto.WorkoutExerciseDTO;
import com.ascension.dto.WorkoutSetDTO;
import com.ascension.model.Workout;
import com.ascension.model.WorkoutExercise;
import com.ascension.model.WorkoutSet;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The one place that copies exercises and sets from a request into a workout. Saving, importing and
 * restoring a backup all use it, so a new field cannot be kept by one and dropped by another.
 */
final class WorkoutAssembly {

    private WorkoutAssembly() {
    }

    /** {@code exerciseIds} translates the ids of custom exercises that were created again. */
    static void addExercises(Workout workout, List<WorkoutExerciseDTO> exercises, Map<String, String> exerciseIds) {
        if (exercises == null) return;
        int order = 0;
        for (WorkoutExerciseDTO dto : exercises) {
            String exerciseId = dto.getExerciseId();
            WorkoutExercise exercise = WorkoutExercise.builder()
                    .id(UUID.randomUUID().toString())
                    .workout(workout)
                    .exerciseId(exerciseId == null ? null : exerciseIds.getOrDefault(exerciseId, exerciseId))
                    .notes(dto.getNotes())
                    .videoUrl(dto.getVideoUrl())
                    .videoSet(dto.getVideoSet())
                    .videoSeconds(dto.getVideoSeconds())
                    .variantGrip(dto.getVariant() != null ? dto.getVariant().getGrip() : null)
                    .variantMachine(dto.getVariant() != null ? dto.getVariant().getMachine() : null)
                    .supersetId(dto.getSupersetId())
                    .orderIndex(order++)
                    .sets(new LinkedHashSet<>())
                    .build();
            if (dto.getSets() != null) {
                int setOrder = 0;
                for (WorkoutSetDTO set : dto.getSets()) {
                    exercise.getSets().add(set(exercise, set, setOrder++));
                }
            }
            workout.getExercises().add(exercise);
        }
    }

    private static WorkoutSet set(WorkoutExercise exercise, WorkoutSetDTO dto, int order) {
        boolean completed = Boolean.TRUE.equals(dto.getCompleted());
        return WorkoutSet.builder()
                .id(UUID.randomUUID().toString())
                .workoutExercise(exercise)
                .orderIndex(order)
                .type(dto.getType() != null ? dto.getType() : "normal")
                .weight(WorkoutMapper.INSTANCE.stringToBigDecimal(dto.getWeight()))
                .reps(WorkoutMapper.INSTANCE.stringToBigDecimal(dto.getReps()))
                .distance(dto.getDistance())
                .duration(dto.getDuration())
                .rpe(dto.getRpe())
                .rir(dto.getRir())
                .skipReason(completed ? null : dto.getSkipReason())
                .completed(completed)
                .build();
    }
}
