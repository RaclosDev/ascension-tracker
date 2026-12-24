package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.FoodLogDTO;
import com.ascension.dto.MealDTO;
import com.ascension.dto.UserDataExportDTO;
import com.ascension.dto.UserDataRestoreSummaryDTO;
import com.ascension.exception.InvalidInputException;
import com.ascension.model.RestoreMode;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import java.time.LocalDate;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class MealNamesAndMergeIntegrationTest {
    private static final LocalDate DAY = LocalDate.of(2026, 12, 20);

    @Autowired UserService users;
    @Autowired NutritionService meals;
    @Autowired NutritionLogService logs;
    @Autowired UserDataExportService export;
    @Autowired UserDataRestoreService restore;

    @Test
    void theFoodOfAnotherAccountGoesToTheMealsWithItsName() {
        String old = user("merge-old@example.com");
        meals.addMeal(MealDTO.builder().name("Recena").icon("x").fixedProtein(20.0).build(), old);
        for (MealDTO meal : meals.getMeals(old)) eat(old, meal, "Food of " + meal.getName());
        String fresh = user("merge-new@example.com");
        List<MealDTO> own = meals.getMeals(fresh);
        eat(fresh, own.get(0), "Mine");

        UserDataRestoreSummaryDTO first = merge(fresh, export.exportUserData(old));
        assertThat(first.getMealsRestored()).isEqualTo(1);
        assertThat(first.getFoodLogsRestored()).isEqualTo(5);
        List<MealDTO> after = meals.getMeals(fresh);
        assertThat(after).extracting(MealDTO::getName).containsExactly("Desayuno", "Comida", "Cena", "Snacks", "Recena");
        assertThat(after.subList(0, 4)).extracting(MealDTO::getMealKey)
                .containsExactlyElementsOf(own.stream().map(MealDTO::getMealKey).toList());
        assertThat(after.get(4).getFixedProtein()).isEqualTo(20.0);
        for (FoodLogDTO log : logs.getFoodLogsByDate(fresh, DAY)) {
            if (log.getProduct().equals("Mine")) continue;
            assertThat(log.getProduct()).isEqualTo("Food of " + after.get(log.getMealIndex()).getName());
        }

        UserDataRestoreSummaryDTO second = merge(fresh, export.exportUserData(old));
        assertThat(second.getFoodLogsRestored()).isZero();
        assertThat(second.getMealsRestored()).isZero();
        // The other account keeps what it had.
        assertThat(meals.getMeals(old)).hasSize(5);
        assertThat(logs.getFoodLogsByDate(old, DAY)).hasSize(5);
    }

    @Test
    void aRenamedMealIsRecognisedByItsKeyAndOneAlreadyGoneByTheNameInItsFood() {
        String email = user("merge-renamed@example.com");
        List<MealDTO> before = meals.getMeals(email);
        MealDTO extra = meals.addMeal(MealDTO.builder().name("Recena").build(), email);
        eat(email, before.get(0), "Toast");
        eat(email, extra, "Milk");
        meals.deleteMeal(extra.getId(), email);
        UserDataExportDTO backup = export.exportUserData(email);
        logs.getFoodLogsByDate(email, DAY).forEach(log -> logs.deleteFoodLog(email, log.getId(), null));
        MealDTO renamed = before.get(0);
        renamed.setName("Primera");
        meals.updateMeals(List.of(renamed), email);
        String recena = meals.addMeal(MealDTO.builder().name("Recena").build(), email).getMealKey();

        assertThat(merge(email, backup).getMealsRestored()).isZero();
        assertThat(logs.getFoodLogsByDate(email, DAY)).extracting(FoodLogDTO::getProduct, FoodLogDTO::getMealKey)
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple("Toast", renamed.getMealKey()),
                        org.assertj.core.groups.Tuple.tuple("Milk", recena));
    }

    @Test
    void theMealsOfTheBackupStopAtTheLimitAndItsFoodIsKept() {
        String old = user("merge-many-old@example.com");
        eat(old, meals.addMeal(MealDTO.builder().name("Uno").build(), old), "One");
        eat(old, meals.addMeal(MealDTO.builder().name("Dos").build(), old), "Two");
        String full = user("merge-many-new@example.com");
        for (int i = 5; i < NutritionService.MAX_MEALS; i++)
            meals.addMeal(MealDTO.builder().name("Toma " + i).build(), full);

        assertThat(merge(full, export.exportUserData(old)).getMealsRestored()).isEqualTo(1);
        assertThat(meals.getMeals(full)).hasSize(NutritionService.MAX_MEALS);
        assertThat(logs.getFoodLogsByDate(full, DAY)).extracting(FoodLogDTO::getMealName).containsExactlyInAnyOrder("Uno", "Dos");
        assertThat(merge(full, export.exportUserData(old)).getFoodLogsRestored()).isZero();
    }

    @Test
    void mealsSwapTheirNamesAndTakeTheOneAnotherLeaves() {
        String email = user("swap@example.com");
        rename(email, 1, "Cena", 2, "Comida");
        assertThat(names(email)).containsExactly("Desayuno", "Cena", "Comida", "Snacks");
        rename(email, 1, "Snacks", 3, "Merienda");
        assertThat(names(email)).containsExactly("Desayuno", "Snacks", "Comida", "Merienda");
    }

    @Test
    void twoWithTheSameNameAreSaidAndNothingChanges() {
        String email = user("same-name@example.com");
        assertThatThrownBy(() -> rename(email, 0, "Primera", 1, "Cena"))
                .isInstanceOf(InvalidInputException.class).hasMessage("Hay dos comidas que se llaman «Cena»");
        assertThatThrownBy(() -> meals.addMeal(MealDTO.builder().name("Cena").build(), email))
                .isInstanceOf(InvalidInputException.class).hasMessage("Hay dos comidas que se llaman «Cena»");
        assertThat(names(email)).containsExactly("Desayuno", "Comida", "Cena", "Snacks");
    }

    @Test
    void theMealsOfAnotherAccountAreNotTouched() {
        String email = user("own-meals@example.com");
        String other = user("other-meals@example.com");
        MealDTO theirs = meals.getMeals(other).get(0);
        theirs.setName("Mine now");
        meals.updateMeals(List.of(theirs), email);
        assertThat(names(other)).contains("Desayuno").doesNotContain("Mine now");
        assertThat(names(email)).doesNotContain("Mine now");
    }

    private String user(String email) {
        users.ensureUserExists(email, "Meals", null);
        meals.getMeals(email);
        return email;
    }

    private void eat(String email, MealDTO meal, String product) {
        logs.addFoodLog(email, FoodLogDTO.builder().date(DAY).mealKey(meal.getMealKey()).product(product)
                .quantity(100).kcal(50).build());
    }

    private void rename(String email, int first, String firstName, int second, String secondName) {
        List<MealDTO> list = meals.getMeals(email);
        list.get(first).setName(firstName);
        list.get(second).setName(secondName);
        meals.updateMeals(List.of(list.get(first), list.get(second)), email);
    }

    private List<String> names(String email) {
        return meals.getMeals(email).stream().map(MealDTO::getName).toList();
    }

    private UserDataRestoreSummaryDTO merge(String email, UserDataExportDTO backup) {
        return restore.restoreUserData(email, RestoreMode.MERGE, false, backup);
    }
}
