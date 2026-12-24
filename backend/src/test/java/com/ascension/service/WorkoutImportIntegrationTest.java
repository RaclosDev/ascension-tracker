package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.CustomExerciseDTO;
import com.ascension.dto.WorkoutDTO;
import com.ascension.dto.WorkoutExerciseDTO;
import com.ascension.dto.WorkoutImportRequestDTO;
import com.ascension.dto.WorkoutImportSummaryDTO;
import com.ascension.dto.WorkoutSetDTO;
import com.ascension.repository.CustomExerciseRepository;
import com.ascension.repository.WorkoutRepository;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = {"GOOGLE_CLIENT_ID=test-google-client-id", "GEMINI_API_KEY=test-gemini-key"})
class WorkoutImportIntegrationTest {
    private static final long START = 1765560600000L;

    @Autowired private WorkoutService workouts;
    @Autowired private WorkoutRepository saved;
    @Autowired private CustomExerciseRepository exercises;
    @Autowired private UserService users;
    @Autowired private ExerciseMergeService merges;

    private String email;

    @BeforeEach
    void account() {
        email = "import-" + UUID.randomUUID() + "@example.com";
        users.ensureUserExists(email, "Import", null);
    }

    private static WorkoutDTO workout(String name, long start, String exerciseId) {
        return WorkoutDTO.builder().name(name).startedAt(start).finishedAt(start + 3600000)
                .exercises(List.of(WorkoutExerciseDTO.builder().exerciseId(exerciseId).sets(List.of(
                        WorkoutSetDTO.builder().type("normal").weight("80").reps("8").completed(true).build())).build()))
                .build();
    }

    private static WorkoutImportRequestDTO file(WorkoutDTO... workouts) {
        return WorkoutImportRequestDTO.builder()
                .customExercises(List.of(CustomExerciseDTO.builder().id("local").name("Isometric Hold")
                        .muscle("espalda_alta").equipment("polea").measure("SECONDS").build()))
                .workouts(List.of(workouts)).build();
    }

    @Test
    void theSameFileTwiceOnlyAddsWhatIsNew() {
        workouts.importWorkouts(email, file(workout("Empuje", START, "local")));
        var again = workouts.importWorkouts(email, file(workout("Empuje", START, "local"),
                workout("Empuje", START + 86400000, "local"), workout("Tirón", START, "local")));

        assertThat(again.getImportedWorkouts()).isEqualTo(2);
        assertThat(again.getSkippedWorkouts()).isEqualTo(1);
        assertThat(again.getTotalSets()).isEqualTo(2);
        assertThat(saved.countByUserEmail(email)).isEqualTo(3);
    }

    @Test
    void oneRenamedHereIsStillTheSameWorkout() {
        workouts.importWorkouts(email, file(workout("Empuje", START, "local"), workout("Tirón", START, "local")));
        var push = saved.findAllByUserEmailOrderByStartedAtDesc(email).stream()
                .filter(w -> w.getName().equals("Empuje")).findFirst().orElseThrow();
        push.setName("Pecho pesado");
        saved.save(push);

        var again = workouts.importWorkouts(email, file(workout("Empuje", START, "local"), workout("Tirón", START, "local"),
                workout("Empuje", START + 1, "local")));

        assertThat(again.getSkippedWorkouts()).isEqualTo(2);
        assertThat(saved.findAllByUserEmailOrderByStartedAtDesc(email)).extracting(w -> w.getName())
                .containsExactlyInAnyOrder("Pecho pesado", "Tirón", "Empuje");
    }

    /** The file has no zone: read in another one, or with another change of hour, every workout moves. */
    @ParameterizedTest
    @ValueSource(longs = {60, -60, 330, -480, 720, -720, 840})
    void theSameFileReadInAnotherZoneIsNotNew(long minutes) {
        workouts.importWorkouts(email, file(workout("Empuje", START, "local"), workout("Empuje", START + 86400000, "local")));
        long moved = START + minutes * 60000;
        var again = workouts.importWorkouts(email, file(workout("Empuje", moved + 2 * 86400000, "local"),
                workout("Empuje", moved + 86400000, "local"), workout("Empuje", moved, "local")));
        assertThat(again.getSkippedWorkouts()).isEqualTo(2);
        assertThat(saved.countByUserEmail(email)).isEqualTo(3);
    }

