package com.ascension.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class PowerliftingDtos {
    private static final String KILOS = "Pon un peso de 0,01 a 1.500 kg.";
    private PowerliftingDtos() { }

    public enum Lift { SQUAT, BENCH, DEADLIFT }
    public enum Equipment { CLASSIC, EQUIPPED, OTHER }
    public enum Context { TRAINING, COMPETITION }
    public enum MappingKind { COMPETITION, VARIATION, EXCLUDE }
    public record ExerciseMapping(@NotBlank @Size(max=120) String exerciseId, @Size(max=100) String grip,
            @Size(max=100) String machine, @NotNull Lift lift, @NotNull MappingKind kind) { }

    public record Maxes(
            @DecimalMin(value = "0.01", message = KILOS) @DecimalMax(value = "1500", message = KILOS) BigDecimal squat,
            @DecimalMin(value = "0.01", message = KILOS) @DecimalMax(value = "1500", message = KILOS) BigDecimal bench,
            @DecimalMin(value = "0.01", message = KILOS) @DecimalMax(value = "1500", message = KILOS) BigDecimal deadlift) { }

    public record Mark(
            @NotNull UUID id,
            @NotNull Lift lift,
            @NotNull @DecimalMin(value = "0.01", message = KILOS) @DecimalMax(value = "1500", message = KILOS) BigDecimal kg,
            @NotNull @PastOrPresent LocalDate date,
            @NotNull Context context,
            @NotNull @Size(max = 200) String reference) { }

    public record Profile(
            boolean enabled,
            @NotNull Equipment equipment,
            @NotNull @Size(max = 100) String federation,
            @NotNull @Valid Maxes trainingMax,
            @NotNull @Size(max = 200) List<@NotNull @Valid Mark> marks,
            @NotNull @Size(max = 2000) String notes,
            @Size(max=200) List<@NotNull @Valid ExerciseMapping> exerciseMappings) { }

    public record Saved(UUID linkId, Profile profile, int version, Instant updatedAt) { }

    /** A best mark as the athlete sees it: the lift, the weight, when and where; not the coach's reference. */
    public record OwnMark(Lift lift, BigDecimal kg, LocalDate date, Context context) { }

    public record SaveRequest(@NotNull @Valid Profile profile, @NotNull @Min(0) Integer expectedVersion) { }
}
