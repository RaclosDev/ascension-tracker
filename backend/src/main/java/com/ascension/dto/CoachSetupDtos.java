package com.ascension.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class CoachSetupDtos {
    private CoachSetupDtos() { }

    public record Services(boolean training, boolean nutrition, boolean progress) {
        @com.fasterxml.jackson.annotation.JsonIgnore
        @AssertTrue(message = "Elige al menos un servicio")
        public boolean isSelected() {
            return training || nutrition || progress;
        }
    }

    public record Setup(@NotNull @Valid Services services,
                        @Size(max = 400) String goal,
                        @Size(max = 200) String experience,
                        @Min(1) @Max(7) Integer trainingDays,
                        @Size(max = 400) String equipment,
                        boolean reviewed,
                        @jakarta.validation.constraints.Pattern(regexp="GENERAL|PERFORMANCE|MAINTAIN|WEIGHT_CHANGE") String goalFocus,
                        @jakarta.validation.constraints.Pattern(regexp="RIR|RPE|NONE") String effortMethod,
                        /** Daily steps the coach asks for; the athlete sees it beside their own steps. */
                        @Min(1000) @Max(50000) Integer stepGoal,
                        /** Weight the coach and athlete agreed on; the coach's progress reads against it. */
                        @jakarta.validation.constraints.DecimalMin("20.0") @jakarta.validation.constraints.DecimalMax("400.0") Double goalWeight,
                        /** From Friday on, an unprepared next week is this one repeated and published. */
                        Boolean repeatWeeks,
                        /** Daily kcal agreed at sign-up; the first meal plan starts from it. */
                        @Min(800) @Max(6000) Integer kcalGoal,
                        /** Weight the agreed goal counts from, when it is not the athlete's own start. Set by the server. */
                        Double goalStart) {
        public Setup withGoalStart(Double start) {
            return new Setup(services, goal, experience, trainingDays, equipment, reviewed, goalFocus, effortMethod,
                    stepGoal, goalWeight, repeatWeeks, kcalGoal, start);
        }
    }

    /** An exercise the coach does not want to prescribe to this athlete, with the reason if any. */
    public record Avoided(@jakarta.validation.constraints.NotBlank @Size(max = 80) String exerciseId,
                          @Size(max = 120) String name,
                          @Size(max = 200) String reason) { }

    /** What the coach keeps about one athlete for themselves. The athlete never receives it. */
    public record CoachNotes(@Size(max = 600) String pinnedNote,
                             @Size(max = 40) java.util.List<@NotNull @Valid Avoided> avoidedExercises) {
        public CoachNotes {
            avoidedExercises = avoidedExercises == null ? java.util.List.of() : java.util.List.copyOf(avoidedExercises);
        }
    }
}
