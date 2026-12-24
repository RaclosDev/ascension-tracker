package com.ascension.service;

import com.ascension.exception.InvalidInputException;
import com.ascension.exception.UserDataQuotaExceededException;
import com.ascension.dto.MealDTO;
import com.ascension.model.Meal;
import com.ascension.repository.MealRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class NutritionService {

    private final MealRepository mealRepository;
    private final UserDataQuotaService userDataQuotaService;

    @Transactional
    public List<MealDTO> getMeals(String userEmail) {
        List<Meal> meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        if (meals.isEmpty()) {
            seedDefaultMeals(userEmail);
            meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        }
        return meals.stream()
                .map(this::toDTO)
                .collect(Collectors.toList());
    }

    @Transactional
    public List<MealDTO> updateMeals(List<MealDTO> dtos, String userEmail) {
        userDataQuotaService.acquireUserQuotaLock(userEmail);
        Map<Long, Meal> own = new LinkedHashMap<>();
        for (Meal meal : mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail)) own.put(meal.getId(), meal);
        freeTakenNames(own, dtos);
        for (MealDTO dto : dtos) {
            Meal meal = dto.getId() == null ? null : own.get(dto.getId());
            if (meal == null) continue;
            if (dto.getName() != null) meal.setName(dto.getName());
            if (dto.getIcon() != null) meal.setIcon(dto.getIcon());
            meal.setFixedProtein(dto.getFixedProtein());
            meal.setProteinPct(dto.getProteinPct());
            meal.setFixedCarbs(dto.getFixedCarbs());
            meal.setCarbsPct(dto.getCarbsPct());
            meal.setFixedFat(dto.getFixedFat());
            meal.setFatPct(dto.getFatPct());
            if (dto.getSortOrder() != null) meal.setSortOrder(dto.getSortOrder());
            if (dto.getStartTime() != null) meal.setStartTime(dto.getStartTime());
            if (dto.getEndTime() != null) meal.setEndTime(dto.getEndTime());
            meal.setIsDefault(dto.getIsDefault());
            mealRepository.save(meal);
        }
        return getMeals(userEmail);
    }

    /**
     * Names are unique in each account and are written one by one: a meal that takes the name another is
     * leaving in the same save would find it still there. Those that change step aside first.
     */
    private void freeTakenNames(Map<Long, Meal> own, List<MealDTO> dtos) {
        Map<Long, String> names = new LinkedHashMap<>();
        own.forEach((id, meal) -> names.put(id, meal.getName()));
        for (MealDTO dto : dtos) {
            if (dto.getId() != null && dto.getName() != null) names.computeIfPresent(dto.getId(), (id, name) -> dto.getName());
        }
        Set<String> seen = new HashSet<>();
        for (String name : names.values()) if (!seen.add(name)) throw repeatedName(name);

        List<Meal> renamed = own.values().stream().filter(meal -> !meal.getName().equals(names.get(meal.getId()))).toList();
        Set<String> leaving = renamed.stream().map(Meal::getName).collect(Collectors.toSet());
        if (renamed.stream().noneMatch(meal -> leaving.contains(names.get(meal.getId())))) return;
        for (Meal meal : renamed) meal.setName(UUID.randomUUID().toString());
        mealRepository.flush();
    }

    private static InvalidInputException repeatedName(String name) {
        return new InvalidInputException("Hay dos comidas que se llaman «" + name + "»");
    }

    /** Most meals a user can have: the diary shows them all at once, so the list is never paged. */
    public static final int MAX_MEALS = 20;

    @Transactional
    public MealDTO addMeal(MealDTO dto, String userEmail) {
        userDataQuotaService.acquireUserQuotaLock(userEmail);
        List<Meal> current = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        if (current.size() >= MAX_MEALS) {
            throw new UserDataQuotaExceededException(
                    String.format("Límite de comidas alcanzado (%d/%d). Borra alguna para añadir otra.", current.size(), MAX_MEALS));
        }
        if (current.stream().anyMatch(meal -> meal.getName().equals(dto.getName()))) throw repeatedName(dto.getName());
        Integer maxOrder = current.stream()
                .map(Meal::getSortOrder)
                .max(Integer::compareTo)
                .orElse(-1);

        Meal meal = Meal.builder()
                .name(dto.getName() != null ? dto.getName() : "Nueva Comida")
                .icon(dto.getIcon() != null ? dto.getIcon() : "🍽️")
                .sortOrder(maxOrder + 1)
                .proteinPct(dto.getProteinPct())
                .fixedProtein(dto.getFixedProtein())
                .carbsPct(dto.getCarbsPct())
                .fixedCarbs(dto.getFixedCarbs())
                .fatPct(dto.getFatPct())
                .fixedFat(dto.getFixedFat())
                .startTime(dto.getStartTime())
                .endTime(dto.getEndTime())
                .isDefault(dto.getIsDefault())
                .userEmail(userEmail)
                .build();

        return toDTO(mealRepository.save(meal));
    }

    @Transactional
    public void deleteMeal(Long id, String userEmail) {
        userDataQuotaService.acquireUserQuotaLock(userEmail);
        mealRepository.deleteByIdAndUserEmail(id, userEmail);
        List<Meal> remaining = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        if (remaining.isEmpty()) {
            seedDefaultMeals(userEmail);
        }
    }

    @Transactional
    public List<MealDTO> resetDefaultMeals(String userEmail) {
        userDataQuotaService.acquireUserQuotaLock(userEmail);
        // The ones that keep their name keep their key: what is logged in them stays in them.
        Map<String, String> keys = new HashMap<>();
        for (Meal meal : mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail)) {
            if (meal.getMealKey() != null) keys.put(meal.getName().trim().toLowerCase(Locale.ROOT), meal.getMealKey());
        }
        mealRepository.deleteAllByUserEmail(userEmail);
        seedDefaultMeals(userEmail, keys);
        return getMeals(userEmail);
    }

    @Transactional
    public void seedDefaultMeals(String userEmail) {
        seedDefaultMeals(userEmail, Map.of());
    }

    private void seedDefaultMeals(String userEmail, Map<String, String> keys) {
        if (userDataQuotaService != null) {
            userDataQuotaService.acquireUserQuotaLock(userEmail);
        }
        if (mealRepository.countByUserEmail(userEmail) > 0) {
            return;
        }
        List<Meal> defaultMeals = List.of(
            Meal.builder().userEmail(userEmail).name("Desayuno").icon("☕").sortOrder(0).startTime("06:00").endTime("11:00").build(),
            Meal.builder().userEmail(userEmail).name("Comida").icon("🍽️").sortOrder(1).startTime("13:00").endTime("17:00").build(),
            Meal.builder().userEmail(userEmail).name("Cena").icon("🌙").sortOrder(2).startTime("20:00").endTime("05:59").build(),
            Meal.builder().userEmail(userEmail).name("Snacks").icon("🍎").sortOrder(3).startTime("11:00").endTime("13:00").isDefault(true).build()
        );
        for (Meal meal : defaultMeals) {
            String key = keys.get(meal.getName().toLowerCase(Locale.ROOT));
            if (key != null) meal.setMealKey(key);
        }
        try {
            mealRepository.saveAll(defaultMeals);
        } catch (org.springframework.dao.DataIntegrityViolationException ignored) {
            // Concurrent seed completed by another parallel request
        }
    }

    private MealDTO toDTO(Meal meal) {
        return MealDTO.builder()
                .id(meal.getId())
                .mealKey(meal.getMealKey())
                .name(meal.getName())
                .icon(meal.getIcon())
                .proteinPct(meal.getProteinPct())
                .fixedProtein(meal.getFixedProtein())
                .carbsPct(meal.getCarbsPct())
                .fixedCarbs(meal.getFixedCarbs())
                .fatPct(meal.getFatPct())
                .fixedFat(meal.getFixedFat())
                .sortOrder(meal.getSortOrder())
                .startTime(meal.getStartTime())
                .endTime(meal.getEndTime())
                .isDefault(meal.getIsDefault())
                .build();
    }
}
