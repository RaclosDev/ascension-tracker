package com.ascension.service;

import com.ascension.exception.UserDataQuotaExceededException;
import com.ascension.exception.InvalidInputException;
import com.ascension.dto.*;
import com.ascension.model.*;
import com.ascension.repository.*;
import jakarta.persistence.EntityManager;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import java.util.function.Function;

@Slf4j
@Service
public class UserDataRestoreService {

    private static final int FOOD_LOG_BATCH = 1000;

    private final JdbcTemplate jdbcTemplate;
    private final WorkoutRepository workoutRepository;
    private final CustomExerciseRepository customExerciseRepository;
    private final WorkoutTemplateRepository workoutTemplateRepository;
    private final FoodLogRepository foodLogRepository;
    private final MealRepository mealRepository;
    private final RecipeRepository recipeRepository;
    private final SavedFoodRepository savedFoodRepository;
    private final StepsEntryRepository stepsEntryRepository;
    private final WeightEntryRepository weightEntryRepository;
    private final UserSettingsRepository userSettingsRepository;
    private final UserDataQuotaService userDataQuotaService;
    private final EntityManager entityManager;

    @Autowired
    public UserDataRestoreService(
            JdbcTemplate jdbcTemplate,
            WorkoutRepository workoutRepository,
            CustomExerciseRepository customExerciseRepository,
            WorkoutTemplateRepository workoutTemplateRepository,
            FoodLogRepository foodLogRepository,
            MealRepository mealRepository,
            RecipeRepository recipeRepository,
            SavedFoodRepository savedFoodRepository,
            StepsEntryRepository stepsEntryRepository,
            WeightEntryRepository weightEntryRepository,
            UserSettingsRepository userSettingsRepository,
            UserDataQuotaService userDataQuotaService,
            @Autowired(required = false) EntityManager entityManager
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.workoutRepository = workoutRepository;
        this.customExerciseRepository = customExerciseRepository;
        this.workoutTemplateRepository = workoutTemplateRepository;
        this.foodLogRepository = foodLogRepository;
        this.mealRepository = mealRepository;
        this.recipeRepository = recipeRepository;
        this.savedFoodRepository = savedFoodRepository;
        this.stepsEntryRepository = stepsEntryRepository;
        this.weightEntryRepository = weightEntryRepository;
        this.userSettingsRepository = userSettingsRepository;
        this.userDataQuotaService = userDataQuotaService;
        this.entityManager = entityManager;
    }

    public UserDataRestoreService(
            JdbcTemplate jdbcTemplate,
            WorkoutRepository workoutRepository,
            CustomExerciseRepository customExerciseRepository,
            WorkoutTemplateRepository workoutTemplateRepository,
            FoodLogRepository foodLogRepository,
            MealRepository mealRepository,
            RecipeRepository recipeRepository,
            SavedFoodRepository savedFoodRepository,
            StepsEntryRepository stepsEntryRepository,
            WeightEntryRepository weightEntryRepository,
            UserSettingsRepository userSettingsRepository,
            UserDataQuotaService userDataQuotaService
    ) {
        this(jdbcTemplate, workoutRepository, customExerciseRepository, workoutTemplateRepository,
                foodLogRepository, mealRepository, recipeRepository, savedFoodRepository,
                stepsEntryRepository, weightEntryRepository, userSettingsRepository,
                userDataQuotaService, null);
    }

    private void flushAndClearBatch(int count) {
        if (entityManager != null && count % 100 == 0) {
            entityManager.flush();
            entityManager.clear();
        }
    }

    private void finalFlushAndClear() {
        if (entityManager != null) {
            entityManager.flush();
            entityManager.clear();
        }
    }

