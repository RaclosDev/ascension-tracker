package com.ascension.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.Setter;
import lombok.NoArgsConstructor;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class TemplateExercise {
    @Column(name = "exercise_id", nullable = false)
    private String exerciseId;

    @Column(name = "variant_grip")
    private String variantGrip;

    @Column(name = "variant_machine")
    private String variantMachine;

    @Column(name = "order_index")
    private Integer orderIndex;

    @Column(name = "set_count")
    private Integer setCount;

    @Column(name = "superset_group")
    private Integer supersetGroup;

    public TemplateExercise(String exerciseId, String variantGrip, String variantMachine) {
        this(exerciseId, variantGrip, variantMachine, null, null, null);
    }
}
