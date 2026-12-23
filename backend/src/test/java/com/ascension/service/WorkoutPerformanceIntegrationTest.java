package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.WorkoutDTO;
import com.ascension.dto.WorkoutExerciseDTO;
import com.ascension.dto.WorkoutSetDTO;
import com.ascension.dto.WorkoutStatsDTO;
import com.ascension.repository.WorkoutRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Transactional;

import com.ascension.support.DisabledIfDockerUnavailable;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = {
    "GOOGLE_CLIENT_ID=test-google-client-id",
    "GEMINI_API_KEY=test-gemini-key",
    "spring.jpa.properties.hibernate.generate_statistics=true",
    // Its poll, once a second, would count among the statements measured here.
    "app.push.timer-poll-delay-ms=3600000"
})
class WorkoutPerformanceIntegrationTest {

    @Autowired
    private jakarta.persistence.EntityManager entityManager;

    @Autowired
    private WorkoutService workoutService;

    @Autowired
    private WorkoutRepository workoutRepository;

    @Autowired
    private UserService userService;

    @Test
    @Transactional
    @DisplayName("WorkoutRepository paginates in database without in-memory collection pagination")
    void paginationRunsInDatabaseWithoutInMemoryFetch() {
        String email = "perf-athlete@example.com";
        userService.ensureUserExists(email, "Perf Athlete", null);

        for (int i = 0; i < 25; i++) {
            WorkoutDTO workout = WorkoutDTO.builder()
                    .name("Workout " + i)
                    .startedAt(1700000000000L + (i * 3600000L))
                    .finishedAt(1700000000000L + (i * 3600000L) + 1800000L)
                    .exercises(List.of(
                            WorkoutExerciseDTO.builder()
                                    .exerciseId("bench-press")
                                    .sets(List.of(
                                            WorkoutSetDTO.builder().type("normal").weight("80.5").reps("10").completed(true).build(),
                                            WorkoutSetDTO.builder().type("normal").weight("85").reps("8").completed(true).build()
                                    ))
                                    .build()
                    ))
                    .build();
            workoutService.saveWorkout(email, workout);
        }

        entityManager.flush();
        entityManager.clear();
        var statistics = entityManager.getEntityManagerFactory()
                .unwrap(org.hibernate.SessionFactory.class).getStatistics();
        statistics.clear();
        // Paginate page 0, size 2
        Page<WorkoutDTO> page1 = workoutService.getWorkoutHistory(email, 0, 2);
        assertThat(page1.getTotalElements()).isEqualTo(25);
        assertThat(page1.getContent()).hasSize(2);
        assertThat(page1.getContent().get(0).getExercises()).hasSize(1);
        assertThat(page1.getContent().get(0).getExercises().get(0).getSets()).hasSize(2);

        long statements = statistics.getPrepareStatementCount();
        System.out.println("WORKOUT_HISTORY_QUERY_COUNT=" + statements);
        assertThat(statements).isLessThanOrEqualTo(4);

        entityManager.clear();
        statistics.clear();
        assertThat(workoutService.getWorkoutHistory(email, 0, 20).getContent()).hasSize(20);
        long largePageStatements = statistics.getPrepareStatementCount();
        System.out.println("WORKOUT_HISTORY_20_QUERY_COUNT=" + largePageStatements);
        assertThat(largePageStatements).isLessThanOrEqualTo(4);

        String other = "other-" + email;
        userService.ensureUserExists(other, "Other Athlete", null);
        workoutService.saveWorkout(other, WorkoutDTO.builder().name("Sesión de otra cuenta").startedAt(1L).finishedAt(2L)
                .exercises(List.of(WorkoutExerciseDTO.builder().exerciseId("bench-press").sets(List.of()).build())).build());
        workoutService.saveWorkout(email, WorkoutDTO.builder().name("Sesión 100% técnica").startedAt(1L).finishedAt(2L)
                .exercises(List.of()).build());
        entityManager.flush();
        assertThat(workoutService.searchWorkoutHistory(email, "SESION", null, null, null, 0).getContent())
                .extracting(WorkoutDTO::getName).containsExactly("Sesión 100% técnica");
        assertThat(workoutService.searchWorkoutHistory(email, "100%", null, null, null, 0).getTotalElements()).isEqualTo(1);
        assertThat(workoutService.searchWorkoutHistory(email, "a%b_", null, null, null, 0).getTotalElements()).isZero();
        assertThat(workoutService.searchWorkoutHistory(email, "press banca", List.of("bench-press"), null, null, 0).getTotalElements())
                .isEqualTo(25);
        assertThat(workoutService.searchWorkoutHistory(email, "press banca", List.of("squat"), null, null, 0).getTotalElements()).isZero();
        for (String owner : List.of(email, other))
            workoutService.saveWorkout(owner, WorkoutDTO.builder().name("Pierna").notes("Molestia en la rodilla, 50% menos").startedAt(3L).finishedAt(4L)
                    .exercises(List.of()).build());
        entityManager.flush();
        assertThat(workoutService.searchWorkoutHistory(email, "RODÍLLA", null, null, null, 0).getContent())
                .extracting(WorkoutDTO::getName).containsExactly("Pierna");
        assertThat(workoutService.searchWorkoutHistory(email, "rodilla%menos", null, null, null, 0).getTotalElements()).isZero();
        assertThat(workoutService.searchWorkoutHistory(email, "  ", null, null, null, 0).getTotalElements()).isZero();
        // By date: from the first moment asked for to the last, without it, and only in one's own account.
        assertThat(workoutService.searchWorkoutHistory(email, "21 dic", null, 1L, 4L, 0).getContent())
                .extracting(WorkoutDTO::getName).containsExactly("Pierna", "Sesión 100% técnica");
        assertThat(workoutService.searchWorkoutHistory(email, "21 dic", null, 1L, 3L, 0).getContent())
                .extracting(WorkoutDTO::getName).containsExactly("Sesión 100% técnica");
        assertThat(workoutService.searchWorkoutHistory(email, "rodilla", null, 1L, 3L, 0).getTotalElements()).isEqualTo(2);
        assertThat(workoutService.searchWorkoutHistory(email, "21 dic", null, null, null, 0).getTotalElements()).isZero();
        for (Long[] wrong : new Long[][]{{3L, 1L}, {3L, 3L}, {3L, null}, {null, 3L}})
            org.assertj.core.api.Assertions.assertThatThrownBy(
                            () -> workoutService.searchWorkoutHistory(email, "21 dic", null, wrong[0], wrong[1], 0))
                    .isInstanceOf(com.ascension.exception.InvalidInputException.class);
        assertThat(workoutService.getDoneExerciseIds(email)).containsExactly("bench-press");
        assertThat(workoutService.getDoneExerciseIds("someone-else@example.com")).isEmpty();

        // Verify DTO formatting preserves string representation
        WorkoutSetDTO setDto = page1.getContent().get(0).getExercises().get(0).getSets().get(0);
        assertThat(setDto.getWeight()).isEqualTo("80.5");
        assertThat(setDto.getReps()).isEqualTo("10");
    }

