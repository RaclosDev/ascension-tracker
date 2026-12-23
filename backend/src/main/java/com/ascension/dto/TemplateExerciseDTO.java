package com.ascension.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TemplateExerciseDTO {
    @jakarta.validation.constraints.NotBlank(message = "exerciseId no puede estar vacio")
    @jakarta.validation.constraints.Size(max = 255, message = "exerciseId es demasiado largo")
    private String exerciseId;

    @jakarta.validation.Valid
    private WorkoutExerciseDTO.VariantDTO variant;

    /** How many sets it has; null in templates saved before it was kept. */
    @jakarta.validation.constraints.Min(value = 1, message = "Cada ejercicio lleva al menos una serie")
    @jakarta.validation.constraints.Max(value = 50, message = "Un ejercicio admite como mucho 50 series")
    private Integer sets;

    public TemplateExerciseDTO(String exerciseId, WorkoutExerciseDTO.VariantDTO variant) {
        this(exerciseId, variant, null);
    }
}
