package com.ascension.service;

import com.ascension.dto.WorkoutPreferencesDTO;
import com.ascension.model.UserSettings;
import com.ascension.repository.UserSettingsRepository;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.ascension.exception.EntityNotFoundException;

import java.util.ArrayList;
import java.util.HashMap;

@Service
@RequiredArgsConstructor
public class WorkoutPreferencesService {

    private final UserSettingsRepository userSettingsRepository;
    private final ObjectMapper objectMapper;

    public WorkoutPreferencesDTO getPreferences(String email) {
        return getPreferences(userSettingsRepository.findByUserEmail(email).orElse(null));
    }

    private WorkoutPreferencesDTO getPreferences(UserSettings settings) {
        if (settings == null || settings.getWorkoutData() == null) {
            return getDefaultPreferences();
        }

        try {
            WorkoutPreferencesDTO dto = objectMapper.readValue(settings.getWorkoutData(), WorkoutPreferencesDTO.class);
            return ensureDefaults(dto);
        } catch (JacksonException e) {
            return getDefaultPreferences();
        }
    }

    @Transactional
    public WorkoutPreferencesDTO updatePreferences(String email, WorkoutPreferencesDTO dto) {
        UserSettings settings = userSettingsRepository.findByUserEmail(email)
                .orElseThrow(() -> new EntityNotFoundException("Ajustes de usuario no encontrados"));

        // An app from before the pinned notes sends the rest without them: they are not its to delete.
        if (dto.getExerciseNotes() == null) dto.setExerciseNotes(getPreferences(settings).getExerciseNotes());
        try {
            String json = objectMapper.writeValueAsString(ensureDefaults(dto));
            settings.setWorkoutData(json);
            userSettingsRepository.save(settings);
            return dto;
        } catch (JacksonException e) {
            throw new RuntimeException("Error serializing workout preferences", e);
        }
    }

    /** Two exercises become one: what was kept for the first goes with it, unless the other has its own. */
    @Transactional
    public void mergeExercise(String email, String source, String target) {
        UserSettings settings = userSettingsRepository.findByUserEmail(email).orElse(null);
        if (settings == null || settings.getWorkoutData() == null || !settings.getWorkoutData().contains(source)) return;
        WorkoutPreferencesDTO prefs = getPreferences(settings);
        String note = prefs.getExerciseNotes().remove(source);
        if (note != null) {
            prefs.getExerciseNotes().merge(target, note, (own, moved) -> {
                String both = own + " · " + moved;
                return both.substring(0, Math.min(500, both.length()));
            });
        }
        move(prefs.getRestTimers(), source, target);
        move(prefs.getExerciseGifs(), source, target);
        move(prefs.getExerciseVariants(), source, target);
        prefs.getExerciseAliases().remove(source);
        settings.setWorkoutData(objectMapper.writeValueAsString(prefs));
        userSettingsRepository.save(settings);
    }

    private static <T> void move(java.util.Map<String, T> kept, String source, String target) {
        T moved = kept.remove(source);
        if (moved != null) kept.putIfAbsent(target, moved);
    }

    private WorkoutPreferencesDTO getDefaultPreferences() {
        return WorkoutPreferencesDTO.builder()
                .globalMachines(new ArrayList<>(java.util.List.of("Hammer Strength", "Technogym", "Technogym Discos")))
                .globalGrips(new ArrayList<>())
                .exerciseAliases(new HashMap<>())
                .exerciseVariants(new HashMap<>())
                .hiddenEquipments(new ArrayList<>())
                .exerciseGifs(new HashMap<>())
                .restTimers(new HashMap<>())
                .restPreset(90)
                .exerciseNotes(new HashMap<>())
                .build();
    }

    private WorkoutPreferencesDTO ensureDefaults(WorkoutPreferencesDTO dto) {
        if (dto.getGlobalMachines() == null) dto.setGlobalMachines(new ArrayList<>());
        if (dto.getGlobalGrips() == null) dto.setGlobalGrips(new ArrayList<>());
        if (dto.getExerciseAliases() == null) dto.setExerciseAliases(new HashMap<>());
        if (dto.getExerciseVariants() == null) dto.setExerciseVariants(new HashMap<>());
        if (dto.getHiddenEquipments() == null) dto.setHiddenEquipments(new ArrayList<>());
        if (dto.getExerciseGifs() == null) dto.setExerciseGifs(new HashMap<>());
        if (dto.getRestTimers() == null) dto.setRestTimers(new HashMap<>());
        if (dto.getRestPreset() == null) dto.setRestPreset(90);
        if (dto.getExerciseNotes() == null) dto.setExerciseNotes(new HashMap<>());
        return dto;
    }
}
