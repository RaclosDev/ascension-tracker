package com.ascension.repository;

import com.ascension.model.WorkoutExercise;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface WorkoutExerciseRepository extends JpaRepository<WorkoutExercise, String> {

    /**
     * The newest appearances of one exercise in a user's workouts, up to the page size. Sets are not fetched
     * here (a collection fetch cannot be limited in SQL); they load in one batch when read.
     */
    @Query("SELECT we FROM WorkoutExercise we JOIN FETCH we.workout w WHERE w.userEmail = :userEmail AND we.exerciseId = :exerciseId ORDER BY w.startedAt DESC, we.id")
    List<WorkoutExercise> findLatestByUserEmailAndExerciseId(String userEmail, String exerciseId, Pageable page);
}
