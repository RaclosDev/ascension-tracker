package com.ascension.service;

import com.ascension.util.AppClock;
import com.ascension.dto.PrescriptionDtos.*;
import com.ascension.dto.ProgramDtos.*;
import com.ascension.exception.InvalidInputException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PrescriptionService {
    private final JdbcTemplate jdbc;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    public Program snapshot(Program program, UUID linkId) {
        var maxes = maxes(linkId);
        // An athlete the coach trains without an effort target gets no RPE or RIR, wherever the sessions came from.
        boolean noEffort = jdbc.queryForList("SELECT coaching_setup->>'effortMethod' FROM coach_clients WHERE id = ?",
                String.class, linkId).stream().anyMatch("NONE"::equals);
        List<Day> days = program.days().stream().map(day -> new Day(day.week(), day.dayIndex(), day.name(), day.notes(),
                day.exercises().stream().map(e -> {
                    Prescription p = e.prescription();
                    Prescription resolved = p == null ? null : new Prescription(resolve(p.load(), maxes), p.sets() == null ? null : p.sets().stream()
                            .map(s -> new SetTarget(s.kind(), s.reps(), noEffort ? null : s.rpe(), noEffort ? null : s.rir(),
                                    resolve(s.load(), maxes), s.notes(), s.repsMax())).toList());
                    if (p == null && !noEffort) return e;
                    return new Exercise(e.exerciseId(), e.exerciseName(), e.variantGrip(), e.variantMachine(), e.sets(),
                            e.repsMin(), e.repsMax(), noEffort ? null : e.targetRpe(), noEffort ? null : e.targetRir(),
                            e.restSeconds(), e.loadHint(), e.supersetGroup(), e.notes(), resolved);
                }).toList())).toList();
        return new Program(program.id(), program.name(), program.notes(), program.weeks(), days, program.updatedAt(), program.status());
    }

    /** The training max of each lift the coach has set for the athlete. */
    JsonNode maxes(UUID linkId) {
        return JSON.readTree(jdbc.queryForList("SELECT content::text FROM coach_powerlifting_profiles WHERE link_id = ?",
                String.class, linkId).stream().findFirst().orElse("{}")).path("trainingMax");
    }

    /** The prescription with the kilos of these training maxes, or null when it already has them or one is missing. */
    Prescription renewed(Prescription p, JsonNode maxes) {
        List<Load> loads = new ArrayList<>();
        if (PublishedLoads.percent(p.load())) loads.add(p.load());
        if (p.sets() != null) p.sets().stream().map(SetTarget::load).filter(PublishedLoads::percent).forEach(loads::add);
        if (loads.stream().anyMatch(load -> load.lift() == null || maxes.path(load.lift()).asDouble(0) <= 0)) return null;
        if (loads.stream().allMatch(load -> load.referenceKg() != null
                && load.referenceKg().compareTo(maxes.path(load.lift()).decimalValue()) == 0)) return null;
        return PublishedLoads.each(p, load -> PublishedLoads.percent(load) ? resolve(load, maxes) : load);
    }

    /** A library program in the effort scale its athlete trains with: RIR 2 is RPE 8 and the other way round. */
    public Program inEffortOf(Program program, UUID linkId) {
        String method = jdbc.queryForList("SELECT coaching_setup->>'effortMethod' FROM coach_clients WHERE id = ?",
                String.class, linkId).stream().filter(java.util.Objects::nonNull).findFirst().orElse("");
        if (!"RPE".equals(method) && !"RIR".equals(method)) return program;
        boolean rpe = "RPE".equals(method);
        List<Day> days = program.days().stream().map(day -> new Day(day.week(), day.dayIndex(), day.name(), day.notes(),
                day.exercises().stream().map(e -> {
                    Prescription p = e.prescription();
                    Prescription scaled = p == null || p.sets() == null ? p : new Prescription(p.load(), p.sets().stream()
                            .map(s -> new SetTarget(s.kind(), s.reps(), rpe ? rpe(s.rpe(), s.rir()) : null,
                                    rpe ? null : rir(s.rpe(), s.rir()), s.load(), s.notes(), s.repsMax())).toList());
                    BigDecimal whole = e.targetRir() == null ? null : BigDecimal.valueOf(e.targetRir());
                    BigDecimal rir = rir(e.targetRpe(), whole);
                    return new Exercise(e.exerciseId(), e.exerciseName(), e.variantGrip(), e.variantMachine(), e.sets(),
                            e.repsMin(), e.repsMax(), rpe ? rpe(e.targetRpe(), whole) : null,
                            // The summary column holds whole numbers; each set keeps its half.
                            rpe || rir == null ? null : rir.setScale(0, RoundingMode.HALF_UP).intValue(),
                            e.restSeconds(), e.loadHint(), e.supersetGroup(), e.notes(), scaled);
                }).toList())).toList();
        return new Program(program.id(), program.name(), program.notes(), program.weeks(), days, program.updatedAt(), program.status());
    }

    private static BigDecimal rpe(BigDecimal rpe, BigDecimal rir) {
        return rpe != null || rir == null ? rpe : BigDecimal.TEN.subtract(rir).max(BigDecimal.ONE);
    }

    private static BigDecimal rir(BigDecimal rpe, BigDecimal rir) {
        return rir != null || rpe == null ? rir : BigDecimal.TEN.subtract(rpe).max(BigDecimal.ZERO);
    }

    private static String liftName(String lift) {
        if (lift == null) return "cada básico";
        return switch (lift) {
            case "squat" -> "sentadilla";
            case "bench" -> "banca";
            case "deadlift" -> "peso muerto";
            default -> lift;
        };
    }

    private static Load resolve(Load load, JsonNode maxes) {
        if (load == null) return null;
        if ("KG".equals(load.mode())) return new Load("KG", load.amount(), load.unit(), null, null, null, load.amount(), null);
        // A share of the top set the athlete lifts that day: their app works out the kilos once it is logged.
        if ("PERCENT_TOP".equals(load.mode())) return new Load(load.mode(), load.amount(), load.unit(), null,
                load.increment() == null ? new BigDecimal("2.5") : load.increment(), null, null, null);
        if (load.lift() == null || !maxes.path(load.lift()).isNumber() || maxes.path(load.lift()).asDouble() <= 0)
            throw new InvalidInputException("Falta el TM (máximo de entrenamiento) de " + liftName(load.lift())
                    + ": ponlo en Powerlifting › Resumen (se activa en Ajustes del atleta › Especialidad) antes de publicar porcentajes.");
        BigDecimal reference = maxes.path(load.lift()).decimalValue();
        BigDecimal step = load.increment() == null ? new BigDecimal("2.5") : load.increment();
        BigDecimal kg = reference.multiply(load.amount()).divide(new BigDecimal("100"))
                .divide(step, 0, RoundingMode.HALF_UP).multiply(step);
        if (kg.compareTo(new BigDecimal("2000")) > 0) throw new InvalidInputException("La carga calculada supera el límite de 2000 kg. Revisa el TM y el porcentaje.");
        return new Load(load.mode(), load.amount(), load.unit(), load.lift(), step, reference, kg, AppClock.today());
    }

    static void validate(Exercise e) {
        Prescription p = e.prescription();
        if (p == null) return;
        validateLoad(p.load());
        if (p.sets() == null || p.sets().isEmpty()) return;
        if (p.sets().size() != e.sets()) throw new InvalidInputException("La pauta individual debe tener una fila por serie.");
        for (SetTarget set : p.sets()) {
            if (set.rpe() != null && set.rir() != null) throw new InvalidInputException("Elige RPE o RIR para cada serie.");
            if (set.repsMax() != null && (set.reps() == null || set.repsMax() < set.reps()))
                throw new InvalidInputException("El máximo de repeticiones de una serie no puede ser menor que el mínimo.");
            validateLoad(set.load());
        }
    }

    private static void validateLoad(Load load) {
        if (load != null && "PERCENT_TM".equals(load.mode()) && (load.lift() == null || load.amount().compareTo(new BigDecimal("200")) > 0))
            throw new InvalidInputException("El porcentaje de TM necesita un básico y un valor entre 0 y 200.");
        if (load != null && "PERCENT_TOP".equals(load.mode())
                && (load.amount().compareTo(new BigDecimal("50")) < 0 || load.amount().compareTo(new BigDecimal("100")) > 0))
            throw new InvalidInputException("El back-off se pauta entre el 50 y el 100 % del top set.");
    }
}
