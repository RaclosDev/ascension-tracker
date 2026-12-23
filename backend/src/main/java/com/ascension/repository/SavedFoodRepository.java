package com.ascension.repository;

import com.ascension.model.SavedFood;
import org.springframework.data.jpa.repository.JpaRepository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SavedFoodRepository extends JpaRepository<SavedFood, Long> {
    @Query("SELECT s FROM SavedFood s WHERE s.userEmail = :userEmail ORDER BY s.lastUsedAt DESC NULLS LAST, s.id DESC")
    List<SavedFood> findRecentByUserEmail(@Param("userEmail") String userEmail);

    List<SavedFood> findAllByUserEmailOrderByNameAsc(String userEmail);

    /** The names as the diary has them: «Yogur (Hacendado)», or just «Yogur» without a brand. */
    @Modifying
    @Query("""
            UPDATE SavedFood s SET s.lastUsedAt = :now
            WHERE s.userEmail = :userEmail
              AND (CONCAT(s.name, ' (', s.brand, ')') IN :names
                OR (s.name IN :names AND (s.brand IS NULL OR s.brand IN ('', 'Genérico'))))
            """)
    int markUsed(@Param("userEmail") String userEmail, @Param("names") Collection<String> names,
                 @Param("now") LocalDateTime now);

    void deleteByIdAndUserEmail(Long id, String userEmail);
    Optional<SavedFood> findByIdAndUserEmail(Long id, String userEmail);
    long countByUserEmail(String userEmail);
}
