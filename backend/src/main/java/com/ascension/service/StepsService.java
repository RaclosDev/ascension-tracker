package com.ascension.service;

import com.ascension.util.AppClock;
import com.ascension.util.WrittenAt;
import com.ascension.dto.StepsEntryDTO;
import com.ascension.dto.WeekSummaryDTO;
import com.ascension.model.StepsEntry;
import com.ascension.repository.StepsEntryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class StepsService {

    private final StepsEntryRepository stepsEntryRepository;
    private final UserDataQuotaService userDataQuotaService;

    public List<StepsEntryDTO> getAllEntries(String userEmail) {
        return stepsEntryRepository.findAllByUserEmailOrderByDateAsc(userEmail).stream()
                .map(this::toDTO)
                .collect(Collectors.toList());
    }

    @Transactional
    public StepsEntryDTO saveEntry(String userEmail, StepsEntryDTO dto) {
        return saveEntry(userEmail, dto, Instant.now());
    }

    /** {@code writtenAt}: a figure that arrives late does not replace one written after it. */
    @Transactional
    public StepsEntryDTO saveEntry(String userEmail, StepsEntryDTO dto, Instant writtenAt) {
        userDataQuotaService.acquireUserQuotaLock(userEmail);
        StepsEntry entry = stepsEntryRepository.findByUserEmailAndDate(userEmail, dto.getDate())
                .orElse(null);
        if (entry == null) {
            userDataQuotaService.checkStepsEntryQuota(userEmail, 1);
            entry = new StepsEntry();
        }
        if (WrittenAt.isNewer(entry.getWrittenAt(), writtenAt)) return toDTO(entry);
        entry.setWrittenAt(writtenAt);
        entry.setUserEmail(userEmail);
        entry.setDate(dto.getDate());
        entry.setSteps(dto.getSteps());
        return toDTO(stepsEntryRepository.save(entry));
    }

    @Transactional
    public void deleteEntry(String userEmail, LocalDate date) {
        deleteEntry(userEmail, date, Instant.now());
    }

    @Transactional
    public void deleteEntry(String userEmail, LocalDate date, Instant writtenAt) {
        stepsEntryRepository.findByUserEmailAndDate(userEmail, date)
                .filter(entry -> !WrittenAt.isNewer(entry.getWrittenAt(), writtenAt))
                .ifPresent(stepsEntryRepository::delete);
    }

    public List<WeekSummaryDTO> getWeeklySummaries(String userEmail) {
        List<StepsEntry> allEntries = stepsEntryRepository.findAllByUserEmailOrderByDateAsc(userEmail);
        if (allEntries.isEmpty()) return List.of();

        LocalDate firstMonday = WeeklyReportingWindow.start(allEntries.get(0).getDate());
        LocalDate currentMonday = AppClock.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

        Map<LocalDate, Integer> entryMap = allEntries.stream()
                .collect(Collectors.toMap(StepsEntry::getDate, StepsEntry::getSteps, (v1, v2) -> v2));

        List<WeekSummaryDTO> summaries = new ArrayList<>();
        Double previousAvg = null;

        LocalDate monday = firstMonday;
        while (!monday.isAfter(currentMonday)) {
            List<Double> days = new ArrayList<>();
            List<Integer> validValues = new ArrayList<>();

            for (int d = 0; d < 7; d++) {
                LocalDate day = monday.plusDays(d);
                Integer steps = entryMap.get(day);
                days.add(steps != null ? steps.doubleValue() : null);
                // Today is not over: counted now, it would drag the week down.
                if (steps != null && !day.equals(AppClock.today())) validValues.add(steps);
            }

            Double average = validValues.isEmpty() ? null :
                    validValues.stream().mapToDouble(Integer::doubleValue).average().getAsDouble();

            Double delta = null;
            if (average != null && previousAvg != null) {
                delta = round2(average - previousAvg);
            }

            summaries.add(WeekSummaryDTO.builder()
                    .weekStart(monday)
                    .days(days)
                    .average(average != null ? round2(average) : null)
                    .delta(delta)
                    .entries(validValues.size())
                    .build());

            // Against the week just before, never one from before a gap.
            previousAvg = average;
            monday = monday.plusWeeks(1);
        }

        return summaries;
    }

    private StepsEntryDTO toDTO(StepsEntry entry) {
        return StepsEntryDTO.builder()
                .id(entry.getId())
                .date(entry.getDate())
                .steps(entry.getSteps())
                .build();
    }

    private double round2(double v) { return Math.round(v * 100.0) / 100.0; }
}