    @Test
    void onlyTheSameSetsAtAnotherHourAreTheSameWorkout() {
        workouts.importWorkouts(email, file(workout("Empuje", START, "local")));
        WorkoutDTO heavier = workout("Empuje", START + 3600000, "local");
        heavier.getExercises().getFirst().getSets().getFirst().setWeight("82.5");
        WorkoutDTO longer = workout("Empuje", START + 7200000, "local");
        longer.setFinishedAt(longer.getFinishedAt() + 60000);
        // The one saved is in the file too: these are others of the same day, not the same moved.
        var again = workouts.importWorkouts(email, file(workout("Empuje", START, "local"), heavier, longer, workout("Empuje", START + 10800000, "local")));
        assertThat(again.getImportedWorkouts()).isEqualTo(3);
        assertThat(again.getSkippedWorkouts()).isEqualTo(1);
    }

    /** Edited, with its exercise merged into another, or deleted: only the deleted one comes back. */
    @Test
    void whatChangedHereSinceIsNotBroughtTwice() {
        workouts.importWorkouts(email, file(workout("Uno", START, "local"), workout("Dos", START + 86400000, "local"), workout("Tres", START + 172800000, "local")));
        var all = saved.findAllByUserEmailOrderByStartedAtDesc(email);
        workouts.deleteWorkout(email, all.get(0).getId());
        WorkoutDTO edited = workouts.getWorkoutDetail(email, all.get(1).getId());
        edited.setName("Otro");
        edited.getExercises().getFirst().getSets().getFirst().setWeight("90");
        workouts.updateWorkout(email, edited.getId(), edited);
        merges.merge(email, exercises.findByUserEmail(email).getFirst().getId(), "ex-0001");

        var again = workouts.importWorkouts(email, file(workout("Uno", START, "local"), workout("Dos", START + 86400000, "local"), workout("Tres", START + 172800000, "local")));
        assertThat(again.getImportedWorkouts()).isEqualTo(1);
        assertThat(saved.findAllByUserEmailOrderByStartedAtDesc(email)).extracting(w -> w.getName()).containsExactly("Tres", "Otro", "Uno");
    }

    @Test
    void anotherAccountWithTheSameWorkoutDoesNotCount() {
        workouts.importWorkouts(email, file(workout("Empuje", START, "local")));
        account();
        assertThat(workouts.importWorkouts(email, file(workout("Empuje", START, "local"))).getImportedWorkouts()).isEqualTo(1);
    }

    @Test
    void whatIsSkippedDoesNotBringBackAnExerciseMergedSince() {
        workouts.importWorkouts(email, file(workout("Empuje", START, "local")));
        var own = exercises.findByUserEmail(email);
        assertThat(own).singleElement().satisfies(ex -> assertThat(ex.getId()).startsWith("s-"));
        exercises.deleteAll(own);

        workouts.importWorkouts(email, file(workout("Empuje", START, "local")));
        assertThat(exercises.findByUserEmail(email)).isEmpty();
    }

    @Test
    void twoAtOnceSaveItOnce() throws Exception {
        var go = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(4)) {
            var results = IntStream.range(0, 4).mapToObj(i -> pool.submit(() -> {
                go.await();
                return workouts.importWorkouts(email, file(workout("Empuje", START, "local"), workout("Tirón", START + 1, "local")));
            })).toList();
            go.countDown();
            int added = 0;
            for (var result : results) {
                WorkoutImportSummaryDTO summary = result.get();
                added += summary.getImportedWorkouts();
            }
            assertThat(added).isEqualTo(2);
        }
        assertThat(saved.countByUserEmail(email)).isEqualTo(2);
        assertThat(exercises.findByUserEmail(email)).hasSize(1);
    }
}
