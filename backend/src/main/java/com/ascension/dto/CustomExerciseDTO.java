package com.ascension.dto;

import lombok.*;
import jakarta.validation.constraints.NotBlank;

@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class CustomExerciseDTO {
    private String id;
    
    @NotBlank(message = "El nombre del ejercicio es obligatorio")
    @jakarta.validation.constraints.Size(max = 255, message = "El nombre es demasiado largo")
    private String name;
    
    @NotBlank(message = "El musculo objetivo es obligatorio")
    @jakarta.validation.constraints.Size(max = 100, message = "El musculo es demasiado largo")
    // Unknown once deleted: left out, as what the app does not know is.
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    private String muscle;
    
    @jakarta.validation.constraints.Size(max = 100, message = "El equipamiento es demasiado largo")
    private String equipment;
    private String userEmail;

    /** What a set of it counts, chosen when it is made; from then on its id says it. */
    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.WRITE_ONLY)
    @jakarta.validation.constraints.Pattern(regexp = "REPS|SECONDS|MINUTES", message = "Medida no válida")
    private String measure;
}
