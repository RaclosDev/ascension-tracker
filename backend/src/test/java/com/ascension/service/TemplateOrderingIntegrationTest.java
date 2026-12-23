package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.TemplateExerciseDTO;
import com.ascension.dto.WorkoutTemplateDTO;
import com.ascension.support.DisabledIfDockerUnavailable;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import com.ascension.exception.EntityNotFoundException;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class TemplateOrderingIntegrationTest {
    @Autowired WorkoutTemplateService templates;
    @Autowired UserService users;
    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbc;

    @Test
    @Transactional
    void preservesExerciseOrderAfterDatabaseRewritesPhysicalRows() {
        String email = "template-order@example.com";
        users.ensureUserExists(email, "Order", null);
        var saved = templates.saveTemplate(email, WorkoutTemplateDTO.builder().name("Ordered")
                .exercises(List.of(new TemplateExerciseDTO("first", null, 5),
                        new TemplateExerciseDTO("second", null), new TemplateExerciseDTO("third", null))).build());
        entityManager.flush();
        jdbc.execute("CREATE INDEX template_order_test_idx ON workout_template_exercises (template_id, exercise_id DESC)");
        jdbc.execute("CLUSTER workout_template_exercises USING template_order_test_idx");
        jdbc.execute("SET LOCAL enable_indexscan = off");
        jdbc.execute("SET LOCAL enable_bitmapscan = off");
        entityManager.clear();
        assertThat(templates.getTemplates(email).get(0).getExercises())
                .extracting(TemplateExerciseDTO::getExerciseId).containsExactly("first", "second", "third");
        assertThat(templates.getTemplates(email).get(0).getExercises())
                .extracting(TemplateExerciseDTO::getSets).containsExactly(5, null, null);
    }

    @Test
    @Transactional
    void keepsWhichExercisesAreDoneInTurns() {
        String email = "template-turns@example.com";
        users.ensureUserExists(email, "Turns", null);
        var saved = templates.saveTemplate(email, WorkoutTemplateDTO.builder().name("Torso")
                .exercises(List.of(new TemplateExerciseDTO("first", null, 3, 1),
                        new TemplateExerciseDTO("second", null, 3, 1), new TemplateExerciseDTO("third", null))).build());
        entityManager.flush();
        entityManager.clear();
        assertThat(templates.getTemplates(email).get(0).getExercises())
                .extracting(TemplateExerciseDTO::getSupersetGroup).containsExactly(1, 1, null);
        templates.updateTemplate(email, saved.getId(), WorkoutTemplateDTO.builder().name("Torso")
                .exercises(List.of(new TemplateExerciseDTO("first", null, 3))).build());
        entityManager.flush();
        entityManager.clear();
        assertThat(templates.getTemplates(email).get(0).getExercises())
                .extracting(TemplateExerciseDTO::getSupersetGroup).containsOnlyNulls();
    }

    @Test
    @Transactional
    void listsTemplatesByName() {
        String email = "template-names@example.com";
        users.ensureUserExists(email, "Names", null);
        for (String name : List.of("Pierna", "\u00c9lite", "empuje", "Torso"))
            templates.saveTemplate(email, WorkoutTemplateDTO.builder().name(name)
                    .exercises(List.of(new TemplateExerciseDTO("first", null))).build());
        entityManager.flush();
        entityManager.clear();
        assertThat(templates.getTemplates(email)).extracting(WorkoutTemplateDTO::getName)
                .containsExactly("\u00c9lite", "empuje", "Pierna", "Torso");
    }

    @Test
    @Transactional
    void updatesTheOwnersTemplateAndNobodyElses() {
        String owner = "template-owner@example.com";
        String other = "template-other@example.com";
        users.ensureUserExists(owner, "Owner", null);
        users.ensureUserExists(other, "Other", null);
        var saved = templates.saveTemplate(owner, WorkoutTemplateDTO.builder().name("Torso")
                .exercises(List.of(new TemplateExerciseDTO("first", null),
                        new TemplateExerciseDTO("second", null))).build());
        entityManager.flush();
        entityManager.clear();
        var change = WorkoutTemplateDTO.builder().name("Torso A")
                .exercises(List.of(new TemplateExerciseDTO("second", null),
                        new TemplateExerciseDTO("third", null))).build();

        assertThatThrownBy(() -> templates.updateTemplate(other, saved.getId(), change))
                .isInstanceOf(EntityNotFoundException.class);
        templates.updateTemplate(owner, saved.getId(), change);
        entityManager.flush();
        entityManager.clear();

        var stored = templates.getTemplates(owner);
        assertThat(stored).hasSize(1);
        assertThat(stored.get(0).getName()).isEqualTo("Torso A");
        assertThat(stored.get(0).getExercises())
                .extracting(TemplateExerciseDTO::getExerciseId).containsExactly("second", "third");
    }
}
