package com.ascension.service;

import com.ascension.dto.TemplateExerciseDTO;
import com.ascension.dto.WorkoutExerciseDTO;
import com.ascension.dto.WorkoutTemplateDTO;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.model.TemplateExercise;
import com.ascension.model.WorkoutTemplate;
import com.ascension.repository.WorkoutTemplateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class WorkoutTemplateService {

    private final WorkoutTemplateRepository workoutTemplateRepository;
    private final UserDataQuotaService userDataQuotaService;

    @Transactional(readOnly = true)
    public List<WorkoutTemplateDTO> getTemplates(String userEmail) {
        // By name, as they are looked for: without an order the database changed it from one read to the next.
        var byName = java.text.Collator.getInstance(java.util.Locale.of("es"));
        return workoutTemplateRepository.findByUserEmail(userEmail)
                .stream()
                .sorted(java.util.Comparator.comparing(WorkoutTemplate::getName, java.util.Comparator.nullsLast(byName))
                        .thenComparing(WorkoutTemplate::getId))
                .map(this::toTemplateDTO)
                .collect(Collectors.toList());
    }

    @Transactional
    public WorkoutTemplateDTO saveTemplate(String userEmail, WorkoutTemplateDTO dto) {
        userDataQuotaService.checkWorkoutTemplateQuota(userEmail, 1);
        WorkoutTemplate template = WorkoutTemplate.builder()
                .id(UUID.randomUUID().toString())
                .userEmail(userEmail)
                .name(dto.getName())
                .exercises(toExercises(dto))
                .build();

        return toTemplateDTO(workoutTemplateRepository.save(template));
    }

    @Transactional
    public WorkoutTemplateDTO updateTemplate(String userEmail, String id, WorkoutTemplateDTO dto) {
        WorkoutTemplate template = workoutTemplateRepository.findByIdAndUserEmail(id, userEmail)
                .orElseThrow(() -> new EntityNotFoundException("Plantilla no encontrada"));
        template.setName(dto.getName());
        template.setExercises(toExercises(dto));
        return toTemplateDTO(workoutTemplateRepository.save(template));
    }

    private List<TemplateExercise> toExercises(WorkoutTemplateDTO dto) {
        List<TemplateExercise> exercises = dto.getExercises() != null
                ? dto.getExercises().stream()
                        .map(e -> new TemplateExercise(
                                e.getExerciseId(),
                                e.getVariant() != null ? e.getVariant().getGrip() : null,
                                e.getVariant() != null ? e.getVariant().getMachine() : null,
                                null,
                                e.getSets(),
                                e.getSupersetGroup()))
                        .collect(Collectors.toList())
                : new ArrayList<>();

        for (int i = 0; i < exercises.size(); i++) {
            exercises.get(i).setOrderIndex(i);
        }
        return exercises;
    }

    @Transactional
    public void deleteTemplate(String userEmail, String id) {
        WorkoutTemplate template = workoutTemplateRepository.findByIdAndUserEmail(id, userEmail)
                .orElseThrow(() -> new EntityNotFoundException("Plantilla no encontrada"));
        workoutTemplateRepository.delete(template);
    }

    private WorkoutTemplateDTO toTemplateDTO(WorkoutTemplate t) {
        List<TemplateExerciseDTO> exerciseDTOs = t.getExercises() != null
                ? t.getExercises().stream().map(e -> {
                    WorkoutExerciseDTO.VariantDTO var = null;
                    if (e.getVariantGrip() != null || e.getVariantMachine() != null) {
                        var = new WorkoutExerciseDTO.VariantDTO(e.getVariantGrip(), e.getVariantMachine());
                    }
                    return new TemplateExerciseDTO(e.getExerciseId(), var, e.getSetCount(), e.getSupersetGroup());
                }).collect(Collectors.toList())
                : new ArrayList<>();

        return WorkoutTemplateDTO.builder()
                .id(t.getId())
                .name(t.getName())
                .exercises(exerciseDTOs)
                .build();
    }
}
