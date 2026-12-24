package com.ascension.service;

import com.ascension.util.WrittenAt;
import com.ascension.util.AppClock;
import com.ascension.dto.AiApplyRequestDTO;
import com.ascension.dto.FoodLogDTO;
import com.ascension.dto.SavedFoodDTO;
import com.ascension.dto.WeekSummaryDTO;
import com.ascension.exception.InvalidInputException;
import com.ascension.model.FoodLog;
import com.ascension.model.SavedFood;
import com.ascension.repository.FoodLogRepository;
import com.ascension.repository.SavedFoodRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class NutritionLogService {

    private final FoodLogRepository foodLogRepository;
    private final com.ascension.repository.MealRepository mealRepository;
    private final SavedFoodRepository savedFoodRepository;
    private final UserDataQuotaService userDataQuotaService;

    private static final int MAX_RANGE_DAYS = 7;

    /** How the app writes down kcal alone, with no food behind them to repeat. */
    private static final String UNNAMED_FOOD = "Comida fuera · ";

    private static final int MAX_RECENT_FOODS = 20;

    /** The last foods logged, each one once with its last amount and the meals it usually goes in. */
    public List<FoodLogDTO> getRecentDistinctFoods(String userEmail, int limit) {
        var meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        Map<String, FoodLogDTO> foods = new LinkedHashMap<>();
        for (FoodLog log : foodLogRepository.findTop200ByUserEmailOrderByDateDescIdDesc(userEmail)) {
            if (log.getProduct().startsWith(UNNAMED_FOOD)) continue;
            FoodLogDTO food = foods.computeIfAbsent(foodName(log.getProduct()), name -> {
                FoodLogDTO last = toFoodLogDTO(log, meals);
                last.setTimesByMeal(new HashMap<>());
                return last;
            });
            // The oldest ones only know the place their meal had.
            int meal = log.getMealKey() == null ? log.getMealIndex() : MealIdentity.currentIndex(log, meals);
            food.getTimesByMeal().merge(meal, 1L, Long::sum);
        }
        return foods.values().stream().limit(Math.clamp(limit, 1, MAX_RECENT_FOODS)).toList();
    }

    /** A planned meal is logged as «Comida: Lentejas · 1 ración»: the food is «Lentejas». Same rule as the app's. */
    private static String foodName(String product) {
        return product.replaceFirst("^[^:·]{1,30}:\\s+", "")
                .replaceFirst("\\s·\\s[\\d.,]+\\s(?:ración|raciones)$", "");
    }

    public List<FoodLogDTO> getFoodLogsByDate(String userEmail, LocalDate date) {
        var meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        return foodLogRepository.findByUserEmailAndDateOrderByIdAsc(userEmail, date).stream()
                .map(log -> toFoodLogDTO(log, meals))
                .collect(Collectors.toList());
    }

    /** The days between two dates, both included and a week at most, the latest first. */
    public List<FoodLogDTO> getFoodLogsBetween(String userEmail, LocalDate from, LocalDate to) {
        if (to.isBefore(from) || to.isAfter(from.plusDays(MAX_RANGE_DAYS - 1))) {
            throw new InvalidInputException("El intervalo debe ser de entre 1 y " + MAX_RANGE_DAYS + " días");
        }
        var meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        return foodLogRepository.findByUserEmailAndDateBetweenOrderByDateDescIdAsc(userEmail, from, to).stream()
                .map(log -> toFoodLogDTO(log, meals))
                .toList();
    }

    public List<WeekSummaryDTO> getWeeklyCalories(String userEmail) {
        List<Object[]> dailyCalorieResults = foodLogRepository.findDailyCaloriesByUserEmail(userEmail);
        if (dailyCalorieResults.isEmpty()) return List.of();

        java.time.LocalDate firstMonday = WeeklyReportingWindow.start((java.time.LocalDate) dailyCalorieResults.get(0)[0]);
        java.time.LocalDate currentMonday = AppClock.today().with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY));

        java.util.Map<java.time.LocalDate, Double> entryMap = dailyCalorieResults.stream()
                .collect(Collectors.toMap(
                        row -> (java.time.LocalDate) row[0],
                        row -> ((Number) row[1]).doubleValue()
                ));

        List<WeekSummaryDTO> summaries = new ArrayList<>();
        Double previousAvg = null;

        java.time.LocalDate monday = firstMonday;
        while (!monday.isAfter(currentMonday)) {
            List<Double> days = new ArrayList<>();
            List<Double> validValues = new ArrayList<>();

            for (int d = 0; d < 7; d++) {
                java.time.LocalDate day = monday.plusDays(d);
                Double cals = entryMap.get(day);
                days.add(cals);
                // A day still being eaten would drag the week down.
                if (cals != null && !day.equals(AppClock.today())) validValues.add(cals);
            }

            Double average = validValues.isEmpty() ? null :
                    validValues.stream().mapToDouble(Double::doubleValue).average().getAsDouble();

            Double delta = null;
            if (average != null && previousAvg != null) {
                delta = (double) Math.round((average - previousAvg) * 100.0) / 100.0;
            }

            summaries.add(WeekSummaryDTO.builder()
                    .weekStart(monday)
                    .days(days)
                    .average(average != null ? (double) Math.round(average * 100.0) / 100.0 : null)
                    .delta(delta)
                    .entries(validValues.size())
                    .build());

            // Against the week just before, never one from before a gap.
            previousAvg = average;
            monday = monday.plusWeeks(1);
        }

        return summaries;
    }

    @Transactional
    public FoodLogDTO addFoodLog(String userEmail, FoodLogDTO dto) {
        return addFoodLogs(userEmail, List.of(dto)).get(0);
    }

    @Transactional
    public List<FoodLogDTO> addFoodLogs(String userEmail, List<FoodLogDTO> foods) {
        if (foods.isEmpty()) return List.of();
        userDataQuotaService.checkFoodLogQuota(userEmail, foods.size());
        var meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        List<FoodLogDTO> saved = foods.stream().map(dto -> persistFoodLog(userEmail, dto, meals)).toList();
        savedFoodRepository.markUsed(userEmail,
                foods.stream().map(food -> foodName(food.getProduct())).collect(Collectors.toSet()),
                java.time.LocalDateTime.now());
        return saved;
    }

    private FoodLogDTO persistFoodLog(String userEmail, FoodLogDTO dto, List<com.ascension.model.Meal> meals) {
        FoodLog log = new FoodLog();
        log.setUserEmail(userEmail);
        log.setDate(dto.getDate());
        MealIdentity.assignRestored(log, dto.getMealKey(), dto.getMealIndex(), dto.getMealName(), dto.getMealIcon(), meals);
        log.setProduct(dto.getProduct());
        log.setQuantity(dto.getQuantity());
        log.setKcal(dto.getKcal());
        log.setProtein(dto.getProtein());
        log.setCarbs(dto.getCarbs());
        log.setFat(dto.getFat());
        log.setPortionsJson(dto.getPortionsJson());
        log.setClientKey(dto.getClientKey());

        FoodLog saved = foodLogRepository.save(log);

        return toFoodLogDTO(saved, meals);
    }

    @Transactional
    public void deleteFoodLog(String userEmail, Long id, Instant writtenAt) {
        foodLogRepository.findByIdAndUserEmail(id, userEmail)
                .filter(log -> !WrittenAt.isNewer(log.getWrittenAt(), writtenAt))
                .ifPresent(foodLogRepository::delete);
    }

    @Transactional
    public FoodLogDTO updateFoodLog(String userEmail, FoodLogDTO dto) {
        return updateFoodLog(userEmail, dto, Instant.now());
    }

    /** {@code writtenAt}: a change that arrives late does not replace one made after it. */
    @Transactional
    public FoodLogDTO updateFoodLog(String userEmail, FoodLogDTO dto, Instant writtenAt) {
        FoodLog log = foodLogRepository.findByIdAndUserEmail(dto.getId(), userEmail)
                .orElseThrow(() -> new com.ascension.exception.EntityNotFoundException("Ese alimento ya no está en el diario"));

        if (!log.getUserEmail().equals(userEmail)) {
            throw new RuntimeException("Unauthorized");
        }
        if (WrittenAt.isNewer(log.getWrittenAt(), writtenAt))
            return toFoodLogDTO(log, mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail));

        log.setWrittenAt(writtenAt);
        log.setProduct(dto.getProduct());
        log.setQuantity(dto.getQuantity());
        log.setKcal(dto.getKcal());
        log.setProtein(dto.getProtein());
        log.setCarbs(dto.getCarbs());
        log.setFat(dto.getFat());
        log.setPortionsJson(dto.getPortionsJson());
        var meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        MealIdentity.assign(log, dto.getMealKey(), dto.getMealIndex(), meals);

        foodLogRepository.save(log);
        return toFoodLogDTO(log, meals);
    }

    @Transactional
    public List<FoodLogDTO> applyAssistantFoods(String userEmail, LocalDate date, int defaultMealIndex, List<AiApplyRequestDTO.AppliedFoodItemDTO> foods) {
        if (defaultMealIndex < 0 || defaultMealIndex > 20) {
            throw new InvalidInputException("El índice de la comida está fuera de rango: " + defaultMealIndex);
        }
        if (foods == null || foods.isEmpty()) {
            return Collections.emptyList();
        }
        if (foods.size() > 50) {
            throw new InvalidInputException("No se pueden añadir más de 50 alimentos a la vez");
        }

        userDataQuotaService.checkFoodLogQuota(userEmail, foods.size());

        var meals = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        List<FoodLog> entities = new ArrayList<>();
        for (AiApplyRequestDTO.AppliedFoodItemDTO item : foods) {
            int resolvedMeal = item.getMealIndex() != null ? item.getMealIndex() : defaultMealIndex;
            if (resolvedMeal < 0 || resolvedMeal > 20) {
                throw new InvalidInputException("El índice de comida " + resolvedMeal + " está fuera de rango");
            }
            if (!Double.isFinite(item.getQuantity()) || !Double.isFinite(item.getKcal()) ||
                !Double.isFinite(item.getProtein()) || !Double.isFinite(item.getCarbs()) ||
                !Double.isFinite(item.getFat())) {
                throw new InvalidInputException("Los valores nutricionales no pueden ser NaN ni infinitos");
            }
            if (item.getQuantity() < 0 || item.getKcal() < 0 ||
                item.getProtein() < 0 || item.getCarbs() < 0 || item.getFat() < 0) {
                throw new InvalidInputException("Los valores nutricionales no pueden ser negativos");
            }
            if (item.getProduct() == null || item.getProduct().isBlank()) {
                throw new InvalidInputException("El nombre del producto no puede estar vacío");
            }
            if (item.getProduct().length() > 255) {
                throw new InvalidInputException("El nombre del producto no puede superar los 255 caracteres");
            }

            FoodLog entity = new FoodLog();
            entity.setUserEmail(userEmail);
            entity.setDate(date);
            MealIdentity.assign(entity, item.getMealKey(), resolvedMeal, meals);
            entity.setProduct(item.getProduct().trim());
            entity.setQuantity(item.getQuantity());
            entity.setKcal(item.getKcal());
            entity.setProtein(item.getProtein());
            entity.setCarbs(item.getCarbs());
            entity.setFat(item.getFat());
            entity.setPortionsJson(item.getPortionsJson());
            entities.add(entity);
        }

        List<FoodLog> saved = foodLogRepository.saveAll(entities);
        return saved.stream().map(log -> toFoodLogDTO(log, meals)).collect(Collectors.toList());
    }

    private FoodLogDTO toFoodLogDTO(FoodLog log, List<com.ascension.model.Meal> meals) {
        return FoodLogDTO.builder()
                .id(log.getId())
                .date(log.getDate())
                .mealIndex(MealIdentity.currentIndex(log, meals))
                .mealKey(log.getMealKey())
                .mealName(log.getMealName())
                .mealIcon(log.getMealIcon())
                .product(log.getProduct())
                .quantity(log.getQuantity())
                .kcal(log.getKcal())
                .protein(log.getProtein())
                .carbs(log.getCarbs())
                .fat(log.getFat())
                .portionsJson(log.getPortionsJson())
                .clientKey(log.getClientKey())
                .build();
    }

    public List<SavedFoodDTO> getSavedFoods(String userEmail) {
        return savedFoodRepository.findRecentByUserEmail(userEmail).stream()
                .map(f -> SavedFoodDTO.builder()
                        .id(f.getId())
                        .name(f.getName())
                        .brand(f.getBrand())
                        .kcalPer100g(f.getKcalPer100g())
                        .proteinPer100g(f.getProteinPer100g())
                        .carbsPer100g(f.getCarbsPer100g())
                        .fatPer100g(f.getFatPer100g())
                        .servingSize(f.getServingSize())
                        .servingLabel(f.getServingLabel())
                        .build())
                .collect(Collectors.toList());
    }

    @Transactional
    public SavedFoodDTO addSavedFood(String userEmail, SavedFoodDTO dto) {
        userDataQuotaService.checkSavedFoodQuota(userEmail, 1);
        SavedFood f = SavedFood.builder()
                .userEmail(userEmail)
                .name(dto.getName())
                .brand(dto.getBrand())
                .kcalPer100g(dto.getKcalPer100g())
                .proteinPer100g(dto.getProteinPer100g())
                .carbsPer100g(dto.getCarbsPer100g())
                .fatPer100g(dto.getFatPer100g())
                .servingSize(dto.getServingSize())
                .servingLabel(dto.getServingLabel())
                .build();
        f = savedFoodRepository.save(f);
        dto.setId(f.getId());
        return dto;
    }

    @Transactional
    public SavedFoodDTO updateSavedFood(String userEmail, SavedFoodDTO dto) {
        SavedFood f = savedFoodRepository.findByIdAndUserEmail(dto.getId(), userEmail)
                .orElseThrow(() -> new com.ascension.exception.EntityNotFoundException("Ese alimento ya no existe"));
        
        if (!f.getUserEmail().equals(userEmail)) {
            throw new RuntimeException("Unauthorized");
        }

        f.setName(dto.getName());
        f.setBrand(dto.getBrand());
        f.setKcalPer100g(dto.getKcalPer100g());
        f.setProteinPer100g(dto.getProteinPer100g());
        f.setCarbsPer100g(dto.getCarbsPer100g());
        f.setFatPer100g(dto.getFatPer100g());
        f.setServingSize(dto.getServingSize());
        f.setServingLabel(dto.getServingLabel());
        f.setLastUsedAt(java.time.LocalDateTime.now());
        
        savedFoodRepository.save(f);
        return dto;
    }

    @Transactional
    public void deleteSavedFood(String userEmail, Long id) {
        savedFoodRepository.deleteByIdAndUserEmail(id, userEmail);
    }
}
