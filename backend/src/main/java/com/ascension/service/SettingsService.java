package com.ascension.service;

import com.ascension.dto.UserSettingsDTO;
import com.ascension.model.UserSettings;
import com.ascension.model.WeightEntry;
import com.ascension.repository.UserSettingsRepository;
import com.ascension.repository.WeightEntryRepository;
import com.ascension.util.AppClock;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class SettingsService {

    /** This close to the current weight, a goal is to keep it. */
    private static final double KEEP_MARGIN_KG = 0.5;

    private final UserSettingsRepository settingsRepository;
    private final WeightEntryRepository weightEntryRepository;
    private final PhotoStorage photoStorage;

    public UserSettingsDTO getSettings(String userEmail) {
        return settingsRepository.findSettings(userEmail)
                .map(this::toDTO)
                .orElse(null);
    }

    @Transactional
    public UserSettingsDTO updateSettings(String userEmail, UserSettingsDTO dto) {
        Optional<UserSettings> existing = settingsRepository.findSettings(userEmail);
        boolean isNew = existing.isEmpty();
        UserSettings settings = existing.orElseGet(() -> {
            UserSettings s = new UserSettings();
            s.setUserEmail(userEmail);
            s.setStartWeight(80.0);
            // Same as the start, so nobody sees a goal they never set.
            s.setGoalWeight(dto.getStartWeight() != null ? dto.getStartWeight() : 80.0);
            s.setWeeklyGoal(0.5);
            s.setStartDate(AppClock.today());
            s.setKcal(2000);
            s.setMacroStrategy("BALANCED");
            s.setCustomProteinPct(30.0);
            s.setCustomFatPct(35.0);
            s.setCustomCarbsPct(35.0);
            return s;
        });

        if (!isNew) startNewGoalFromNow(userEmail, settings, dto);
        if (dto.getStartWeight() != null) settings.setStartWeight(dto.getStartWeight());
        if (dto.getGoalWeight() != null) settings.setGoalWeight(dto.getGoalWeight());
        if (dto.getWeeklyGoal() != null) settings.setWeeklyGoal(dto.getWeeklyGoal());
        if (dto.getStartDate() != null) settings.setStartDate(dto.getStartDate());
        if (dto.getKcal() != null) settings.setKcal(dto.getKcal());
        if (dto.getMacroStrategy() != null) settings.setMacroStrategy(dto.getMacroStrategy());
        if (dto.getCustomProteinPct() != null) settings.setCustomProteinPct(dto.getCustomProteinPct());
        if (dto.getCustomFatPct() != null) settings.setCustomFatPct(dto.getCustomFatPct());
        if (dto.getCustomCarbsPct() != null) settings.setCustomCarbsPct(dto.getCustomCarbsPct());
        if (dto.getCustomProteinGrams() != null) settings.setCustomProteinGrams(dto.getCustomProteinGrams());
        if (dto.getCustomFatGrams() != null) settings.setCustomFatGrams(dto.getCustomFatGrams());
        if (dto.getCustomCarbsGrams() != null) settings.setCustomCarbsGrams(dto.getCustomCarbsGrams());
        if (dto.getAge() != null) settings.setAge(dto.getAge());
        if (dto.getHeightCm() != null) settings.setHeightCm(dto.getHeightCm());
        if (dto.getSex() != null) settings.setSex(dto.getSex());
        if (dto.getActivityFactor() != null) settings.setActivityFactor(dto.getActivityFactor());
        if (dto.getStepGoal() != null) settings.setStepGoal(dto.getStepGoal() == 0 ? null : dto.getStepGoal());
        if (dto.getAppModules() != null) settings.setAppModules(dto.getAppModules().isEmpty() ? null : dto.getAppModules());
        if (dto.getWorkoutData() != null) settings.setWorkoutData(dto.getWorkoutData());

        if ("CUSTOM_PCT".equals(settings.getMacroStrategy())) {
            double total = orZero(settings.getCustomProteinPct()) + orZero(settings.getCustomFatPct())
                    + orZero(settings.getCustomCarbsPct());
            if (Math.abs(total - 100.0) > 0.5) {
                throw new IllegalArgumentException("El reparto de macros debe sumar 100 %");
            }
        }

        if ("CUSTOM_GRAMS".equals(settings.getMacroStrategy())) {
            double p = settings.getCustomProteinGrams() != null ? settings.getCustomProteinGrams() : 150.0;
            double f = settings.getCustomFatGrams() != null ? settings.getCustomFatGrams() : 60.0;
            double c = settings.getCustomCarbsGrams() != null ? settings.getCustomCarbsGrams() : 150.0;
            settings.setKcal((int) Math.round(p * 4 + f * 9 + c * 4));
        }

        // Solo sembramos el primer pesaje si el usuario lleva peso y medidas (null = todo activo).
        // Si ese día ya hay un pesaje (UNIQUE usuario+fecha), se respeta en vez de chocar con él.
        LocalDate today = AppClock.today();
        if (isNew && dto.getStartWeight() != null && tracksBody(settings.getAppModules())
                && weightEntryRepository.findByUserEmailAndDate(userEmail, today).isEmpty()) {
            WeightEntry entry = new WeightEntry();
            entry.setUserEmail(userEmail);
            entry.setDate(today);
            entry.setWeight(dto.getStartWeight());
            weightEntryRepository.save(entry);
        }

        return toDTO(settingsRepository.save(settings));
    }

    /**
     * A new goal that goes the other way counts from the weight there is now. The form sends the start back
     * as it was, so only one that is different has been typed.
     */
    private void startNewGoalFromNow(String userEmail, UserSettings saved, UserSettingsDTO dto) {
        if (!changes(dto.getGoalWeight(), saved.getGoalWeight()) || changes(dto.getStartWeight(), saved.getStartWeight())) return;
        Double current = weightEntryRepository.findTopByUserEmailOrderByDateDesc(userEmail)
                .map(WeightEntry::getWeight).orElse(null);
        if (!goalTurns(saved.getStartWeight(), current, dto.getGoalWeight())) return;
        dto.setStartWeight(current);
        if (!changes(dto.getStartDate(), saved.getStartDate())) dto.setStartDate(AppClock.today());
    }

    /** Whether, seen from the current weight, the goal is on the other side than from the start. */
    static boolean goalTurns(Double start, Double current, Double goal) {
        if (start == null || current == null || goal == null || Math.abs(goal - current) < KEEP_MARGIN_KG) return false;
        return Math.signum(goal - current) != Math.signum(goal - start);
    }

    private static boolean changes(Object sent, Object saved) {
        return sent != null && !sent.equals(saved);
    }

    private static double orZero(Double value) {
        return value != null ? value : 0.0;
    }

    private static boolean tracksBody(String appModules) {
        return appModules == null || "FULL".equals(appModules) || "TRAINING_BODY".equals(appModules);
    }

    private UserSettingsDTO toDTO(UserSettings s) {
        return UserSettingsDTO.builder()
                .startWeight(s.getStartWeight())
                .goalWeight(s.getGoalWeight())
                .weeklyGoal(s.getWeeklyGoal())
                .startDate(s.getStartDate())
                .kcal(s.getKcal())
                .macroStrategy(s.getMacroStrategy() != null ? s.getMacroStrategy() : "BALANCED")
                .customProteinPct(s.getCustomProteinPct())
                .customFatPct(s.getCustomFatPct())
                .customCarbsPct(s.getCustomCarbsPct())
                .customProteinGrams(s.getCustomProteinGrams())
                .customFatGrams(s.getCustomFatGrams())
                .customCarbsGrams(s.getCustomCarbsGrams())
                .age(s.getAge())
                .heightCm(s.getHeightCm())
                .sex(s.getSex())
                .activityFactor(s.getActivityFactor())
                .stepGoal(s.getStepGoal())
                .appModules(s.getAppModules())
                .workoutData(s.getWorkoutData())
                .photosAvailable(photoStorage.enabled())
                .build();
    }
}
