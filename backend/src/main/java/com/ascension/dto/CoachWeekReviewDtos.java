package com.ascension.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * The coach's Monday review: one row per active client with what they did in a week, and why the row is
 * where it is. Every block is null when the client does not share that data or it does not apply to them.
 */
public final class CoachWeekReviewDtos {

    private CoachWeekReviewDtos() {
    }

    /** GREY: paused, or started this week; nothing to judge yet. */
    public enum Level { GREY, GREEN, AMBER, RED }

    public enum Reason {
        NOT_LOGGING, FEW_WORKOUTS, FEW_STEPS, FEW_FOOD_DAYS, KCAL_OFF, WEIGHT_UP, WEIGHT_FLAT, WEIGHT_TOO_FAST,
        CHECKIN_MISSING
    }

    /** {@code value}: the number behind the reason (days, percent, sessions), already in the unit it reads in. */
    public record Signal(Reason reason, Level level, int value) {
    }

    /** Average of the week and of the week before, in kg; change in percent of the earlier one. */
    public record Weight(Double average, Double previous, Double change, Double changePercent, int days) {
    }

    public record Steps(Integer average, Integer goal, int days) {
    }

    /** {@code free} are the ones among {@code done} that were not a session of the plan. */
    public record Training(int done, int planned, int free) {
    }

    /** Averages count only the days with food logged; targets are those of the plan in force each day. */
    public record Food(int days, Integer kcal, Integer kcalTarget, Integer protein, Integer proteinTarget,
                       int planDays) {
    }

    /** {@code checkin}: SENT, REPLIED, MISSING, or null when none was due that week. */
    public record Row(UUID linkId, Level level, List<Signal> signals, boolean paused, boolean starting,
                      LocalDate lastActivity, Weight weight, Steps steps, Training training, Food food,
                      String checkin, String phone, Instant contactedAt) {
    }

    /** {@code days}: how many days of the week have gone by; the one in progress never counts. */
    public record Week(LocalDate start, int days, List<Row> rows) {
    }
}