    @Test
    @Transactional
    @DisplayName("getWorkoutStats aggregates in one SQL statement across workouts and numeric sets")
    void statsAggregatesInSqlDirectly() {
        String email = "stats-athlete@example.com";
        userService.ensureUserExists(email, "Stats Athlete", null);

        WorkoutDTO workout1 = WorkoutDTO.builder()
                .name("Push Day")
                .startedAt(1700000000000L)
                .finishedAt(1700003600000L) // 3600s
                .exercises(List.of(
                        WorkoutExerciseDTO.builder()
                                .exerciseId("bench-press")
                                .sets(List.of(
                                        WorkoutSetDTO.builder().type("normal").weight("100").reps("10").completed(true).build(), // 1000
                                        WorkoutSetDTO.builder().type("normal").weight("80.5").reps("8").completed(true).build()  // 644
                                ))
                                .build()
                ))
                .build();

        WorkoutDTO workout2 = WorkoutDTO.builder()
                .name("Leg Day")
                .startedAt(1700100000000L)
                .finishedAt(1700101800000L) // 1800s
                .exercises(List.of(
                        WorkoutExerciseDTO.builder()
                                .exerciseId("squat")
                                .sets(List.of(
                                        WorkoutSetDTO.builder().type("normal").weight("120").reps("5").completed(true).build(), // 600
                                        WorkoutSetDTO.builder().type("normal").weight("999").reps("99").completed(false).build(),
                                        WorkoutSetDTO.builder().type("normal").weight("999").reps("99").build()
                                ))
                                .build()
                ))
                .build();

        workoutService.saveWorkout(email, workout1);
        workoutService.saveWorkout(email, workout2);

        entityManager.flush();
        var statistics = entityManager.getEntityManagerFactory()
                .unwrap(org.hibernate.SessionFactory.class).getStatistics();
        statistics.clear();
        WorkoutStatsDTO stats = workoutService.getStats(email);
        // One pass that starts from this user's workouts.
        assertThat(statistics.getPrepareStatementCount()).isEqualTo(1);

        assertThat(stats.getTotalWorkouts()).isEqualTo(2);
        assertThat(stats.getTotalDurationSeconds()).isEqualTo(5400); // 3600 + 1800
        assertThat(stats.getTotalSets()).isEqualTo(3);
        assertThat(stats.getTotalVolume()).isEqualTo(2244.0); // 1000 + 644 + 600
    }
}
