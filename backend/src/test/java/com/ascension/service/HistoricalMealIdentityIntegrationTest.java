package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.FoodLogDTO;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class HistoricalMealIdentityIntegrationTest {
    @Autowired NutritionService meals;
    @Autowired NutritionLogService logs;
    @Autowired UserService users;

    @Test
    @Transactional
    void aFoodComesBackAfterItsMealWasRemoved() {
        String email = "undo-meal@example.com";
        users.ensureUserExists(email, "Undo", null);
        var meal = meals.getMeals(email).get(0);
        logs.addFoodLog(email, FoodLogDTO.builder().date(LocalDate.now()).mealKey(meal.getMealKey())
                .product("Apple").quantity(100).kcal(50).build());
        meals.deleteMeal(meal.getId(), email);
        var deleted = logs.getFoodLogsByDate(email, LocalDate.now()).get(0);
        logs.deleteFoodLog(email, deleted.getId(), java.time.Instant.now());

        deleted.setId(null);
        logs.addFoodLog(email, deleted);

        var back = logs.getFoodLogsByDate(email, LocalDate.now());
        assertThat(back).hasSize(1);
        assertThat(back.get(0).getMealKey()).isEqualTo(meal.getMealKey());
        assertThat(back.get(0).getMealName()).isEqualTo(meal.getName());
        assertThat(back.get(0).getMealIndex()).isEqualTo(-1);

        // Without the name of the meal it is a new food for one that is not there.
        deleted.setMealName(null);
        assertThatThrownBy(() -> logs.addFoodLog(email, deleted)).hasMessageContaining("ya no existe");
    }

    @Test
    @Transactional
    void whatIsLoggedStaysInItsMealWhenTheDefaultsComeBack() {
        String email = "reset-meals@example.com";
        users.ensureUserExists(email, "Reset", null);
        var breakfast = meals.getMeals(email).get(0);
        logs.addFoodLog(email, FoodLogDTO.builder().date(LocalDate.now()).mealKey(breakfast.getMealKey())
                .product("Apple").quantity(100).kcal(50).build());
        meals.addMeal(com.ascension.dto.MealDTO.builder().name("Recena").build(), email);

        var defaults = meals.resetDefaultMeals(email);

        assertThat(defaults).hasSize(4);
        assertThat(defaults.get(0).getMealKey()).isEqualTo(breakfast.getMealKey());
        assertThat(logs.getFoodLogsByDate(email, LocalDate.now()).get(0).getMealIndex()).isZero();
    }

    @Test
    @Transactional
    void reorderingDoesNotRelabelPreviousFoodLogs() {
        String email = "historical-meals@example.com";
        users.ensureUserExists(email, "Meals", null);
        var configured = meals.getMeals(email);
        String originalName = configured.get(0).getName();
        logs.addFoodLog(email, FoodLogDTO.builder().date(LocalDate.now()).mealIndex(0)
                .product("Apple").quantity(100).kcal(50).build());
        configured.get(0).setSortOrder(10);
        meals.updateMeals(configured, email);
        var reordered = meals.getMeals(email);
        var historical = logs.getFoodLogsByDate(email, LocalDate.now()).get(0);
        assertThat(reordered.get(historical.getMealIndex()).getName()).isEqualTo(originalName);
        assertThat(historical.getMealKey()).isEqualTo(configured.get(0).getMealKey());
        meals.deleteMeal(configured.get(0).getId(), email);
        var archived = logs.getFoodLogsByDate(email, LocalDate.now()).get(0);
        assertThat(archived.getMealIndex()).isEqualTo(-1);
        assertThat(archived.getMealName()).isEqualTo(originalName);
        assertThat(archived.getMealKey()).isEqualTo(historical.getMealKey());
        archived.setQuantity(200);
        logs.updateFoodLog(email, archived);
        meals.resetDefaultMeals(email);
        assertThat(logs.getFoodLogsByDate(email, LocalDate.now()).get(0).getMealIndex()).isEqualTo(-1);
    }
}
