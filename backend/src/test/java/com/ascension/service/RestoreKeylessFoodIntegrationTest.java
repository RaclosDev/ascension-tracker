package com.ascension.service;

import com.ascension.TestcontainersConfiguration;
import com.ascension.dto.UserDataExportDTO;
import com.ascension.model.FoodLog;
import com.ascension.model.RestoreMode;
import com.ascension.repository.FoodLogRepository;
import com.ascension.support.DisabledIfDockerUnavailable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import java.time.LocalDate;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;

/** Foods written down before meals had a key are the same ones in the backup and in the diary. */
@SpringBootTest
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class RestoreKeylessFoodIntegrationTest {
    @Autowired UserService users;
    @Autowired NutritionService meals;
    @Autowired UserDataExportService export;
    @Autowired UserDataRestoreService restore;
    @Autowired FoodLogRepository logs;

    @Test
    void theSameBackupTwiceAddsNothing() {
        String email = user("keyless-merge@example.com");
        UserDataExportDTO first = export.exportUserData(email);
        UserDataExportDTO second = export.exportUserData(email);

        assertThat(merge(email, first)).isZero();
        assertThat(merge(email, second)).isZero();
        assertThat(count(email)).isEqualTo(5);
    }

    @Test
    void addsOnlyWhatIsMissing() {
        String email = user("keyless-missing@example.com");
        UserDataExportDTO backup = export.exportUserData(email);
        UserDataExportDTO again = export.exportUserData(email);
        FoodLog lost = logs.findAllByUserEmailOrderByDateAscIdAsc(email).stream()
                .filter(log -> log.getMealKey() == null).findFirst().orElseThrow();
        logs.delete(lost);

        assertThat(merge(email, backup)).isEqualTo(1);
        assertThat(merge(email, again)).isZero();
        assertThat(count(email)).isEqualTo(5);
    }

    @Test
    void recognisesThemOnceTheyHaveAKeyAndTheOtherWayRound() {
        String email = user("keyless-overwrite@example.com");
        UserDataExportDTO keyless = export.exportUserData(email);
        restore.restoreUserData(email, RestoreMode.OVERWRITE, false, export.exportUserData(email));
        UserDataExportDTO keyed = export.exportUserData(email);
        assertThat(keyed.getFoodLogs()).allMatch(log -> log.getMealKey() != null);
        assertThat(merge(email, keyless)).isZero();

        logs.findAllByUserEmailOrderByDateAscIdAsc(email).forEach(log -> {
            log.setMealKey(null);
            logs.save(log);
        });
        assertThat(merge(email, keyed)).isZero();
        assertThat(count(email)).isEqualTo(5);
    }

    /** Two equal apples without a key, another one with it, and one of each kind in other meals. */
    private String user(String email) {
        users.ensureUserExists(email, "Keyless", null);
        var configured = meals.getMeals(email);
        logs.saveAll(List.of(food(email, "Apple", 0, null), food(email, "Apple", 0, null),
                food(email, "Apple", 0, configured.get(0).getMealKey()),
                food(email, "Rice", 1, null), food(email, "Fish", 2, configured.get(2).getMealKey())));
        return email;
    }

    private static FoodLog food(String email, String product, int meal, String key) {
        FoodLog log = new FoodLog();
        log.setUserEmail(email);
        log.setDate(LocalDate.of(2026, 10, 25));
        log.setProduct(product);
        log.setMealIndex(meal);
        log.setMealKey(key);
        log.setQuantity(100);
        log.setKcal(50);
        return log;
    }

    private int merge(String email, UserDataExportDTO backup) {
        return restore.restoreUserData(email, RestoreMode.MERGE, false, backup).getFoodLogsRestored();
    }

    private int count(String email) {
        return logs.findAllByUserEmailOrderByDateAscIdAsc(email).size();
    }
}
