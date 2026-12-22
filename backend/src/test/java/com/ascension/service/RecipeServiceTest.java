package com.ascension.service;

import com.ascension.dto.RecipeDTO;
import com.ascension.model.Recipe;
import com.ascension.repository.RecipeRepository;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RecipeServiceTest {

    private final RecipeRepository recipes = mock(RecipeRepository.class);
    private final RecipeService service = new RecipeService(recipes, mock(UserDataQuotaService.class));

    @Test
    void keepsTheServingsAndAnOlderAppDoesNotResetThem() {
        Recipe stored = Recipe.builder().id(7L).userEmail("a@test").name("Lentejas").servings(4).build();
        when(recipes.findByIdAndUserEmail(7L, "a@test")).thenReturn(Optional.of(stored));

        service.updateRecipe("a@test", RecipeDTO.builder().id(7L).name("Lentejas").build());
        assertEquals(4, stored.getServings());

        service.updateRecipe("a@test", RecipeDTO.builder().id(7L).name("Lentejas").servings(6).build());
        assertEquals(6, stored.getServings());
    }

    @Test
    void aRecipeWithoutServingsIsForOne() {
        Recipe[] saved = new Recipe[1];
        when(recipes.save(any(Recipe.class))).thenAnswer(call -> saved[0] = call.getArgument(0));

        service.addRecipe("a@test", RecipeDTO.builder().name("Bol").build());

        assertEquals(1, saved[0].getServings());
    }
}
