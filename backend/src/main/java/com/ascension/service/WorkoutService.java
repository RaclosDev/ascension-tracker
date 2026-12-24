package com.ascension.service;

import com.ascension.dto.*;
import com.ascension.exception.CodedException;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.exception.InvalidInputException;
import com.ascension.model.*;
import com.ascension.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class WorkoutService {

    private final WorkoutRepository workoutRepository;
    private final WorkoutExerciseRepository workoutExerciseRepository;
    private final WorkoutTemplateService workoutTemplateService;
    private final CustomExerciseService customExerciseService;
    private final CustomExerciseRepository customExerciseRepository;
    private final WorkoutMapper workoutMapper;
    private final UserDataQuotaService userDataQuotaService;
    private final ClientProgramService programDayOwnership;
    private final DeletedWorkoutComments deletedComments;

    @Transactional(readOnly = true)
    public Page<WorkoutDTO> getWorkoutHistory(String userEmail, int page, int size) {
        int boundedPage = Math.max(0, page);
        int boundedSize = Math.min(Math.max(1, size), 100);
        PageRequest pageRequest = PageRequest.of(boundedPage, boundedSize);
        Page<Workout> w = workoutRepository.findByUserEmailOrderByStartedAtDesc(userEmail, pageRequest);
        return w.map(this::toFullDTO);
    }

    /**
     * The history that has {@code text} in its name or any of these exercises. The names of the exercises
     * live in the app and not here, so it is the app that says which ones the text means; the same goes for a
     * date, which comes as the moments [since, until) of the days it names where the user is.
     */
    @Transactional(readOnly = true)
    public Page<WorkoutDTO> searchWorkoutHistory(String userEmail, String text, List<String> exerciseIds,
                                                 Long since, Long until, int page) {
        if ((since == null) != (until == null) || (since != null && since >= until)) {
            throw new InvalidInputException("El intervalo de fechas no es válido");
        }
        String plain = java.text.Normalizer.normalize(text.strip(), java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").toLowerCase(java.util.Locale.ROOT);
        if (plain.isBlank()) return Page.empty(PageRequest.of(page, 10));
        String pattern = "%" + plain.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        List<String> ids = exerciseIds == null || exerciseIds.isEmpty() ? List.of("") : exerciseIds;
        return workoutRepository.searchHistory(userEmail, pattern, ids,
                since == null ? 0 : since, until == null ? 0 : until, PageRequest.of(page, 10)).map(this::toFullDTO);
    }

    /** Every exercise the account has ever done: what a search in the history can find. */
    @Transactional(readOnly = true)
    public List<String> getDoneExerciseIds(String userEmail) {
        return workoutRepository.findDoneExerciseIds(userEmail);
    }

    /** Longest span one "recent" request returns: the screens ask for a year at most. */
    private static final long HOUR_MS = 3_600_000L;
    static final long RECENT_MAX_SPAN_MS = 366L * 24 * 60 * 60 * 1000;

    /**
     * Workouts started in [since, until), newest first, trimmed to what the recent lists read. Without
     * {@code until} there is no upper bound. The span is capped at {@link #RECENT_MAX_SPAN_MS} before
     * {@code until} (or now): an older {@code since}, like the 0 old clients sent, gets the last 366 days.
     */
    @Transactional(readOnly = true)
    public List<RecentWorkoutDTO> getRecentWorkouts(String userEmail, Long since, Long until, boolean forCoach) {
        long end = until != null ? until : Long.MAX_VALUE;
        long reference = until != null ? until : System.currentTimeMillis();
        long start = Math.max(since != null ? since : 0L, reference - RECENT_MAX_SPAN_MS);
        if (start >= end) return List.of();
        return workoutRepository
                .findByUserEmailAndStartedAtGreaterThanEqualAndStartedAtLessThanOrderByStartedAtDesc(userEmail, start, end)
                .stream().map(w -> RecentWorkoutDTO.of(toFullDTO(w), forCoach)).toList();
    }

    @Transactional(readOnly = true)
    public Page<WorkoutDTO> getCoachHistory(String email, int page, int size, String origin, String search) {
        return workoutRepository.searchCoachHistory(email, origin, search,
                PageRequest.of(Math.max(0, page), Math.min(Math.max(1, size), 100))).map(this::toFullDTO);
    }

    @Transactional(readOnly = true)
    public WorkoutDTO getWorkoutDetail(String userEmail, String id) {
        Workout workout = workoutRepository.findByIdAndUserEmail(id, userEmail)
                .orElseThrow(() -> new EntityNotFoundException("Entreno no encontrado"));
        return toFullDTO(workout);
    }

    @Transactional
    public WorkoutDTO saveWorkout(String userEmail, WorkoutDTO dto) {
        checkTimes(dto);
        if (dto.getClientSessionId() != null) {
            // The phone may resend a session whose answer it never got, even with another finish time.
            userDataQuotaService.acquireUserQuotaLock(userEmail);
            Workout saved = workoutRepository
                    .findByUserEmailAndClientSessionId(userEmail, dto.getClientSessionId()).orElse(null);
            if (saved != null) {
                return overwrite(userEmail, saved, dto);
            }
        }
        userDataQuotaService.checkWorkoutQuota(userEmail, 1);
        Workout workout = Workout.builder()
                .id(UUID.randomUUID().toString())
                .userEmail(userEmail)
                .name(dto.getName())
                .startedAt(dto.getStartedAt())
                .finishedAt(dto.getFinishedAt())
                .notes(dto.getNotes())
                .clientSessionId(dto.getClientSessionId())
                .exercises(new LinkedHashSet<>())
                .build();

        applyProgramDay(userEmail, workout, dto);
        WorkoutAssembly.addExercises(workout, dto.getExercises(), Map.of());
        Workout saved = workoutRepository.save(workout);
        if (dto.getId() != null) { // One that was deleted and is wanted back.
            workoutRepository.flush();
            deletedComments.putBack(userEmail, dto.getId(), saved.getId());
        }
        return toFullDTO(saved);
    }

    @Transactional
    public WorkoutDTO updateWorkout(String userEmail, String id, WorkoutDTO dto) {
        checkTimes(dto);
        workoutRepository.lockVersion(id, userEmail).ifPresent(current -> {
            if (dto.getVersion() != null && !dto.getVersion().equals(current)) {
                throw new CodedException(HttpStatus.CONFLICT, "WORKOUT_CHANGED",
                        "Este entreno se ha cambiado desde otro dispositivo. Recárgalo antes de guardar.");
            }
        });
        Workout workout = workoutRepository.findByIdAndUserEmail(id, userEmail)
                .orElseThrow(() -> new EntityNotFoundException("Entreno no encontrado"));
        return overwrite(userEmail, workout, dto);
    }

    /** A slip in the date or the minutes would spoil the week, the recovery and the records. */
    private static void checkTimes(WorkoutDTO dto) {
        if (dto.getStartedAt() == null) return;
        long start = dto.getStartedAt();
        long length = dto.getFinishedAt() == null ? 0 : dto.getFinishedAt() - start;
        if (start > System.currentTimeMillis() + HOUR_MS || length < 0 || length > 24 * HOUR_MS) {
            throw new CodedException(HttpStatus.BAD_REQUEST, "WORKOUT_TIMES",
                    "Revisa la fecha y la duración del entreno.");
        }
    }

    private WorkoutDTO overwrite(String userEmail, Workout workout, WorkoutDTO dto) {
        workout.setVersion(workout.getVersion() + 1);
        workout.setName(dto.getName() != null ? dto.getName() : workout.getName());
        workout.setStartedAt(dto.getStartedAt());
        workout.setFinishedAt(dto.getFinishedAt());
        workout.setNotes(dto.getNotes());
        // Older clients omit the link when editing: keep what the workout already had.
        if (dto.getProgramDayId() != null) {
            applyProgramDay(userEmail, workout, dto);
        }

        workout.getExercises().clear();

        WorkoutAssembly.addExercises(workout, dto.getExercises(), Map.of());

        return toFullDTO(workoutRepository.save(workout));
    }

    @Transactional
    public void deleteWorkout(String userEmail, String id) {
        Workout workout = workoutRepository.findByIdAndUserEmail(id, userEmail)
                .orElseThrow(() -> new EntityNotFoundException("Entreno no encontrado"));
        // Locked first: a comment written meanwhile would go with the workout without being kept.
        workoutRepository.lockVersion(id, userEmail);
        deletedComments.keep(userEmail, id);
        workoutRepository.delete(workout);
    }

    @Transactional(readOnly = true)
    public WorkoutStatsDTO getStats(String userEmail) {
        WorkoutStatsProjection p = workoutRepository.getWorkoutStats(userEmail);
        if (p == null) {
            return WorkoutStatsDTO.builder()
                    .totalWorkouts(0)
                    .totalDurationSeconds(0)
                    .totalVolume(0.0)
                    .totalSets(0)
                    .build();
        }

        double volume = p.getTotalVolume() != null ? p.getTotalVolume().doubleValue() : 0.0;
        return WorkoutStatsDTO.builder()
                .totalWorkouts(p.getTotalWorkouts())
                .totalDurationSeconds(p.getTotalDurationSeconds())
                .totalVolume(Math.round(volume * 100.0) / 100.0)
                .totalSets(p.getTotalSets())
                .build();
    }

    /** Most appearances one exercise-history response returns, newest first. */
    static final int EXERCISE_HISTORY_LIMIT = 100;

    @Transactional(readOnly = true)
    public List<WorkoutExerciseDTO> getExerciseHistory(String userEmail, String exerciseId) {
        return workoutExerciseRepository
                .findLatestByUserEmailAndExerciseId(userEmail, exerciseId, PageRequest.of(0, EXERCISE_HISTORY_LIMIT))
                .stream().map(this::toWorkoutExerciseDTO).collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<WorkoutTemplateDTO> getTemplates(String userEmail) {
        return workoutTemplateService.getTemplates(userEmail);
    }

    @Transactional
    public WorkoutTemplateDTO saveTemplate(String userEmail, WorkoutTemplateDTO dto) {
        return workoutTemplateService.saveTemplate(userEmail, dto);
    }

    @Transactional
    public void deleteTemplate(String userEmail, String id) {
        workoutTemplateService.deleteTemplate(userEmail, id);
    }

    /**
     * Links the workout to a prescribed day, which must belong to a program this user owns:
     * a client can only claim days of their own assigned copies, never another account's.
     */
    private void applyProgramDay(String userEmail, Workout workout, WorkoutDTO dto) {
        if (dto.getProgramDayId() == null) {
            workout.setProgramDayId(null);
            workout.setProgramOrigin(null);
            return;
        }
        if (!programDayOwnership.ownsProgramDay(userEmail, dto.getProgramDayId())) {
            throw new EntityNotFoundException("Día de programa no encontrado");
        }
        workout.setProgramDayId(dto.getProgramDayId());
        workout.setProgramOrigin(dto.getProgramOrigin() != null ? dto.getProgramOrigin() : "PRESCRIBED");
    }

    private WorkoutDTO toFullDTO(Workout w) {
        return workoutMapper.toDTO(w);
    }

    private WorkoutExerciseDTO toWorkoutExerciseDTO(WorkoutExercise we) {
        return workoutMapper.toDTO(we);
    }

    @Transactional(readOnly = true)
    public List<CustomExerciseDTO> getCustomExercises(String userEmail) {
        return customExerciseService.getCustomExercises(userEmail);
    }

    @Transactional
    public CustomExerciseDTO saveCustomExercise(String userEmail, CustomExerciseDTO dto) {
        return customExerciseService.saveCustomExercise(userEmail, dto);
    }

    @Transactional
    public void deleteCustomExercise(String userEmail, String id) {
        customExerciseService.deleteCustomExercise(userEmail, id);
    }

    @Transactional
    public WorkoutImportSummaryDTO importWorkouts(String userEmail, WorkoutImportRequestDTO request) {
        if (request == null || request.getWorkouts() == null) {
            return WorkoutImportSummaryDTO.builder().build();
        }

        // Held until the commit: a second import of the same file waits here and then finds these saved.
        userDataQuotaService.acquireUserQuotaLock(userEmail);
        List<WorkoutDTO> incoming = notYetSaved(userEmail, request.getWorkouts());
        userDataQuotaService.checkWorkoutQuota(userEmail, incoming.size());
        // Only what the new workouts use: the rest may have been merged into another since.
        Set<String> used = incoming.stream()
                .filter(w -> w.getExercises() != null)
                .flatMap(w -> w.getExercises().stream())
                .map(WorkoutExerciseDTO::getExerciseId)
                .collect(Collectors.toSet());

        int createdExercises = 0;
        Map<String, String> customExMap = new HashMap<>();
        for (CustomExercise ex : customExerciseRepository.findByUserEmail(userEmail)) {
            if (ex.getName() != null) {
                customExMap.put(ex.getName().trim().toLowerCase(Locale.ROOT), ex.getId());
            }
        }

        // Map client-side exerciseId -> backend resolved exerciseId
        Map<String, String> clientToResolvedId = new HashMap<>();

        if (request.getCustomExercises() != null && !incoming.isEmpty()) {
            userDataQuotaService.checkCustomExerciseQuota(userEmail, (int) request.getCustomExercises().stream()
                    .filter(ex -> ex.getId() == null || used.contains(ex.getId())).count());
            for (CustomExerciseDTO exDTO : request.getCustomExercises()) {
                if (exDTO.getName() == null || exDTO.getName().trim().isEmpty()) continue;
                if (exDTO.getId() != null && !used.contains(exDTO.getId())) continue;
                String normalizedName = exDTO.getName().trim().toLowerCase(Locale.ROOT);
                String resolvedId;
                if (!customExMap.containsKey(normalizedName)) {
                    // Prevent IDOR: always generate a fresh server-side UUID
                    resolvedId = CustomExerciseService.prefix(exDTO.getMeasure()) + UUID.randomUUID();
                    CustomExercise newEx = CustomExercise.builder()
                            .id(resolvedId)
                            .name(exDTO.getName().trim())
                            .muscle(exDTO.getMuscle() != null ? exDTO.getMuscle() : "pecho")
                            .equipment(exDTO.getEquipment() != null ? exDTO.getEquipment() : "peso corporal")
                            .userEmail(userEmail)
                            .build();
                    customExerciseRepository.save(newEx);
                    customExMap.put(normalizedName, resolvedId);
                    createdExercises++;
                } else {
                    resolvedId = customExMap.get(normalizedName);
                }

                if (exDTO.getId() != null) {
                    clientToResolvedId.put(exDTO.getId(), resolvedId);
                }
            }
        }

        int importedWorkouts = 0;
        int totalSets = 0;

        for (WorkoutDTO wDTO : incoming) {
            Workout workout = Workout.builder()
                    .id(UUID.randomUUID().toString())
                    .userEmail(userEmail)
                    .name(importedName(wDTO.getName()))
                    .startedAt(wDTO.getStartedAt())
                    .finishedAt(wDTO.getFinishedAt())
                    .notes(wDTO.getNotes())
                    .exercises(new LinkedHashSet<>())
                    .build();

            WorkoutAssembly.addExercises(workout, wDTO.getExercises(), clientToResolvedId);
            workoutRepository.save(workout);
            importedWorkouts++;
            if (wDTO.getExercises() != null) {
                for (WorkoutExerciseDTO we : wDTO.getExercises()) {
                    if (we.getSets() != null) {
                        totalSets += we.getSets().size();
                    }
                }
            }
        }

        return WorkoutImportSummaryDTO.builder()
                .importedWorkouts(importedWorkouts)
                .createdExercises(createdExercises)
                .totalSets(totalSets)
                .skippedWorkouts(request.getWorkouts().size() - incoming.size())
                .build();
    }

    private static String importedName(String name) {
        return name != null ? name : "Entrenamiento importado";
    }

    /**
     * Without the ones the account already has, told by when they started: one renamed here since is still
     * the same. Two of the file that start together are told apart by their name.
     */
    private List<WorkoutDTO> notYetSaved(String userEmail, List<WorkoutDTO> workouts) {
        if (workouts.isEmpty()) return workouts;
        List<WorkoutRepository.Mark> marks = workoutRepository.findMarks(userEmail);
        Map<Long, Set<String>> saved = new HashMap<>();
        marks.stream().filter(w -> w.startedAt() != null)
                .forEach(w -> saved.computeIfAbsent(w.startedAt(), start -> new HashSet<>()).add(w.name()));
        Map<Long, Map<String, WorkoutDTO>> file = new LinkedHashMap<>();
        workouts.forEach(w -> file.computeIfAbsent(w.getStartedAt(), start -> new LinkedHashMap<>())
                .putIfAbsent(importedName(w.getName()), w));
        List<WorkoutDTO> fresh = file.entrySet().stream().flatMap(entry -> {
            Map<String, WorkoutDTO> together = entry.getValue();
            Set<String> renamed = saved.getOrDefault(entry.getKey(), Set.of()).stream()
                    .filter(name -> !together.containsKey(name)).collect(Collectors.toSet());
            Set<String> known = saved.getOrDefault(entry.getKey(), Set.of());
            // Each one saved under a name the file does not have is one of these.
            return together.entrySet().stream().filter(w -> !known.contains(w.getKey()))
                    .skip(renamed.size()).map(Map.Entry::getValue);
        }).toList();
        return withoutMovedByTheZone(userEmail, fresh, marks.stream()
                .filter(w -> w.startedAt() != null && w.finishedAt() != null && !file.containsKey(w.startedAt())).toList());
    }

    private static final long MINUTE_MS = 60_000L;
    private static final long ZONES_APART_MS = 14 * HOUR_MS;

    /**
     * The file writes the time of a clock, without its zone: read in another country, each workout starts some
     * hours apart from the one saved. It is the same one when it lasts the same and has the same sets.
     */
    private List<WorkoutDTO> withoutMovedByTheZone(String userEmail, List<WorkoutDTO> fresh, List<WorkoutRepository.Mark> others) {
        if (fresh.isEmpty() || others.isEmpty()) return fresh;
        Map<Long, List<WorkoutRepository.Mark>> byLength = others.stream().filter(w -> w.startedAt() % MINUTE_MS == 0)
                .sorted(java.util.Comparator.comparing(WorkoutRepository.Mark::startedAt))
                .collect(Collectors.groupingBy(w -> w.finishedAt() - w.startedAt()));
        Map<WorkoutDTO, List<WorkoutRepository.Mark>> alike = new java.util.IdentityHashMap<>();
        Set<String> ids = new HashSet<>();
        for (WorkoutDTO w : fresh) {
            if (w.getFinishedAt() == null) continue;
            List<WorkoutRepository.Mark> near = byLength.getOrDefault(w.getFinishedAt() - w.getStartedAt(), List.of()).stream()
                    .filter(m -> Math.abs(m.startedAt() - w.getStartedAt()) <= ZONES_APART_MS
                            && (m.startedAt() - w.getStartedAt()) % (15 * MINUTE_MS) == 0).toList();
            if (near.isEmpty()) continue;
            alike.put(w, near);
            near.forEach(m -> ids.add(m.id()));
        }
        if (ids.isEmpty()) return fresh;
        Map<String, List<String>> sets = new HashMap<>();
        workoutRepository.findByUserEmailAndIdIn(userEmail, ids).forEach(w -> sets.put(w.getId(), setsOf(toFullDTO(w))));
        Set<WorkoutDTO> moved = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        // Each saved one stands for one of the file only, in the order they were done.
        for (WorkoutDTO w : fresh.stream().filter(alike::containsKey)
                .sorted(java.util.Comparator.comparing(WorkoutDTO::getStartedAt)).toList()) {
            List<String> own = setsOf(w);
            alike.get(w).stream().filter(m -> !own.isEmpty() && own.equals(sets.get(m.id()))).findFirst().ifPresent(m -> {
                sets.remove(m.id());
                moved.add(w);
            });
        }
        return fresh.stream().filter(w -> !moved.contains(w)).toList();
    }

    private static List<String> setsOf(WorkoutDTO workout) {
        if (workout.getExercises() == null) return List.of();
        return workout.getExercises().stream().filter(e -> e.getSets() != null).flatMap(e -> e.getSets().stream())
                .map(s -> String.join("|", s.getType(), figure(s.getWeight()), figure(s.getReps()),
                        String.valueOf(s.getDistance()), String.valueOf(s.getDuration()))).toList();
    }

    private static String figure(String text) {
        return WorkoutMapper.INSTANCE.bigDecimalToString(WorkoutMapper.INSTANCE.stringToBigDecimal(text));
    }
}
