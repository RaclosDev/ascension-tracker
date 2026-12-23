package com.ascension.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.ascension.dto.WorkoutPreferencesDTO;
import com.ascension.model.UserSettings;
import com.ascension.repository.UserSettingsRepository;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class WorkoutPreferencesServiceTest {

    private static final String ANA = "ana@example.com";
    private final UserSettingsRepository repository = mock(UserSettingsRepository.class);
    private final WorkoutPreferencesService service =
            new WorkoutPreferencesService(repository, JsonMapper.builder().build());

    @BeforeEach
    void savedSettings() {
        when(repository.findByUserEmail(ANA)).thenReturn(Optional.of(new UserSettings()));
    }

    @Test
    void anAppThatDoesNotKnowThePinnedNotesDoesNotDeleteThem() {
        service.updatePreferences(ANA, notes(Map.of("press", "Asiento en 4")));

        WorkoutPreferencesDTO old = WorkoutPreferencesDTO.builder().restPreset(120).build();
        WorkoutPreferencesDTO answer = service.updatePreferences(ANA, old);

        assertThat(answer.getExerciseNotes()).containsEntry("press", "Asiento en 4");
        assertThat(service.getPreferences(ANA).getExerciseNotes()).containsEntry("press", "Asiento en 4");
        assertThat(service.getPreferences(ANA).getRestPreset()).isEqualTo(120);
    }

    @Test
    void theLastNoteCanBeTakenOff() {
        service.updatePreferences(ANA, notes(Map.of("press", "Asiento en 4")));
        service.updatePreferences(ANA, notes(Map.of()));

        assertThat(service.getPreferences(ANA).getExerciseNotes()).isEmpty();
    }

    private static WorkoutPreferencesDTO notes(Map<String, String> notes) {
        return WorkoutPreferencesDTO.builder().exerciseNotes(notes).build();
    }
}