    @Transactional
    public UserDataRestoreSummaryDTO restoreUserData(String userEmail, RestoreMode mode, boolean confirmEmpty, UserDataExportDTO backup) {
        if (userEmail == null || userEmail.trim().isEmpty()) {
            throw new InvalidInputException("El email de usuario autenticado es obligatorio");
        }
        if (mode == null) {
            throw new InvalidInputException("El modo de restauración es obligatorio (MERGE o OVERWRITE)");
        }
        if (backup == null) {
            throw new InvalidInputException("El archivo de copia de seguridad no puede ser nulo");
        }
        if (backup.getVersion() == null || !"1.0".equals(backup.getVersion())) {
            throw new InvalidInputException("Versión de copia de seguridad incompatible: " + backup.getVersion());
        }

        boolean isOverwrite = (mode == RestoreMode.OVERWRITE);
        String appliedMode = mode.name();

        if (isOverwrite && isBackupEmpty(backup) && !confirmEmpty) {
            throw new InvalidInputException("No se puede realizar OVERWRITE con un backup completamente vacío sin confirmación explícita (confirmEmpty=true).");
        }

        userDataQuotaService.acquireUserQuotaLock(userEmail);
        List<Meal> mealsBefore = mealRepository.findAllByUserEmailOrderBySortOrderAsc(userEmail);
        Set<FoodLogDTO> keyless = BackupMealIdentity.prepare(userEmail, backup, mealsBefore);
        if (isOverwrite) userDataQuotaService.checkRestoreQuotas(userEmail, mode, backup);

        log.info("Iniciando restauración de datos en modo {} para usuario: {}", appliedMode, com.ascension.util.PiiMasker.maskEmail(userEmail));

        // Wiping the workouts takes the coach's comments with them; the backup does not carry them.
        KeptWorkoutComments comments = isOverwrite
                ? KeptWorkoutComments.of(jdbcTemplate, userEmail) : KeptWorkoutComments.none(jdbcTemplate);
        List<CustomExercise> ownExercises = customExerciseRepository.findByUserEmail(userEmail);
        if (isOverwrite) {
            wipeUserData(userEmail);
            // What was read before is gone, and an exercise comes back under the same id.
            finalFlushAndClear();
        }

        Map<String, String> idTranslationMap = new HashMap<>();
        int customExercisesRestored = restoreCustomExercises(userEmail, backup.getCustomExercises(), idTranslationMap, ownExercises, isOverwrite);

        int workoutsRestored = restoreWorkouts(userEmail, backup.getWorkouts(), idTranslationMap, isOverwrite, comments);
        comments.putBack();

        int workoutTemplatesRestored = restoreWorkoutTemplates(userEmail, backup.getWorkoutTemplates(), idTranslationMap, isOverwrite);

        List<Meal> ownMeals = new ArrayList<>(mealsBefore);
        int mealsRestored = isOverwrite || mealsBefore.isEmpty()
                ? restoreMeals(userEmail, backup.getMeals()) : addMissingMeals(userEmail, backup.getMeals(), ownMeals);

        int foodLogsRestored = restoreFoodLogs(userEmail, backup, isOverwrite, keyless, ownMeals);

        int recipesRestored = restoreRecipes(userEmail, backup.getRecipes(), isOverwrite);

        int savedFoodsRestored = restoreSavedFoods(userEmail, backup.getSavedFoods(), isOverwrite);

        int stepsEntriesRestored = restoreStepsEntries(userEmail, backup.getStepsEntries(), isOverwrite);

        int weightEntriesRestored = restoreWeightEntries(userEmail, backup.getWeightEntries(), isOverwrite);

        boolean settingsRestored = restoreUserSettings(userEmail, backup.getUserSettings(), idTranslationMap, isOverwrite);
        if (!isOverwrite) userDataQuotaService.checkCurrentQuotas(userEmail);

        log.info("Restauración completada para {}: {} entrenamientos, {} ejercicios, {} comidas",
                com.ascension.util.PiiMasker.maskEmail(userEmail), workoutsRestored, customExercisesRestored, foodLogsRestored);

        return UserDataRestoreSummaryDTO.builder()
                .mode(appliedMode)
                .workoutsRestored(workoutsRestored)
                .customExercisesRestored(customExercisesRestored)
                .workoutTemplatesRestored(workoutTemplatesRestored)
                .foodLogsRestored(foodLogsRestored)
                .mealsRestored(mealsRestored)
                .recipesRestored(recipesRestored)
                .savedFoodsRestored(savedFoodsRestored)
                .stepsEntriesRestored(stepsEntriesRestored)
                .weightEntriesRestored(weightEntriesRestored)
                .settingsRestored(settingsRestored)
                .restoredAt(Instant.now())
                .build();
    }

