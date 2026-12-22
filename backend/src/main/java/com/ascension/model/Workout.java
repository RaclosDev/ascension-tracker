package com.ascension.model;

import jakarta.persistence.*;
import lombok.*;
import java.util.Set;

import org.springframework.data.domain.Persistable;

@Entity
@Table(name = "workouts", indexes = {
    @Index(name = "idx_workout_user_started", columnList = "user_email, started_at")
})
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class Workout implements Persistable<String> {
    @Id
    private String id;

    @Column(name = "user_email", nullable = false)
    private String userEmail;

    @Column(nullable = false)
    private String name;

    @Column(name = "started_at")
    private Long startedAt;

    @Column(name = "finished_at")
    private Long finishedAt;

    @Column(columnDefinition = "TEXT")
    private String notes;

    /** The prescribed program day this workout carried out; null for the client's own workouts. */
    @Column(name = "program_day_id")
    private java.util.UUID programDayId;

    /** PRESCRIBED or PRESCRIBED_MODIFIED when {@link #programDayId} is set. */
    @Column(name = "program_origin", length = 24)
    private String programOrigin;

    /** The id the phone gave this session when it started: saving it again updates this workout. */
    @Column(name = "client_session_id", length = 64)
    private String clientSessionId;

    /** Grows with every edit; an edit made from an older copy is refused instead of overwriting. */
    @Column(nullable = false)
    @Builder.Default
    private long version = 0;

    @OneToMany(mappedBy = "workout", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @OrderBy("orderIndex ASC")
    @org.hibernate.annotations.BatchSize(size = 50)
    @Builder.Default
    private Set<WorkoutExercise> exercises = new java.util.LinkedHashSet<>();

    @Transient
    @Builder.Default
    private boolean isNew = true;

    @Override
    public boolean isNew() {
        return isNew;
    }

    @PostLoad
    @PostPersist
    void markNotNew() {
        this.isNew = false;
    }
}
