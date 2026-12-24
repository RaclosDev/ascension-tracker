package com.ascension.service;

import com.ascension.dto.FoodLogDTO;
import com.ascension.model.FoodLog;
import tools.jackson.databind.json.JsonMapper;
import java.time.LocalDate;

/** Value identity for multiset reconciliation; database IDs change during restore. */
record FoodLogIdentity(LocalDate date, String mealIdentity, String product, double quantity,
                       double kcal, double protein, double carbs, double fat, Object portions) {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    static FoodLogIdentity of(FoodLog log) {
        return new FoodLogIdentity(log.getDate(), log.getMealKey() != null ? log.getMealKey() : "index:" + log.getMealIndex(), log.getProduct(), log.getQuantity(),
                log.getKcal(), log.getProtein(), log.getCarbs(), log.getFat(), portions(log.getPortionsJson()));
    }

    static FoodLogIdentity of(FoodLogDTO log) {
        return new FoodLogIdentity(log.getDate(), log.getMealKey() != null ? log.getMealKey() : "index:" + log.getMealIndex(), log.getProduct(), log.getQuantity(),
                log.getKcal(), log.getProtein(), log.getCarbs(), log.getFat(), portions(log.getPortionsJson()));
    }

    /** The same food in the meal that stands for its own in this account. */
    FoodLogIdentity inMeal(String mealKey) {
        return new FoodLogIdentity(date, mealKey, product, quantity, kcal, protein, carbs, fat, portions);
    }

    /** The same food under the place its meal had: how it was written down before meals had a key. */
    FoodLogIdentity atIndex(Integer index) {
        return new FoodLogIdentity(date, "index:" + (index == null ? -1 : index), product, quantity,
                kcal, protein, carbs, fat, portions);
    }

    private static Object portions(String json) {
        if (json == null || json.isBlank()) return null;
        // PostgreSQL jsonb normalizes spacing and object-key order.
        return JSON.readTree(json);
    }
}