    @Transactional
    public UserDataRestoreSummaryDTO restoreUserData(String userEmail, String mode, UserDataExportDTO backup) {
        if (mode == null || mode.trim().isEmpty()) {
            throw new InvalidInputException("El modo de restauración es obligatorio (MERGE o OVERWRITE)");
        }
        RestoreMode restoreMode;
        try {
            restoreMode = RestoreMode.valueOf(mode.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new InvalidInputException("Modo de restauración inválido: " + mode);
        }
        return restoreUserData(userEmail, restoreMode, false, backup);
    }

    public boolean isBackupEmpty(UserDataExportDTO backup) {
        if (backup == null) return true;
        boolean hasWorkouts = backup.getWorkouts() != null && !backup.getWorkouts().isEmpty();
        boolean hasExercises = backup.getCustomExercises() != null && !backup.getCustomExercises().isEmpty();
        boolean hasTemplates = backup.getWorkoutTemplates() != null && !backup.getWorkoutTemplates().isEmpty();
        boolean hasFoodLogs = backup.getFoodLogs() != null && !backup.getFoodLogs().isEmpty();
        boolean hasMeals = backup.getMeals() != null && !backup.getMeals().isEmpty();
        boolean hasRecipes = backup.getRecipes() != null && !backup.getRecipes().isEmpty();
        boolean hasSavedFoods = backup.getSavedFoods() != null && !backup.getSavedFoods().isEmpty();
        boolean hasSteps = backup.getStepsEntries() != null && !backup.getStepsEntries().isEmpty();
        boolean hasWeights = backup.getWeightEntries() != null && !backup.getWeightEntries().isEmpty();
        boolean hasSettings = backup.getUserSettings() != null;
        return !(hasWorkouts || hasExercises || hasTemplates || hasFoodLogs || hasMeals || hasRecipes || hasSavedFoods || hasSteps || hasWeights || hasSettings);
    }

    private void wipeUserData(String userEmail) {
        log.warn("Limpiando datos existentes de usuario para restauración: {}", com.ascension.util.PiiMasker.maskEmail(userEmail));

        UserOwnedTables.deleteWorkoutsAndTemplates(jdbcTemplate, userEmail);

        for (UserOwnedTables.Table table : UserOwnedTables.DIRECT) {
            if (table.restorable()) {
                UserOwnedTables.deleteFrom(jdbcTemplate, table, userEmail);
            }
        }
    }

    private int restoreCustomExercises(String userEmail, List<CustomExerciseDTO> dtos, Map<String, String> idTranslationMap,
                                       List<CustomExercise> own, boolean isOverwrite) {
        if (dtos == null || dtos.isEmpty()) return 0;

        // Its own ids can come back as they were: a coach's plans point to them. Any other is made again.
        Set<String> ownIds = new HashSet<>();
        own.forEach(ex -> ownIds.add(ex.getId()));
        List<CustomExercise> existing = isOverwrite ? List.of() : own;

        int count = 0;
        for (CustomExerciseDTO dto : dtos) {
            if (dto.getName() == null || dto.getName().trim().isEmpty()) continue;
            String normalizedName = nameKey(dto.getName());

            if (!isOverwrite && ownIds.contains(dto.getId())) continue;
            // Under the same name, one that counts seconds is not one that counts repetitions.
            String prefix = CustomExerciseService.prefixOf(dto.getId());
            String existingId = existing.stream().filter(ex -> normalizedName.equals(nameKey(ex.getName())))
                    .map(CustomExercise::getId)
                    .filter(id -> prefix.isEmpty() || CustomExerciseService.prefixOf(id).isEmpty()
                            || prefix.equals(CustomExerciseService.prefixOf(id)))
                    .findFirst().orElse(null);
            if (existingId != null) {
                if (dto.getId() != null) {
                    idTranslationMap.put(dto.getId(), existingId);
                }
                continue;
            }

            String newId = ownIds.remove(dto.getId()) ? dto.getId() : prefix + UUID.randomUUID();
            CustomExercise ex = CustomExercise.builder()
                    .id(newId)
                    .name(dto.getName().trim())
                    .muscle(dto.getMuscle() != null ? dto.getMuscle() : "pecho")
                    .equipment(dto.getEquipment() != null ? dto.getEquipment() : "peso corporal")
                    .userEmail(userEmail)
                    .build();

            customExerciseRepository.save(ex);
            if (dto.getId() != null) {
                idTranslationMap.put(dto.getId(), newId);
            }
            count++;
        }
        return count;
    }

    private int restoreWorkouts(String userEmail, List<WorkoutDTO> dtos, Map<String, String> idTranslationMap, boolean isOverwrite,
                                KeptWorkoutComments comments) {
        if (dtos == null || dtos.isEmpty()) return 0;

        List<WorkoutRepository.Mark> own = isOverwrite ? List.of() : workoutRepository.findMarks(userEmail);
        Set<WorkoutDTO> alreadyThere = alreadyThere(dtos, own);
        Set<String> sessions = new HashSet<>();
        own.forEach(w -> sessions.add(w.clientSessionId()));

        Set<UUID> ownedDays = dtos.stream().anyMatch(d -> d.getProgramDayId() != null)
                ? ownedProgramDays(userEmail) : Set.of();
        int count = 0;
        for (WorkoutDTO dto : dtos) {
            if (alreadyThere.contains(dto)) continue;

            Workout workout = Workout.builder()
                    .id(UUID.randomUUID().toString())
                    .userEmail(userEmail)
                    .name(dto.getName() != null ? dto.getName() : "Entrenamiento importado")
                    .startedAt(dto.getStartedAt())
                    .finishedAt(dto.getFinishedAt())
                    .notes(dto.getNotes())
                    // The phone may still send it again: it has to find it.
                    .clientSessionId(sessions.add(dto.getClientSessionId()) ? dto.getClientSessionId() : null)
                    .exercises(new LinkedHashSet<>())
                    .build();

            if (dto.getProgramDayId() != null && ownedDays.contains(dto.getProgramDayId())) {
                workout.setProgramDayId(dto.getProgramDayId());
                workout.setProgramOrigin(dto.getProgramOrigin() != null ? dto.getProgramOrigin() : "PRESCRIBED");
            }
            fillOldBackupGaps(dto);
            WorkoutAssembly.addExercises(workout, dto.getExercises(), idTranslationMap);

            workoutRepository.save(workout);
            comments.workoutRestored(dto, workout.getId());
            count++;
            flushAndClearBatch(count);
        }
        finalFlushAndClear();
        return count;
    }

    /**
     * The workouts of the backup the account has: the same row or session, even if it was moved to another time;
     * else one that starts then. Each saved one stands for one of the backup only: two may start together.
     */
    private static Set<WorkoutDTO> alreadyThere(List<WorkoutDTO> dtos, List<WorkoutRepository.Mark> own) {
        Set<WorkoutDTO> there = Collections.newSetFromMap(new IdentityHashMap<>());
        List<WorkoutRepository.Mark> left = own;
        List<Function<WorkoutRepository.Mark, Object>> marks = List.of(WorkoutRepository.Mark::id,
                w -> w.clientSessionId() == null ? w : w.clientSessionId(),
                w -> List.of(String.valueOf(w.startedAt()), String.valueOf(w.name())), w -> String.valueOf(w.startedAt()));
        List<Function<WorkoutDTO, Object>> same = List.of(w -> String.valueOf(w.getId()),
                w -> String.valueOf(w.getClientSessionId()),
                w -> List.of(String.valueOf(w.getStartedAt()), String.valueOf(w.getName())), w -> String.valueOf(w.getStartedAt()));
        for (int way = 0; way < marks.size() && !left.isEmpty(); way++) {
            Map<Object, java.util.Deque<WorkoutRepository.Mark>> free = new HashMap<>();
            for (var mark : left) free.computeIfAbsent(marks.get(way).apply(mark), key -> new java.util.ArrayDeque<>()).add(mark);
            Set<WorkoutRepository.Mark> taken = new HashSet<>();
            for (WorkoutDTO dto : dtos) {
                if (there.contains(dto)) continue;
                var candidates = free.get(same.get(way).apply(dto));
                if (candidates == null || candidates.isEmpty()) continue;
                taken.add(candidates.poll());
                there.add(dto);
            }
            left = left.stream().filter(mark -> !taken.contains(mark)).toList();
        }
        return there;
    }

    private int restoreWorkoutTemplates(String userEmail, List<WorkoutTemplateDTO> dtos, Map<String, String> idTranslationMap, boolean isOverwrite) {
        if (dtos == null || dtos.isEmpty()) return 0;

        Set<String> existingNames = new HashSet<>();
        Set<String> existingIds = new HashSet<>();
        if (!isOverwrite) {
            for (WorkoutTemplate t : workoutTemplateRepository.findByUserEmail(userEmail)) {
                existingIds.add(t.getId());
                if (t.getName() != null) {
                    existingNames.add(nameKey(t.getName()));
                }
            }
        }

        int count = 0;
        for (WorkoutTemplateDTO dto : dtos) {
            if (dto.getName() == null || dto.getName().trim().isEmpty()) continue;
            String normalizedName = nameKey(dto.getName());

            if (existingNames.contains(normalizedName) || existingIds.contains(dto.getId())) {
                continue;
            }

            List<TemplateExercise> exercises = new ArrayList<>();
            if (dto.getExercises() != null) {
                for (TemplateExerciseDTO teDTO : dto.getExercises()) {
                    String rawExId = teDTO.getExerciseId();
                    String resolvedExId = (idTranslationMap != null && rawExId != null)
                            ? idTranslationMap.getOrDefault(rawExId, rawExId)
                            : rawExId;

                    String grip = teDTO.getVariant() != null ? teDTO.getVariant().getGrip() : null;
                    String machine = teDTO.getVariant() != null ? teDTO.getVariant().getMachine() : null;
                    exercises.add(new TemplateExercise(resolvedExId, grip, machine, exercises.size(), teDTO.getSets(),
                            teDTO.getSupersetGroup()));
                }
            }

            WorkoutTemplate template = WorkoutTemplate.builder()
                    .id(UUID.randomUUID().toString())
                    .userEmail(userEmail)
                    .name(dto.getName().trim())
                    .exercises(exercises)
                    .build();

            workoutTemplateRepository.save(template);
            count++;
        }
        return count;
    }

    /**
     * In merge mode, the foods of the backup that are not already in the diary, whether it has them in the
     * meal of the backup or in the one that stands for it here. Old ones have no meal key, only the place
     * their meal had: they are recognised with the key they get here and without it.
     */
    private static List<FoodLogDTO> notInDiary(List<FoodLogDTO> dtos, List<FoodLog> diary, Set<FoodLogDTO> keyless,
                                               List<Meal> meals, Map<String, String> ownKeys) {
        Map<FoodLogIdentity, Integer> left = new HashMap<>();
        for (FoodLog log : diary) {
            FoodLogIdentity identity = FoodLogIdentity.of(log);
            left.merge(log.getMealKey() == null ? identity.atIndex(log.getMealIndex()) : identity, 1, Integer::sum);
        }
        Map<String, Integer> places = new HashMap<>();
        for (int i = 0; i < meals.size(); i++) places.put(meals.get(i).getMealKey(), i);
        Function<FoodLogDTO, String> ownKey = dto -> ownKeys.getOrDefault(dto.getMealKey(), dto.getMealKey());

        // The ones written down the same way first, so that none takes the place of another.
        List<Function<FoodLogDTO, FoodLogIdentity>> ways = List.of(
                dto -> keyless.contains(dto) ? FoodLogIdentity.of(dto).atIndex(dto.getMealIndex()) : FoodLogIdentity.of(dto),
                FoodLogIdentity::of,
                dto -> FoodLogIdentity.of(dto).inMeal(ownKey.apply(dto)),
                dto -> keyless.contains(dto) ? FoodLogIdentity.of(dto)
                        : FoodLogIdentity.of(dto).atIndex(places.get(ownKey.apply(dto))));
        // One corrected here since is still the same food.
        Map<Object, FoodLog> saved = new HashMap<>();
        for (FoodLog log : diary) {
            if (log.getId() != null) saved.put(List.of(String.valueOf(log.getId()), log.getDate(), log.getProduct()), log);
            if (log.getClientKey() != null) saved.put(log.getClientKey(), log);
        }
        // A key that comes twice does not say which of them it is.
        Set<String> keys = new HashSet<>();
        Set<String> repeated = new HashSet<>();
        for (FoodLogDTO dto : dtos) if (dto.getClientKey() != null && !keys.add(dto.getClientKey())) repeated.add(dto.getClientKey());
        Set<FoodLog> found = Collections.newSetFromMap(new IdentityHashMap<>());
        List<FoodLogDTO> missing = dtos.stream().filter(dto -> {
            FoodLog log = saved.get(List.of(String.valueOf(dto.getId()), dto.getDate(), dto.getProduct()));
            if (log == null && dto.getClientKey() != null && !repeated.contains(dto.getClientKey())) log = saved.get(dto.getClientKey());
            if (log == null || !found.add(log)) return true;
            FoodLogIdentity identity = FoodLogIdentity.of(log);
            take(left, log.getMealKey() == null ? identity.atIndex(log.getMealIndex()) : identity);
            return false;
        }).toList();
        for (var way : ways) missing = missing.stream().filter(dto -> !take(left, way.apply(dto))).toList();
        return missing;
    }

    /** For each meal of the backup that is not in this account, the key of the one that has its name. */
    private static Map<String, String> ownKeys(UserDataExportDTO backup, List<Meal> meals) {
        Map<String, String> byName = new HashMap<>();
        Set<String> own = new HashSet<>();
        for (Meal meal : meals) {
            if (meal.getMealKey() == null) continue;
            own.add(meal.getMealKey());
            byName.putIfAbsent(nameKey(meal.getName()), meal.getMealKey());
        }
        Map<String, String> keys = new HashMap<>();
        BiConsumer<String, String> find = (key, name) -> {
            String there = own.contains(key) ? null : byName.get(nameKey(name));
            if (there != null) keys.putIfAbsent(key, there);
        };
        if (backup.getMeals() != null) backup.getMeals().forEach(meal -> find.accept(meal.getMealKey(), meal.getName()));
        // The ones that were already gone from the backup leave only their name in the food.
        backup.getFoodLogs().forEach(log -> find.accept(log.getMealKey(), log.getMealName()));
        return keys;
    }

    private static boolean take(Map<FoodLogIdentity, Integer> left, FoodLogIdentity identity) {
        if (left.getOrDefault(identity, 0) == 0) return false;
        left.merge(identity, -1, Integer::sum);
        return true;
    }

    private int restoreFoodLogs(String userEmail, UserDataExportDTO backup, boolean isOverwrite,
                                Set<FoodLogDTO> keyless, List<Meal> meals) {
        List<FoodLogDTO> dtos = backup.getFoodLogs();
        if (dtos == null || dtos.isEmpty()) return 0;

        Map<String, String> ownKeys = isOverwrite ? Map.of() : ownKeys(backup, meals);
        List<FoodLogDTO> missing = isOverwrite ? dtos : notInDiary(dtos,
                foodLogRepository.findAllByUserEmailOrderByDateAscIdAsc(userEmail), keyless, meals, ownKeys);

        List<Object[]> rows = new ArrayList<>();
        for (FoodLogDTO dto : missing) {
            rows.add(new Object[]{userEmail, dto.getDate(), dto.getMealIndex() != null ? dto.getMealIndex() : -1,
                    ownKeys.getOrDefault(dto.getMealKey(), dto.getMealKey()), dto.getMealName(), dto.getMealIcon(),
                    dto.getProduct(), dto.getQuantity(),
                    dto.getKcal(), dto.getProtein(), dto.getCarbs(), dto.getFat(), dto.getPortionsJson(),
                    dto.getClientKey()});
        }
        // Up to 25,000 rows: one statement each through Hibernate took longer than a request may last.
        for (int from = 0; from < rows.size(); from += FOOD_LOG_BATCH) {
            jdbcTemplate.batchUpdate("""
                    INSERT INTO food_logs (user_email, log_date, meal_index, meal_key, meal_name, meal_icon, product,
                                           quantity, kcal, protein, carbs, fat, portions_json, client_key)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?)
                    """, rows.subList(from, Math.min(rows.size(), from + FOOD_LOG_BATCH)));
        }
        return rows.size();
    }

    /** In merge mode, the account keeps its meals and gets after them the ones it has neither by key nor by name. */
    private int addMissingMeals(String userEmail, List<MealDTO> dtos, List<Meal> own) {
        if (dtos == null) return 0;
        Set<String> keys = new HashSet<>();
        Set<String> names = new HashSet<>();
        int last = -1;
        for (Meal meal : own) {
            keys.add(meal.getMealKey());
            names.add(nameKey(meal.getName()));
            if (meal.getSortOrder() != null) last = Math.max(last, meal.getSortOrder());
        }
        int count = 0;
        for (MealDTO dto : dtos.stream()
                .sorted(Comparator.comparing(MealDTO::getSortOrder, Comparator.nullsLast(Comparator.naturalOrder()))).toList()) {
            String name = nameKey(dto.getName());
            // Over the limit its food is kept all the same, under the name it had.
            if (name == null || own.size() >= NutritionService.MAX_MEALS) continue;
            if (keys.contains(dto.getMealKey()) || !names.add(name)) continue;
            keys.add(dto.getMealKey());
            Meal meal = toMeal(userEmail, dto);
            meal.setSortOrder(++last);
            own.add(mealRepository.save(meal));
            count++;
        }
        return count;
    }

    private int restoreMeals(String userEmail, List<MealDTO> dtos) {
        if (dtos == null || dtos.isEmpty()) return 0;

        long distinctMeals = dtos.stream().filter(d -> d.getName() != null && !d.getName().trim().isEmpty())
                .map(d -> nameKey(d.getName())).distinct().count();
        if (distinctMeals > NutritionService.MAX_MEALS) {
            throw new UserDataQuotaExceededException(String.format(
                    "La copia de seguridad supera el máximo de comidas (%d/%d).", distinctMeals, NutritionService.MAX_MEALS));
        }

        Set<String> processedNames = new HashSet<>();
        int count = 0;
        for (MealDTO dto : dtos) {
            if (dto.getName() == null || dto.getName().trim().isEmpty()) {
                continue;
            }
            String normalizedName = nameKey(dto.getName());
            if (processedNames.contains(normalizedName)) {
                continue;
            }
            processedNames.add(normalizedName);

            mealRepository.save(toMeal(userEmail, dto));
            count++;
        }
        return count;
    }

    private static Meal toMeal(String userEmail, MealDTO dto) {
        return Meal.builder()
                .mealKey(dto.getMealKey())
                .userEmail(userEmail)
                .name(dto.getName().trim())
                .icon(dto.getIcon())
                .proteinPct(dto.getProteinPct())
                .fixedProtein(dto.getFixedProtein())
                .carbsPct(dto.getCarbsPct())
                .fixedCarbs(dto.getFixedCarbs())
                .fatPct(dto.getFatPct())
                .fixedFat(dto.getFixedFat())
                .sortOrder(dto.getSortOrder())
                .startTime(dto.getStartTime())
                .endTime(dto.getEndTime())
                .isDefault(dto.getIsDefault())
                .build();
    }

    private int restoreRecipes(String userEmail, List<RecipeDTO> dtos, boolean isOverwrite) {
        Set<String> existingNames = new HashSet<>();
        if (!isOverwrite && dtos != null && !dtos.isEmpty()) {
            for (Recipe r : recipeRepository.findAllByUserEmailOrderByNameAsc(userEmail)) {
                if (r.getName() != null) {
                    existingNames.add(nameKey(r.getName()));
                }
            }
        }
        return restoreNewRows(dtos, isOverwrite, existingNames, dto -> nameKey(dto.getName()),
                dto -> recipeRepository.save(Recipe.builder()
                        .userEmail(userEmail)
                        .name(dto.getName().trim())
                        .description(dto.getDescription())
                        .totalKcal(dto.getTotalKcal())
                        .totalProtein(dto.getTotalProtein())
                        .totalCarbs(dto.getTotalCarbs())
                        .totalFat(dto.getTotalFat())
                        .servings(dto.getServings() == null ? 1 : dto.getServings())
                        .build()),
                false);
    }

    private int restoreSavedFoods(String userEmail, List<SavedFoodDTO> dtos, boolean isOverwrite) {
        Set<String> existingKeys = new HashSet<>();
        if (!isOverwrite && dtos != null && !dtos.isEmpty()) {
            for (SavedFood sf : savedFoodRepository.findAllByUserEmailOrderByNameAsc(userEmail)) {
                existingKeys.add(savedFoodKey(sf.getName(), sf.getBrand()));
            }
        }
        return restoreNewRows(dtos, isOverwrite, existingKeys,
                dto -> nameKey(dto.getName()) == null ? null : savedFoodKey(dto.getName(), dto.getBrand()),
                dto -> savedFoodRepository.save(SavedFood.builder()
                        .userEmail(userEmail)
                        .name(dto.getName().trim())
                        .brand(dto.getBrand())
                        .kcalPer100g(dto.getKcalPer100g())
                        .proteinPer100g(dto.getProteinPer100g())
                        .carbsPer100g(dto.getCarbsPer100g())
                        .fatPer100g(dto.getFatPer100g())
                        .servingSize(dto.getServingSize())
                        .servingLabel(dto.getServingLabel())
                        .build()),
                true);
    }

    private int restoreStepsEntries(String userEmail, List<StepsEntryDTO> dtos, boolean isOverwrite) {
        Set<LocalDate> existingDates = new HashSet<>();
        if (!isOverwrite && dtos != null && !dtos.isEmpty()) {
            for (StepsEntry se : stepsEntryRepository.findAllByUserEmailOrderByDateAsc(userEmail)) {
                if (se.getDate() != null) {
                    existingDates.add(se.getDate());
                }
            }
        }
        return restoreNewRows(dtos, isOverwrite, existingDates, StepsEntryDTO::getDate, dto -> {
            StepsEntry entry = new StepsEntry();
            entry.setUserEmail(userEmail);
            entry.setDate(dto.getDate());
            entry.setSteps(dto.getSteps());
            stepsEntryRepository.save(entry);
        }, true);
    }

    private int restoreWeightEntries(String userEmail, List<WeightEntryDTO> dtos, boolean isOverwrite) {
        Set<LocalDate> existingDates = new HashSet<>();
        if (!isOverwrite && dtos != null && !dtos.isEmpty()) {
            for (WeightEntry we : weightEntryRepository.findAllByUserEmailOrderByDateAsc(userEmail)) {
                if (we.getDate() != null) {
                    existingDates.add(we.getDate());
                }
            }
        }
        return restoreNewRows(dtos, isOverwrite, existingDates, WeightEntryDTO::getDate,
                dto -> weightEntryRepository.save(WeightEntry.builder()
                        .userEmail(userEmail)
                        .date(dto.getDate())
                        .weight(dto.getWeight())
                        .build()),
                true);
    }

    /**
     * Saves each backup row whose key is new. Rows without a key (no name or date) are skipped. In
     * merge mode a row whose key the user already has is left alone; in overwrite mode the user's
     * data was wiped first, so every row with a key is saved. Two of the backup may share a name.
     */
    private <D, K> int restoreNewRows(List<D> dtos, boolean isOverwrite, Set<K> existingKeys,
                                      Function<D, K> keyOf, Consumer<D> save, boolean batched) {
        if (dtos == null || dtos.isEmpty()) return 0;
        int count = 0;
        for (D dto : dtos) {
            K key = keyOf.apply(dto);
            if (key == null || (!isOverwrite && existingKeys.contains(key))) {
                continue;
            }
            save.accept(dto);
            count++;
            if (batched) {
                flushAndClearBatch(count);
            }
        }
        if (batched) {
            finalFlushAndClear();
        }
        return count;
    }

    /** Case-insensitive identity of a named row; null when the name is missing. */
    private static String nameKey(String name) {
        if (name == null || name.trim().isEmpty()) {
            return null;
        }
        return name.trim().toLowerCase(Locale.ROOT);
    }

    private static String savedFoodKey(String name, String brand) {
        String n = name != null ? name.trim().toLowerCase(Locale.ROOT) : "";
        String b = brand != null ? brand.trim().toLowerCase(Locale.ROOT) : "";
        return n + ":" + b;
    }

    private boolean restoreUserSettings(String userEmail, UserSettingsDTO dto, Map<String, String> exerciseIds,
                                        boolean isOverwrite) {
        if (dto == null) return false;
        if (!isOverwrite) {
            // Keep existing user settings in merge mode
            return false;
        }

        UserSettings s = userSettingsRepository.findByUserEmail(userEmail).orElseGet(() -> {
            UserSettings created = new UserSettings();
            created.setUserEmail(userEmail);
            return created;
        });

        s.setStartWeight(dto.getStartWeight());
        s.setGoalWeight(dto.getGoalWeight());
        s.setWeeklyGoal(dto.getWeeklyGoal());
        s.setStartDate(dto.getStartDate());
        s.setKcal(dto.getKcal());
        s.setMacroStrategy(dto.getMacroStrategy() != null ? dto.getMacroStrategy() : "BALANCED");
        s.setCustomProteinPct(dto.getCustomProteinPct());
        s.setCustomFatPct(dto.getCustomFatPct());
        s.setCustomCarbsPct(dto.getCustomCarbsPct());
        s.setCustomProteinGrams(dto.getCustomProteinGrams());
        s.setCustomFatGrams(dto.getCustomFatGrams());
        s.setCustomCarbsGrams(dto.getCustomCarbsGrams());
        s.setAge(dto.getAge());
        s.setHeightCm(dto.getHeightCm());
        s.setSex(dto.getSex());
        s.setActivityFactor(dto.getActivityFactor());
        s.setStepGoal(dto.getStepGoal() == null || dto.getStepGoal() == 0 ? null : dto.getStepGoal());
        s.setAppModules(dto.getAppModules() == null || dto.getAppModules().isEmpty() ? null : dto.getAppModules());
        s.setWorkoutData(withExerciseIds(dto.getWorkoutData(), exerciseIds));

        userSettingsRepository.save(s);
        return true;
    }

    private static final java.util.regex.Pattern QUOTED_ID = java.util.regex.Pattern.compile("\"([a-z]*-?[0-9a-f-]{36})\"");

    /** The notes, rests and pictures of the exercises that were made again, under their new id. */
    private static String withExerciseIds(String preferences, Map<String, String> exerciseIds) {
        if (preferences == null || exerciseIds.isEmpty()) return preferences;
        return QUOTED_ID.matcher(preferences).replaceAll(found ->
                java.util.regex.Matcher.quoteReplacement("\"" + exerciseIds.getOrDefault(found.group(1), found.group(1)) + "\""));
    }

    /** Backups from the first versions leave out whether the set was done. */
    private static void fillOldBackupGaps(WorkoutDTO dto) {
        if (dto.getExercises() == null) return;
        for (WorkoutExerciseDTO exercise : dto.getExercises()) {
            if (exercise.getSets() == null) continue;
            for (WorkoutSetDTO set : exercise.getSets()) {
                if (set.getCompleted() == null) set.setCompleted(true);
            }
        }
    }

    /** Days of the programs this user owns: a backup may only link a workout to one of them. */
    private Set<UUID> ownedProgramDays(String userEmail) {
        return new HashSet<>(jdbcTemplate.queryForList("""
                SELECT d.id FROM program_days d
                JOIN programs p ON p.id = d.program_id
                JOIN users u ON u.id = p.owner_user_id
                WHERE u.email = ? AND NOT p.is_library
                """, UUID.class, com.ascension.util.Emails.normalize(userEmail)));
    }
}
