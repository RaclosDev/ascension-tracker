package com.ascension.repository;

import com.ascension.model.Workout;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface WorkoutRepository extends JpaRepository<Workout, String> {
    
    Page<Workout> findByUserEmailOrderByStartedAtDesc(String userEmail, Pageable pageable);

    /** By the name of the session ({@code name} is already a LIKE pattern, without accents), by the athlete's own note, by what was done in it or by when: started in [since, until). */
    @Query("""
            SELECT w FROM Workout w WHERE w.userEmail = :email
              AND (CAST(FUNCTION('translate', LOWER(w.name), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc') AS string) LIKE :name ESCAPE '!'
                   OR CAST(FUNCTION('translate', LOWER(COALESCE(w.notes, '')), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc') AS string) LIKE :name ESCAPE '!'
                   OR EXISTS (SELECT 1 FROM WorkoutExercise e WHERE e.workout = w AND e.exerciseId IN :exerciseIds)
                   OR (w.startedAt >= :since AND w.startedAt < :until))
            ORDER BY w.startedAt DESC
            """)
    Page<Workout> searchHistory(@Param("email") String email, @Param("name") String name,
                                @Param("exerciseIds") List<String> exerciseIds,
                                @Param("since") long since, @Param("until") long until, Pageable pageable);

    @Query("SELECT DISTINCT e.exerciseId FROM WorkoutExercise e WHERE e.workout.userEmail = :email")
    List<String> findDoneExerciseIds(@Param("email") String email);

    @Query("""
            SELECT w FROM Workout w WHERE w.userEmail = :email
              AND (:origin = 'ALL' OR (:origin = 'FREE' AND w.programDayId IS NULL)
                   OR (:origin = 'PRESCRIBED' AND w.programDayId IS NOT NULL))
              AND LOWER(w.name) LIKE LOWER(CONCAT('%', :search, '%'))
            ORDER BY w.startedAt DESC
            """)
    Page<Workout> searchCoachHistory(String email, String origin, String search, Pageable pageable);
    
    @EntityGraph(attributePaths = {"exercises", "exercises.sets"})
    List<Workout> findByUserEmailAndStartedAtGreaterThanEqualAndStartedAtLessThanOrderByStartedAtDesc(
            String userEmail, Long since, Long until);
    
    @EntityGraph(attributePaths = {"exercises", "exercises.sets"})
    Optional<Workout> findByIdAndUserEmail(String id, String userEmail);
    Optional<Workout> findByUserEmailAndClientSessionId(String userEmail, String clientSessionId);

    /** Locks the workout for the rest of the transaction and tells its version. */
    @Query(value = "SELECT version FROM workouts WHERE id = :id AND user_email = :userEmail FOR UPDATE", nativeQuery = true)
    Optional<Long> lockVersion(@Param("id") String id, @Param("userEmail") String userEmail);

    long countByUserEmail(String userEmail);

    @EntityGraph(attributePaths = {"exercises", "exercises.sets"})
    List<Workout> findAllByUserEmailOrderByStartedAtDesc(String userEmail);

    /** What tells one workout from another without reading its sets. */
    record Mark(String id, String clientSessionId, String name, Long startedAt, Long finishedAt) { }

    @Query("SELECT new com.ascension.repository.WorkoutRepository$Mark(w.id, w.clientSessionId, w.name, w.startedAt, w.finishedAt) FROM Workout w WHERE w.userEmail = :userEmail")
    List<Mark> findMarks(@Param("userEmail") String userEmail);

    @EntityGraph(attributePaths = {"exercises", "exercises.sets"})
    List<Workout> findByUserEmailAndIdIn(String userEmail, java.util.Collection<String> ids);

    /**
     * Totals for one user, starting from that user's workouts: their exercise ids and then their sets are
     * read through the indexes in one array lookup each, so the cost follows this user's history, not
     * everyone's (the old form scanned every user's exercises and sets).
     */
    @Query(value = """
        WITH mine AS MATERIALIZED (
            SELECT id, started_at, finished_at FROM workouts WHERE user_email = :userEmail
        ), exercises AS MATERIALIZED (
            SELECT id FROM workout_exercises WHERE workout_id = ANY (ARRAY(SELECT id FROM mine))
        )
        SELECT
            (SELECT COUNT(*) FROM mine) AS totalWorkouts,
            (SELECT COALESCE(SUM(
                CASE
                    WHEN started_at IS NOT NULL AND finished_at IS NOT NULL AND finished_at > started_at THEN
                        CASE
                            WHEN started_at > 100000000000 THEN (finished_at - started_at) / 1000
                            ELSE (finished_at - started_at)
                        END
                    ELSE 0
                END
            ), 0) FROM mine) AS totalDurationSeconds,
            COUNT(*) AS totalSets,
            COALESCE(SUM(CASE WHEN s.weight > 0 AND s.reps > 0 THEN s.weight * s.reps ELSE 0 END), 0) AS totalVolume
        FROM workout_sets s
        WHERE s.workout_exercise_id = ANY (ARRAY(SELECT id FROM exercises)) AND s.completed = true
        """, nativeQuery = true)
    WorkoutStatsProjection getWorkoutStats(@Param("userEmail") String userEmail);
}
