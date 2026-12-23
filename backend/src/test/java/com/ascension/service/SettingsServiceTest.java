package com.ascension.service;

import com.ascension.dto.UserSettingsDTO;
import com.ascension.model.UserSettings;
import com.ascension.model.WeightEntry;
import com.ascension.repository.UserSettingsRepository;
import com.ascension.repository.WeightEntryRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SettingsServiceTest {

    @Mock
    private PhotoStorage photoStorage;

    @Mock
    private UserSettingsRepository settingsRepository;

    @Mock
    private WeightEntryRepository weightEntryRepository;

    @InjectMocks
    private SettingsService settingsService;

    private static final String USER_EMAIL = "test@example.com";

    private UserSettingsDTO firstSettings(String appModules) {
        when(settingsRepository.findSettings(USER_EMAIL)).thenReturn(Optional.empty());
        lenient().when(settingsRepository.save(any(UserSettings.class))).thenAnswer(inv -> inv.getArgument(0));
        return UserSettingsDTO.builder()
                .startWeight(82.0)
                .goalWeight(78.0)
                .weeklyGoal(0.5)
                .startDate(LocalDate.now())
                .kcal(2200)
                .appModules(appModules)
                .build();
    }

    @ParameterizedTest
    @ValueSource(strings = {"FULL", "TRAINING_BODY"})
    void seedsTheFirstWeighInWhenBodyTrackingIsOn(String appModules) {
        settingsService.updateSettings(USER_EMAIL, firstSettings(appModules));

        verify(weightEntryRepository).save(any(WeightEntry.class));
    }

    @Test
    void seedsTheFirstWeighInWhenModulesAreNotChosen() {
        settingsService.updateSettings(USER_EMAIL, firstSettings(null));

        verify(weightEntryRepository).save(any(WeightEntry.class));
    }

    @Test
    void doesNotSeedTheFirstWeighInWhenTheDayAlreadyHasOne() {
        UserSettingsDTO dto = firstSettings("FULL");
        when(weightEntryRepository.findByUserEmailAndDate(eq(USER_EMAIL), any(LocalDate.class)))
                .thenReturn(Optional.of(new WeightEntry()));

        settingsService.updateSettings(USER_EMAIL, dto);

        verify(weightEntryRepository, never()).save(any(WeightEntry.class));
        verify(settingsRepository).save(any(UserSettings.class));
    }

    @Test
    void rejectsACustomPercentageSplitThatDoesNotAddUpTo100() {
        UserSettingsDTO dto = firstSettings("FULL");
        dto.setMacroStrategy("CUSTOM_PCT");
        dto.setCustomProteinPct(40.0);
        dto.setCustomFatPct(40.0);
        dto.setCustomCarbsPct(40.0);

        assertThatThrownBy(() -> settingsService.updateSettings(USER_EMAIL, dto))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("100");
        verify(settingsRepository, never()).save(any(UserSettings.class));
    }

    @Test
    void acceptsACustomPercentageSplitThatAddsUpTo100() {
        UserSettingsDTO dto = firstSettings("FULL");
        dto.setMacroStrategy("CUSTOM_PCT");
        dto.setCustomProteinPct(30.0);
        dto.setCustomFatPct(30.0);
        dto.setCustomCarbsPct(40.0);

        settingsService.updateSettings(USER_EMAIL, dto);

        verify(settingsRepository).save(any(UserSettings.class));
    }

    @ParameterizedTest(name = "de {0} a {1}, hoy {2}, meta nueva {3}: empieza en {4}")
    @CsvSource({
            // The goal goes the other way than the start says: it counts from today.
            "72, 78, 80.4, 74.5, 80.4",
            "90, 80, 79, 84, 79",
            "80, 80, 85, 80.1, 85",
            // Same way: what is already done stays.
            "90, 80, 85, 78, 90",
            "72, 80, 74, 74.5, 72",
            "72, 78, 80.4, 85, 72",
            // Reached, or keeping the weight.
            "90, 80, 79.9, 80.2, 90"
    })
    void aNewGoalTheOtherWayCountsFromTheCurrentWeight(double start, double oldGoal, double current, double goal, double expected) {
        UserSettings saved = savedGoal(start, oldGoal, current);
        // The form sends the start back untouched.
        settingsService.updateSettings(USER_EMAIL, UserSettingsDTO.builder().startWeight(start).goalWeight(goal)
                .startDate(saved.getStartDate()).build());

        assertThat(saved.getStartWeight()).isEqualTo(expected);
        assertThat(saved.getStartDate()).isEqualTo(expected == start ? LocalDate.of(2026, 1, 1) : com.ascension.util.AppClock.today());
    }

    @Test
    void theSameGoalOrATypedStartIsLeftAlone() {
        UserSettings saved = savedGoal(72, 74.5, 80.4);
        settingsService.updateSettings(USER_EMAIL, UserSettingsDTO.builder().startWeight(72.0).goalWeight(74.5).build());
        assertThat(saved.getStartWeight()).isEqualTo(72.0);

        settingsService.updateSettings(USER_EMAIL, UserSettingsDTO.builder().startWeight(82.0).goalWeight(75.0).build());
        assertThat(saved.getStartWeight()).isEqualTo(82.0);
    }

    @Test
    void theStepGoalStaysWhenItIsNotSentAndGoesWithAZero() {
        UserSettings saved = savedGoal(80, 75, 80);
        settingsService.updateSettings(USER_EMAIL, UserSettingsDTO.builder().stepGoal(8000).build());
        assertThat(settingsService.updateSettings(USER_EMAIL, UserSettingsDTO.builder().kcal(2100).build()).getStepGoal())
                .isEqualTo(8000);

        settingsService.updateSettings(USER_EMAIL, UserSettingsDTO.builder().stepGoal(0).build());
        assertThat(saved.getStepGoal()).isNull();
    }

    private UserSettings savedGoal(double start, double goal, double current) {
        UserSettings saved = new UserSettings();
        saved.setStartWeight(start);
        saved.setGoalWeight(goal);
        saved.setStartDate(LocalDate.of(2026, 1, 1));
        WeightEntry last = new WeightEntry();
        last.setWeight(current);
        when(settingsRepository.findSettings(USER_EMAIL)).thenReturn(Optional.of(saved));
        when(settingsRepository.save(any(UserSettings.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(weightEntryRepository.findTopByUserEmailOrderByDateDesc(USER_EMAIL)).thenReturn(Optional.of(last));
        return saved;
    }

    @ParameterizedTest
    @ValueSource(strings = {"TRAINING", "TRAINING_NUTRITION"})
    void skipsTheWeighInWithoutBodyTracking(String appModules) {
        settingsService.updateSettings(USER_EMAIL, firstSettings(appModules));

        verify(weightEntryRepository, never()).save(any(WeightEntry.class));
    }
}
