package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.AccountDeletionService;
import com.ascension.service.UserService;
import com.ascension.support.DisabledIfDockerUnavailable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class CoachAssignmentIntegrationTest {

    private static final String PROGRAM = """
            {"name":"Fuerza","status":"READY","weeks":2,"days":[{"week":1,"dayIndex":1,"name":"Torso","exercises":[
              {"exerciseId":"bench-press","exerciseName":"Press banca","sets":4,"repsMin":6,"repsMax":8}]}]}
            """;
    private static final String EDIT = "{\"training\":true,\"nutrition\":false,\"body\":false,\"editTraining\":true}";
    private static final String VIEW = "{\"training\":true,\"nutrition\":false,\"body\":false}";
    private static final String EDIT_WITHOUT_VIEW =
            "{\"training\":false,\"nutrition\":false,\"body\":true,\"editTraining\":true}";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired AccountDeletionService accountDeletion;
    @Autowired ObjectMapper json;
    @Autowired com.ascension.service.WeekAutoRepeat autoRepeat;

    @Test
    void libraryFavoritesArePersonalAndCannotReferToAnotherCoachsProgram() throws Exception {
        String coach=coach(); String other=coach(); String program=createProgram(coach);
        String item="""
                {"type":"PROGRAM","id":"%s","favorite":true,"category":"SESSION","tags":["casa","30 min"],"minutes":30,"equipment":"mancuernas","used":true}
                """.formatted(program);
        mvc.perform(as(put("/api/coach/library-items"),coach).contentType("application/json").content(item))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].favorite").value(true)).andExpect(jsonPath("$[0].lastUsed").exists());
        mvc.perform(as(get("/api/coach/library-items"),other)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(as(put("/api/coach/library-items"),other).contentType("application/json").content(item)).andExpect(status().isNotFound());
        mvc.perform(as(get("/api/user/export"),coach)).andExpect(jsonPath("$.coachLibraryItems[0].tags[0]").value("casa"));
    }

    @Test
    void savedRepliesBelongToTheCoachAndGoWithTheAccount() throws Exception {
        String coach = coach(); String other = coach(); String path = "/api/coach/saved-replies";
        String body = "{\"body\":\"  Buen trabajo esta semana  \"}";
        mvc.perform(as(post(path), coach).contentType("application/json").content(body)).andExpect(status().isOk());
        String saved = mvc.perform(as(post(path), coach).contentType("application/json").content(body))
                .andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].body").value("Buen trabajo esta semana"))
                .andReturn().getResponse().getContentAsString();
        String id = json.readTree(saved).get(0).get("id").asString();
        mvc.perform(as(get(path), other)).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(as(delete(path + "/" + id), other)).andExpect(status().isNotFound());
        mvc.perform(as(get(path), user())).andExpect(status().isForbidden());
        mvc.perform(as(post(path), coach).contentType("application/json").content("{\"body\":\" \"}")).andExpect(status().isBadRequest());
        mvc.perform(as(get("/api/user/export"), coach)).andExpect(jsonPath("$.coachSavedReplies[0].body").value("Buen trabajo esta semana"));
        mvc.perform(as(delete(path + "/" + id), coach)).andExpect(status().isNoContent());
        mvc.perform(as(get(path), coach)).andExpect(jsonPath("$.length()").value(0));
        jdbc.update("INSERT INTO coach_saved_replies (id, coach_user_id, body) SELECT gen_random_uuid(), u.id, 'n' || i FROM users u, generate_series(1, 50) i WHERE u.email = ?", coach);
        mvc.perform(as(post(path), coach).contentType("application/json").content(body)).andExpect(status().isBadRequest());
    }

    @Test
    void structuredLoadsSnapshotTrainingMaxAndDoNotTrustClientSuppliedReferences() throws Exception {
        String coach = coach(); String client = user(); String link = accept(client,invite(coach),EDIT);
        String profile = """
                {"expectedVersion":0,"profile":{"enabled":true,"equipment":"CLASSIC","federation":"",
                "trainingMax":{"squat":150,"bench":100,"deadlift":180},"marks":[],"notes":""}}
                """;
        mvc.perform(as(put("/api/coach/clients/{link}/powerlifting",link),coach).contentType("application/json").content(profile))
                .andExpect(status().isOk());
        String structured = PROGRAM.replace("\"sets\":4", """
                "sets":1,"prescription":{"load":{"mode":"PERCENT_TM","amount":82,"unit":"TOTAL","lift":"bench","increment":2.5,"referenceKg":999,"resolvedKg":999},
                "sets":[{"kind":"TOP","reps":3,"rpe":8,"load":null}]}
                """);
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"),coach).contentType("application/json").content(structured))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        String assignment = assign(coach,link,program).get("id").asString();
        String read = "/api/coach/clients/"+link+"/programs/"+assignment+"/plan";
        mvc.perform(as(get(read),coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.load.referenceKg").value(100))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.load.resolvedKg").value(82.5));
        mvc.perform(as(put("/api/coach/clients/{link}/powerlifting",link),coach).contentType("application/json")
                .content(profile.replace("\"expectedVersion\":0","\"expectedVersion\":1").replace("\"bench\":100","\"bench\":120")))
                .andExpect(status().isOk());
        mvc.perform(as(get(read),coach)).andExpect(jsonPath("$.days[0].exercises[0].prescription.load.resolvedKg").value(82.5));
        mvc.perform(as(post("/api/coach/programs"),coach).contentType("application/json")
                .content(structured.replace("\"rpe\":8","\"rpe\":8,\"rir\":2"))).andExpect(status().isBadRequest());
    }

    @Test
    void aBackOffCanBeAShareOfTheTopSetAndKeepsItsKilosOpen() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        String sets = PROGRAM.replace("\"sets\":4", """
                "sets":2,"prescription":{"load":null,"sets":[
                {"kind":"TOP","reps":3,"rpe":8,"load":{"mode":"KG","amount":140,"unit":"TOTAL"}},
                {"kind":"BACKOFF","reps":5,"load":{"mode":"PERCENT_TOP","amount":90,"unit":"TOTAL","increment":2.5}}]}
                """);
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json").content(sets))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        String assignment = assign(coach, link, program).get("id").asString();
        mvc.perform(as(get("/api/coach/clients/" + link + "/programs/" + assignment + "/plan"), coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[1].load.mode").value("PERCENT_TOP"))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[1].load.amount").value(90))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[1].load.resolvedKg").doesNotExist());
        mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json")
                .content(sets.replace("\"amount\":90", "\"amount\":40"))).andExpect(status().isBadRequest());
    }

    @Test
    void aTemplateClearsTheDraftsItReplacesOnlyWhenAsked() throws Exception {
        String coach = coach();
        String link = accept(user(), invite(coach), EDIT);
        String other = accept(user(), invite(coach), EDIT);
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String content = "{\"expectedVersion\":0,\"content\":{\"program\":%s,\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}"
                .formatted(PROGRAM.replace("\"weeks\":2", "\"weeks\":1"));
        for (String client : List.of(link, other))
            for (int week : new int[]{0, 1, 2})
                mvc.perform(as(put("/api/coach/clients/" + client + "/weeks/" + monday.plusWeeks(week)), coach)
                        .contentType("application/json").content(content)).andExpect(status().isOk());
        String program = createProgram(coach);
        String request = "{\"programId\":\"%s\",\"startDate\":\"%s\"%s}";
        mvc.perform(as(post("/api/coach/clients/" + link + "/programs"), coach).contentType("application/json")
                .content(request.formatted(program, monday, ""))).andExpect(status().is2xxSuccessful());
        mvc.perform(as(get("/api/coach/clients/" + link + "/weeks/" + monday), coach)).andExpect(jsonPath("$.version").value(1));

        mvc.perform(as(post("/api/coach/clients/" + link + "/programs"), coach).contentType("application/json")
                .content(request.formatted(program, monday, ",\"replaceWeeks\":true"))).andExpect(status().is2xxSuccessful());
        // The template lasts two weeks: those drafts go, the third and the other client's stay.
        int[] expected = {0, 0, 1};
        for (int week = 0; week < 3; week++) {
            mvc.perform(as(get("/api/coach/clients/" + link + "/weeks/" + monday.plusWeeks(week)), coach))
                    .andExpect(jsonPath("$.version").value(expected[week]));
            mvc.perform(as(get("/api/coach/clients/" + other + "/weeks/" + monday.plusWeeks(week)), coach))
                    .andExpect(jsonPath("$.version").value(1));
        }
    }

    @Test
    void aClientMarkedToRepeatGetsNextWeekOnItsOwnAndTheOthersDoNot() throws Exception {
        String coach = coach();
        String repeating = accept(user(), invite(coach), EDIT);
        String manual = accept(user(), invite(coach), EDIT);
        String week = PROGRAM.replace("\"weeks\":2", "\"weeks\":1");
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String content = "{\"expectedVersion\":0,\"content\":{\"program\":%s,\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}";
        for (String link : List.of(repeating, manual)) {
            mvc.perform(as(put("/api/coach/clients/" + link + "/weeks/" + monday), coach)
                    .contentType("application/json").content(content.formatted(week))).andExpect(status().isOk());
            mvc.perform(as(post("/api/coach/clients/" + link + "/weeks/" + monday + "/publish"), coach)
                    .contentType("application/json").content("{\"expectedVersion\":1}")).andExpect(status().isOk());
        }
        mvc.perform(as(put("/api/coach/clients/{link}/setup", repeating), coach).contentType("application/json")
                .content("{\"services\":{\"training\":true,\"nutrition\":false,\"progress\":false},\"reviewed\":true,\"repeatWeeks\":true}"))
                .andExpect(status().isOk());

        LocalDate next = monday.plusWeeks(1);
        org.assertj.core.api.Assertions.assertThat(autoRepeat.repeatFor(next)).isEqualTo(1);
        mvc.perform(as(get("/api/coach/clients/" + repeating + "/weeks/" + next), coach))
                .andExpect(jsonPath("$.publishedVersion").value(1));
        mvc.perform(as(get("/api/coach/clients/" + manual + "/weeks/" + next), coach))
                .andExpect(jsonPath("$.version").value(0));
        // Already there: the next run leaves it alone.
        org.assertj.core.api.Assertions.assertThat(autoRepeat.repeatFor(next)).isZero();

        // Repeating for every client by default: a client the coach said no to still stays out...
        jdbc.update("UPDATE coach_profiles SET repeat_weeks = true WHERE user_id = (SELECT coach_user_id FROM coach_clients WHERE id = ?::uuid)", manual);
        String setup = "{\"services\":{\"training\":true,\"nutrition\":false,\"progress\":false},\"reviewed\":true%s}";
        mvc.perform(as(put("/api/coach/clients/{link}/setup", manual), coach).contentType("application/json")
                .content(setup.formatted(",\"repeatWeeks\":false"))).andExpect(status().isOk());
        org.assertj.core.api.Assertions.assertThat(autoRepeat.repeatFor(next)).isZero();
        // ...and one with no choice of its own follows the default.
        mvc.perform(as(put("/api/coach/clients/{link}/setup", manual), coach).contentType("application/json")
                .content(setup.formatted(""))).andExpect(status().isOk());
        org.assertj.core.api.Assertions.assertThat(autoRepeat.repeatFor(next)).isEqualTo(1);
    }

    @Test
    void aWeekThatDoesNotChangeIsRepeatedAndPublishedInOneGoButNeverOverAStartedOne() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        String week = PROGRAM.replace("\"weeks\":2", "\"weeks\":1");
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String base = "/api/coach/clients/" + link + "/weeks/";
        String content = "{\"expectedVersion\":%d,\"content\":{\"program\":%s,\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}";
        mvc.perform(as(put(base + monday), coach).contentType("application/json").content(content.formatted(0, week)))
                .andExpect(status().isOk());

        LocalDate next = monday.plusWeeks(1);
        mvc.perform(as(post(base + next + "/repeat-previous"), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.publishedVersion").value(1))
                .andExpect(jsonPath("$.content.program.days.length()").value(json.readTree(week).get("days").size()));
        // Started by now: repeating again would overwrite it.
        mvc.perform(as(post(base + next + "/repeat-previous"), coach)).andExpect(status().isBadRequest());
        // Nothing before an empty week: nothing to repeat.
        mvc.perform(as(post(base + next.plusWeeks(2) + "/repeat-previous"), coach)).andExpect(status().isBadRequest());
        mvc.perform(as(post(base + next.plusWeeks(1) + "/repeat-previous"), coach()))
                .andExpect(status().isNotFound());
    }

    @Test
    void undoingTheEditsOfAPublishedWeekLeavesItPublishedUnlessTheAthleteNoLongerHasIt() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        String week = PROGRAM.replace("\"weeks\":2", "\"weeks\":1");
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String path = "/api/coach/clients/" + link + "/weeks/" + monday;
        String content = "{\"expectedVersion\":%d,\"content\":{\"program\":%s,\"privateNotes\":\"%s\",\"intent\":\"BUILD\",\"decision\":\"\"}}";
        String edited = week.replace("\"sets\":4", "\"sets\":5");
        mvc.perform(as(put(path), coach).contentType("application/json").content(content.formatted(0, week, "")))
                .andExpect(status().isOk());
        mvc.perform(as(post(path + "/publish"), coach).contentType("application/json").content("{\"expectedVersion\":1}"))
                .andExpect(status().isOk());
        mvc.perform(as(put(path), coach).contentType("application/json").content(content.formatted(1, edited, "")))
                .andExpect(jsonPath("$.version").value(2)).andExpect(jsonPath("$.publishedVersion").value(1));
        mvc.perform(as(put(path), coach).contentType("application/json").content(content.formatted(2, week, "")))
                .andExpect(jsonPath("$.version").value(3)).andExpect(jsonPath("$.publishedVersion").value(3));
        // Written for the coach alone: the athlete has the same.
        mvc.perform(as(put(path), coach).contentType("application/json").content(content.formatted(3, week, "otra")))
                .andExpect(jsonPath("$.version").value(4)).andExpect(jsonPath("$.publishedVersion").value(4))
                .andExpect(jsonPath("$.content.privateNotes").value("otra"));

        // Asked for the effort another way since: what the athlete has is not what publishing would give now.
        jdbc.update("UPDATE coach_clients SET coaching_setup = COALESCE(coaching_setup, '{}'::jsonb) || '{\"effortMethod\":\"NONE\"}'::jsonb WHERE id = ?::uuid", link);
        mvc.perform(as(put(path), coach).contentType("application/json").content(content.formatted(4, week, "")))
                .andExpect(jsonPath("$.version").value(5)).andExpect(jsonPath("$.publishedVersion").value(4));

        // The published copy ended: the same content is no longer in the athlete's hands.
        jdbc.update("UPDATE coach_week_plans SET published_version = NULL, assignment_id = NULL WHERE link_id = ?::uuid", link);
        mvc.perform(as(put(path), coach).contentType("application/json").content(content.formatted(5, week, "")))
                .andExpect(jsonPath("$.version").value(6)).andExpect(jsonPath("$.publishedVersion").doesNotExist());
    }

    @Test
    void theWholeChainOfRepeatedWeeksFollowsTheFirstAndTwoThatRepeatEachOtherEnd() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String base = "/api/coach/clients/" + link;
        saveWeek(coach, base, monday, 0, "Uno");
        repeatWeek(coach, base, monday, monday.plusWeeks(1));
        repeatWeek(coach, base, monday.plusWeeks(1), monday.plusWeeks(2));
        mvc.perform(as(post(base + "/weeks/" + monday.plusWeeks(2) + "/publish"), coach).contentType("application/json")
                .content("{\"expectedVersion\":1}")).andExpect(status().isOk());

        saveWeek(coach, base, monday, 1, "Dos");
        assertThat(weekNames(coach, base, monday)).containsExactly("Dos", "Dos", "Dos");
        // What the athlete already has waits to be published, as with any other change.
        mvc.perform(as(get(base + "/weeks/" + monday.plusWeeks(2)), coach))
                .andExpect(jsonPath("$.version").value(2)).andExpect(jsonPath("$.publishedVersion").value(1));

        // Repeating onto a week moves the ones that repeat it too.
        saveWeek(coach, base, monday.plusWeeks(5), 0, "Tres");
        repeatWeek(coach, base, monday.plusWeeks(5), monday.plusWeeks(1));
        assertThat(weekNames(coach, base, monday)).containsExactly("Dos", "Tres", "Tres");

        // The second repeats the third and the third the second.
        repeatWeek(coach, base, monday.plusWeeks(2), monday.plusWeeks(1));
        mvc.perform(as(put(base + "/weeks/" + monday.plusWeeks(1)), coach).contentType("application/json")
                .content(weekBody(4, "Tres").replace("BUILD", "DELOAD"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(5));
        assertThat(weekNames(coach, base, monday)).containsExactly("Dos", "Tres", "Tres");
        for (int seen : new int[]{4, 5})
            mvc.perform(as(post(base + "/block/repeat"), coach).contentType("application/json")
                            .content("{\"source\":\"%s\",\"targets\":[\"%s\"],\"expectedVersions\":{\"%s\":%d}}"
                                    .formatted(monday, monday.plusWeeks(1), monday.plusWeeks(1), seen)))
                    .andExpect(seen == 5 ? status().isOk() : status().isConflict());
    }

    @Test
    void emptyingARepeatedWeekLeavesTheOnesThatFollowedItAsTheyWere() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String base = "/api/coach/clients/" + link;
        saveWeek(coach, base, monday, 0, "Uno");
        repeatWeek(coach, base, monday, monday.plusWeeks(1));
        repeatWeek(coach, base, monday.plusWeeks(1), monday.plusWeeks(2));

        mvc.perform(as(put(base + "/weeks/" + monday), coach).contentType("application/json").content(
                "{\"expectedVersion\":1,\"content\":{\"program\":{\"name\":\"Uno\",\"status\":\"DRAFT\",\"weeks\":1,\"days\":[]},"
                        + "\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}")).andExpect(status().isOk());

        mvc.perform(as(get(base + "/weeks/" + monday.plusWeeks(1)), coach))
                .andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.linkedFrom").doesNotExist())
                .andExpect(jsonPath("$.content.program.days[0].name").value("Uno"));
        // The third still repeats the second, which keeps its sessions.
        mvc.perform(as(get(base + "/weeks/" + monday.plusWeeks(2)), coach))
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.linkedFrom").value(monday.plusWeeks(1).toString()))
                .andExpect(jsonPath("$.content.program.days[0].name").value("Uno"));
    }

    @Test
    void takingBackAPublishedWeekKeepsWhatTheAthleteTrainedInIt() throws Exception {
        String coach = coach(); String client = user(); String link = accept(client, invite(coach), EDIT);
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY));
        String path = "/api/coach/clients/" + link + "/weeks/" + monday;
        saveWeek(coach, "/api/coach/clients/" + link, monday, 0, "Uno");
        String assignment = json.readTree(mvc.perform(as(post(path + "/publish"), coach).contentType("application/json")
                        .content("{\"expectedVersion\":1}")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).get("assignmentId").asString();
        String dayId = jdbc.queryForObject("""
                SELECT d.id::text FROM program_days d JOIN program_assignments a ON a.program_id = d.program_id
                WHERE a.id = ?::uuid AND d.day_index = ?
                """, String.class, assignment, LocalDate.now().getDayOfWeek().getValue());
        long now = System.currentTimeMillis();
        mvc.perform(as(post("/api/workouts"), client).contentType("application/json").content("""
                {"name":"Uno","startedAt":%d,"finishedAt":%d,"exercises":[],"programDayId":"%s"}
                """.formatted(now - 1000, now, dayId))).andExpect(status().isOk());

        mvc.perform(as(put(path), coach).contentType("application/json").content(
                "{\"expectedVersion\":1,\"content\":{\"program\":{\"name\":\"Uno\",\"status\":\"DRAFT\",\"weeks\":1,\"days\":[]},"
                        + "\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}")).andExpect(status().isOk());
        mvc.perform(as(post("/api/coach/clients/{link}/programs/{id}/end", link, assignment), coach))
                .andExpect(status().is2xxSuccessful());

        mvc.perform(as(get(path), coach)).andExpect(jsonPath("$.publishedVersion").doesNotExist())
                .andExpect(jsonPath("$.assignmentId").doesNotExist());
        String today = mvc.perform(as(get("/api/coaching/today").param("date", LocalDate.now().toString()), client))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(today).doesNotContain(assignment);
        mvc.perform(as(get("/api/workouts/recent").param("since", "0"), client)).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workouts WHERE program_day_id = ?::uuid", Integer.class, dayId)).isEqualTo(1);
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/sessions", link, assignment), coach))
                .andExpect(status().isOk());
    }

    private static String weekBody(int version, String name) {
        return "{\"expectedVersion\":" + version + ",\"content\":{\"program\":" + everyDay(name)
                + ",\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}";
    }

    private void saveWeek(String coach, String base, LocalDate week, int version, String name) throws Exception {
        mvc.perform(as(put(base + "/weeks/" + week), coach).contentType("application/json").content(weekBody(version, name)))
                .andExpect(status().isOk());
    }

    private void repeatWeek(String coach, String base, LocalDate source, LocalDate target) throws Exception {
        mvc.perform(as(post(base + "/block/repeat"), coach).contentType("application/json")
                .content("{\"source\":\"" + source + "\",\"targets\":[\"" + target + "\"]}")).andExpect(status().isOk());
    }

    /** The name of the first session of three weeks in a row. */
    private List<String> weekNames(String coach, String base, LocalDate from) throws Exception {
        List<String> names = new java.util.ArrayList<>();
        for (int i = 0; i < 3; i++)
            names.add(json.readTree(mvc.perform(as(get(base + "/weeks/" + from.plusWeeks(i)), coach)).andReturn()
                    .getResponse().getContentAsString()).get("content").get("program").get("days").get(0).get("name").asString());
        return names;
    }

    private static String everyDay(String name) {
        return java.util.stream.IntStream.rangeClosed(1, 7).mapToObj(day -> """
                {"week":1,"dayIndex":%d,"name":"%s","exercises":[{"exerciseId":"bench-press","exerciseName":"Press banca","sets":3,"repsMin":5}]}
                """.formatted(day, name)).collect(java.util.stream.Collectors.joining(",", "{\"name\":\"" + name
                + "\",\"status\":\"READY\",\"weeks\":1,\"days\":[", "]}"));
    }

    @Test
    void repeatingOntoTheWeekUnderWayKeepsTheDaysAlreadyGoneAsTheAthleteHadThem() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        LocalDate today = com.ascension.util.AppClock.today();
        LocalDate monday = today.with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY));
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json")
                .content(everyDay("Antes"))).andReturn().getResponse().getContentAsString()).get("id").asString();
        String assignment = assign(coach, link, program).get("id").asString();
        jdbc.update("UPDATE program_assignments SET start_date = ? WHERE id = ?::uuid", monday, assignment);
        mvc.perform(as(put("/api/coach/clients/" + link + "/weeks/" + monday.plusWeeks(1)), coach).contentType("application/json")
                .content("{\"expectedVersion\":0,\"content\":{\"program\":" + everyDay("Nuevo")
                        + ",\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}")).andExpect(status().isOk());
        jdbc.update("UPDATE coach_week_plans SET week_start = ? WHERE link_id = ?::uuid", monday.minusWeeks(1), link);

        JsonNode days = json.readTree(mvc.perform(as(post("/api/coach/clients/" + link + "/weeks/" + monday + "/repeat-previous"), coach))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("content").get("program").get("days");
        assertThat(days.size()).isEqualTo(7);
        for (JsonNode day : days)
            assertThat(day.get("name").asString()).isEqualTo(day.get("dayIndex").asInt() < today.getDayOfWeek().getValue() ? "Antes" : "Nuevo");
    }

    @Test
    void anOwnExerciseCarriesItsMeasureAndItsNewNameReachesWhatIsPlanned() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        JsonNode made = json.readTree(mvc.perform(as(post("/api/workouts/custom-exercises"), coach).contentType("application/json")
                .content("{\"name\":\"Aro\",\"muscle\":\"abdominales\",\"equipment\":\"otro\",\"measure\":\"SECONDS\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.measure").doesNotExist()).andReturn().getResponse().getContentAsString());
        String id = made.get("id").asString();
        assertThat(id).startsWith("s-");
        String week = PROGRAM.replace("\"weeks\":2", "\"weeks\":1").replace("bench-press", id).replace("Press banca", "Aro");
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String path = "/api/coach/clients/" + link + "/weeks/" + monday;
        mvc.perform(as(put(path), coach).contentType("application/json").content("{\"expectedVersion\":0,\"content\":{\"program\":" + week
                + ",\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}")).andExpect(status().isOk());
        mvc.perform(as(get("/api/workouts/custom-exercises/{id}/uses", id), coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.weeks").value(1)).andExpect(jsonPath("$.templates").value(0));
        mvc.perform(as(get("/api/workouts/custom-exercises/{id}/uses", id), coach())).andExpect(status().isNotFound());
        mvc.perform(as(put("/api/workouts/custom-exercises/{id}", id), coach).contentType("application/json")
                .content("{\"name\":\"Aro alto\",\"muscle\":\"abdominales\",\"equipment\":\"otro\"}")).andExpect(status().isOk());
        mvc.perform(as(get(path), coach)).andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.content.program.days[0].exercises[0].exerciseName").value("Aro alto"));
    }

    @Test
    void theAthleteReadsTheCoachExercisesTheyWereGivenAndNoOther() throws Exception {
        String coach = coach(); String athlete = user(); String link = accept(athlete, invite(coach), EDIT);
        String body = "{\"name\":\"%s\",\"muscle\":\"pecho\",\"equipment\":\"barra\"}";
        String given = json.readTree(mvc.perform(as(post("/api/workouts/custom-exercises"), coach).contentType("application/json")
                .content(body.formatted("Press Larsen"))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("id").asString();
        mvc.perform(as(post("/api/workouts/custom-exercises"), coach).contentType("application/json")
                .content(body.formatted("Solo del entrenador"))).andExpect(status().isOk());
        mvc.perform(as(get("/api/workouts/given-exercises"), athlete)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json")
                .content(PROGRAM.replace("bench-press", given))).andReturn().getResponse().getContentAsString()).get("id").asString();
        assign(coach, link, program);
        mvc.perform(as(get("/api/workouts/given-exercises"), athlete)).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].name").value("Press Larsen"))
                .andExpect(jsonPath("$[0].muscle").value("pecho")).andExpect(jsonPath("$[0].userEmail").doesNotExist());
        mvc.perform(as(get("/api/workouts/given-exercises"), user())).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(as(get("/api/workouts/given-exercises"), coach)).andExpect(jsonPath("$.length()").value(0));

        // Deleted by the coach, what was done with it keeps its name; the catalogue is still left out.
        assign(coach, link, json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json")
                .content(PROGRAM)).andReturn().getResponse().getContentAsString()).get("id").asString());
        String prescribed = jdbc.queryForObject("SELECT MAX(exercise_name) FROM program_exercises WHERE exercise_id = ?", String.class, given);
        mvc.perform(as(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/workouts/custom-exercises/{id}", given), coach))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/workouts/given-exercises"), athlete)).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(given)).andExpect(jsonPath("$[0].name").value(prescribed));
        mvc.perform(as(get("/api/workouts/given-exercises"), user())).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void theCoachReadsTheNamesOfTheirOwnExercisesInWhatTheAthleteDidAndNoOtherCoachs() throws Exception {
        String coach = coach(); String other = coach(); String athlete = user();
        String link = accept(athlete, invite(coach), EDIT); String otherLink = accept(athlete, invite(other), EDIT);
        String mine = given(coach, link, "Press Larsen"); String theirs = given(other, otherLink, "Remo del otro");
        String gone = given(coach, link, "Press Banco"); String goneToo = given(other, otherLink, "Borrado del otro");
        for (String[] deleted : new String[][]{{coach, gone}, {other, goneToo}})
            mvc.perform(as(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/workouts/custom-exercises/{id}", deleted[1]), deleted[0]))
                    .andExpect(status().isNoContent());
        // The athlete's own list has none of them: with it alone the coach reads «Ejercicio».
        mvc.perform(as(get("/api/coach/clients/{link}/workouts/custom-exercises", link), coach)).andExpect(jsonPath("$.length()").value(0));
        String path = "/api/coach/clients/{link}/workouts/given-exercises";
        mvc.perform(as(get(path, link), coach)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].id").value(gone)).andExpect(jsonPath("$[0].name").value("Press Banco"))
                .andExpect(jsonPath("$[1].id").value(mine)).andExpect(jsonPath("$[1].name").value("Press Larsen"))
                .andExpect(jsonPath("$[1].muscle").value("pecho")).andExpect(jsonPath("$[1].userEmail").doesNotExist());
        mvc.perform(as(get(path, otherLink), other)).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[1].id").value(theirs));

        mvc.perform(as(get(path, link), other)).andExpect(status().isNotFound());
        mvc.perform(as(patch("/api/coaching/coaches/{id}", link).contentType("application/json").content(EDIT_WITHOUT_VIEW), athlete))
                .andExpect(status().isNoContent());
        mvc.perform(as(get(path, link), coach)).andExpect(status().isForbidden());
        jdbc.update("UPDATE coach_clients SET status = 'ENDED', ended_at = now() WHERE id = ?::uuid", otherLink);
        mvc.perform(as(get(path, otherLink), other)).andExpect(status().is4xxClientError());
    }

    /** An exercise of the coach, prescribed to the athlete under its name. */
    private String given(String coach, String link, String name) throws Exception {
        String id = json.readTree(mvc.perform(as(post("/api/workouts/custom-exercises"), coach).contentType("application/json")
                .content("{\"name\":\"%s\",\"muscle\":\"pecho\",\"equipment\":\"barra\"}".formatted(name))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).get("id").asString();
        assign(coach, link, json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json")
                .content(PROGRAM.replace("bench-press", id).replace("Press banca", name))).andReturn().getResponse().getContentAsString()).get("id").asString());
        return id;
    }

    @Test
    void anAthleteTrainedWithoutAnEffortTargetGetsNoRpeOrRir() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        jdbc.update("UPDATE coach_clients SET coaching_setup = COALESCE(coaching_setup, '{}'::jsonb) || '{\"effortMethod\":\"NONE\"}'::jsonb WHERE id = ?::uuid", link);
        String withEffort = PROGRAM.replace("\"sets\":4", """
                "sets":1,"targetRpe":8,"prescription":{"load":null,"sets":[{"kind":"WORK","reps":5,"rpe":8,"load":null}]}
                """);
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json").content(withEffort))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        String assignment = assign(coach, link, program).get("id").asString();
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, assignment), coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].exercises[0].targetRpe").doesNotExist())
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].rpe").doesNotExist())
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].reps").value(5));
    }

    @Test
    void aTemplateArrivesInTheEffortScaleItsAthleteTrainsWith() throws Exception {
        String coach = coach(); String link = accept(user(), invite(coach), EDIT);
        jdbc.update("UPDATE coach_clients SET coaching_setup = COALESCE(coaching_setup, '{}'::jsonb) || '{\"effortMethod\":\"RIR\"}'::jsonb WHERE id = ?::uuid", link);
        String inRpe = PROGRAM.replace("\"sets\":4", """
                "sets":1,"targetRpe":8.5,"prescription":{"load":null,"sets":[{"kind":"WORK","reps":5,"rpe":8.5,"load":null}]}
                """);
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json").content(inRpe))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        String assignment = assign(coach, link, program).get("id").asString();
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, assignment), coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].exercises[0].targetRpe").doesNotExist())
                .andExpect(jsonPath("$.days[0].exercises[0].targetRir").value(2))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].rpe").doesNotExist())
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].rir").value(1.5));
        mvc.perform(as(get("/api/coach/programs/{id}", program), coach))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].rpe").value(8.5));
    }

    @Test
    void aNewTrainingMaxCanRefreshThePublishedPercentageWeeksOnRequest() throws Exception {
        String coach = coach(); String client = user(); String link = accept(client, invite(coach), EDIT);
        String profile = """
                {"expectedVersion":%d,"profile":{"enabled":true,"equipment":"CLASSIC","federation":"",
                "trainingMax":{"squat":150,"bench":%d,"deadlift":180},"marks":[],"notes":""}}
                """;
        String powerlifting = "/api/coach/clients/" + link + "/powerlifting";
        mvc.perform(as(put(powerlifting), coach).contentType("application/json").content(profile.formatted(0, 100)))
                .andExpect(status().isOk());
        String percent = PROGRAM.replace("\"weeks\":2", "\"weeks\":1").replace("\"sets\":4", """
                "sets":1,"prescription":{"load":null,"sets":[{"kind":"TOP","reps":3,"rpe":8,
                "load":{"mode":"PERCENT_TM","amount":80,"unit":"TOTAL","lift":"bench","increment":2.5}}]}
                """);
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String base = "/api/coach/clients/" + link;
        String week = base + "/weeks/" + monday;
        String content = "{\"expectedVersion\":%d,\"content\":{\"program\":%s,\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}";
        mvc.perform(as(put(week), coach).contentType("application/json").content(content.formatted(0, percent)))
                .andExpect(status().isOk());
        String kilos = "$.content.program.days[0].exercises[0].prescription.sets[0].load.resolvedKg";
        mvc.perform(as(get(week), coach)).andExpect(jsonPath(kilos).doesNotExist());
        mvc.perform(as(post(week + "/publish"), coach).contentType("application/json").content("{\"expectedVersion\":1}"))
                .andExpect(status().isOk()).andExpect(jsonPath(kilos).value(80));
        String outdated = base + "/block/outdated-loads";
        mvc.perform(as(get(outdated), coach)).andExpect(jsonPath("$.weeks.length()").value(0))
                .andExpect(jsonPath("$.programs.length()").value(0));

        mvc.perform(as(put(powerlifting), coach).contentType("application/json").content(profile.formatted(1, 120)))
                .andExpect(status().isOk());
        mvc.perform(as(get(outdated), coach)).andExpect(jsonPath("$.weeks.length()").value(1))
                .andExpect(jsonPath("$.weeks[0]").value(monday.toString())).andExpect(jsonPath("$.programs.length()").value(0));
        // The coach reads the kilos the athlete has, on its own and in the block, not the ones of the new maximum.
        mvc.perform(as(get(week), coach)).andExpect(jsonPath(kilos).value(80));
        mvc.perform(as(get(base + "/block?from=" + monday + "&weeks=2"), coach))
                .andExpect(jsonPath(kilos.replace("$.", "$.weeks[0].")).value(80));
        String before = json.readTree(mvc.perform(as(get(week), coach)).andReturn().getResponse().getContentAsString())
                .get("assignmentId").asString();
        String plan = "/api/coach/clients/" + link + "/programs/%s/plan";
        mvc.perform(as(get(plan.formatted(before)), coach))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].load.resolvedKg").value(80));
        mvc.perform(as(post(base + "/block/refresh-loads"), client)).andExpect(status().isNotFound());
        mvc.perform(as(post(base + "/block/refresh-loads"), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.weeks[0]").value(monday.toString()));
        mvc.perform(as(get(outdated), coach)).andExpect(jsonPath("$.weeks.length()").value(0));
        String after = json.readTree(mvc.perform(as(get(week), coach)).andReturn().getResponse().getContentAsString())
                .get("assignmentId").asString();
        mvc.perform(as(get(plan.formatted(after)), coach))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].load.resolvedKg").value(95))
                .andExpect(jsonPath("$.days[0].exercises[0].prescription.sets[0].load.referenceKg").value(120));
        // Still published after the refresh: the athlete keeps the week and the coach sees it as such.
        mvc.perform(as(get(week), coach)).andExpect(jsonPath("$.publishedVersion").value(1)).andExpect(jsonPath(kilos).value(95));

        // A week with edits not yet published is not refreshed: publishing it already uses the new maximum.
        mvc.perform(as(put(week), coach).contentType("application/json").content(content.formatted(1, percent.replace("\"rpe\":8", "\"rpe\":7"))))
                .andExpect(status().isOk()).andExpect(jsonPath(kilos).doesNotExist());

        // Undone, it is the published one again, with the kilos the athlete has even if the maximum moved meanwhile.
        mvc.perform(as(put(week), coach).contentType("application/json").content(content.formatted(2, percent)))
                .andExpect(jsonPath("$.publishedVersion").value(3));
        mvc.perform(as(put(week), coach).contentType("application/json").content(content.formatted(3, percent.replace("\"rpe\":8", "\"rpe\":7"))))
                .andExpect(jsonPath("$.publishedVersion").value(3));
        mvc.perform(as(put(powerlifting), coach).contentType("application/json").content(profile.formatted(2, 130)))
                .andExpect(status().isOk());
        mvc.perform(as(put(week), coach).contentType("application/json").content(content.formatted(4, percent)))
                .andExpect(jsonPath("$.version").value(5)).andExpect(jsonPath("$.publishedVersion").value(5))
                .andExpect(jsonPath(kilos).value(95));
        mvc.perform(as(put(week), coach).contentType("application/json")
                .content(content.formatted(5, percent).replace("\"privateNotes\":\"\"", "\"privateNotes\":\"Rodilla\"")))
                .andExpect(jsonPath("$.publishedVersion").value(6)).andExpect(jsonPath(kilos).value(95));
        mvc.perform(as(get(outdated), coach)).andExpect(jsonPath("$.weeks.length()").value(1));
    }

    @Test
    void refreshingTheKilosOfARunningProgramLeavesWhatIsAlreadyTrained() throws Exception {
        String coach = coach(); String client = user(); String link = accept(client, invite(coach), EDIT);
        String base = "/api/coach/clients/" + link;
        String profile = """
                {"expectedVersion":%d,"profile":{"enabled":true,"equipment":"CLASSIC","federation":"",
                "trainingMax":{"squat":null,"bench":%d,"deadlift":null},"marks":[],"notes":""}}
                """;
        mvc.perform(as(put(base + "/powerlifting"), coach).contentType("application/json").content(profile.formatted(0, 100)))
                .andExpect(status().isOk());
        LocalDate today = LocalDate.now();
        int weekday = today.getDayOfWeek().getValue();
        String day = """
                {"week":%d,"dayIndex":%d,"name":"Banca","notes":null,"exercises":[{"exerciseId":"base-bench","sets":1,
                "prescription":{"load":{"mode":"PERCENT_TM","amount":80,"unit":"TOTAL","lift":"bench","increment":2.5},"sets":null}}]}
                """;
        String program = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach).contentType("application/json")
                .content("{\"name\":\"Fuerza en porcentajes\",\"notes\":null,\"weeks\":3,\"status\":\"READY\",\"days\":["
                        + day.formatted(1, weekday) + "," + day.formatted(2, weekday) + "," + day.formatted(3, weekday) + "]}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        String assignment = json.readTree(mvc.perform(as(post(base + "/programs"), coach).contentType("application/json")
                .content("{\"programId\":\"%s\",\"startDate\":\"%s\"}".formatted(program, today.minusWeeks(1))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        String session = json.readTree(mvc.perform(as(get("/api/coaching/today?date=" + today), client))
                .andReturn().getResponse().getContentAsString()).get(0).get("day").get("id").asString();
        long now = System.currentTimeMillis();
        mvc.perform(as(post("/api/workouts"), client).contentType("application/json").content("""
                {"name":"Banca","startedAt":%d,"finishedAt":%d,"exercises":[],"programDayId":"%s"}
                """.formatted(now - 1000, now, session))).andExpect(status().is2xxSuccessful());

        mvc.perform(as(put(base + "/powerlifting"), coach).contentType("application/json").content(profile.formatted(1, 120)))
                .andExpect(status().isOk());
        String next = today.with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY)).plusWeeks(1).toString();
        mvc.perform(as(get(base + "/block/outdated-loads"), client)).andExpect(status().isNotFound());
        mvc.perform(as(get(base + "/block/outdated-loads"), coach)).andExpect(jsonPath("$.weeks.length()").value(0))
                .andExpect(jsonPath("$.programs[0].name").value("Fuerza en porcentajes"))
                .andExpect(jsonPath("$.programs[0].weeks.length()").value(1))
                .andExpect(jsonPath("$.programs[0].weeks[0]").value(next));
        mvc.perform(as(post(base + "/block/refresh-loads"), coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.programs[0].weeks[0]").value(next));
        // Same assignment, same days: last week's and today's, done, stay at 80 % of 100 kg.
        String kilos = "$.days[%d].exercises[0].prescription.load.resolvedKg";
        mvc.perform(as(get(base + "/programs/" + assignment + "/plan"), coach))
                .andExpect(jsonPath(kilos.formatted(0)).value(80)).andExpect(jsonPath(kilos.formatted(1)).value(80))
                .andExpect(jsonPath(kilos.formatted(2)).value(95));
        mvc.perform(as(get("/api/coaching/today?date=" + today), client)).andExpect(jsonPath("$[0].completedWorkoutId").exists());
        mvc.perform(as(get(base + "/block/outdated-loads"), coach)).andExpect(jsonPath("$.programs.length()").value(0));
    }

    @Test
    void draftsAndStalePreviewsCannotReplaceAnActiveAssignment() throws Exception {
        String coach = coach();
        String link = accept(user(), invite(coach), EDIT);
        String program = createProgram(coach);
        String active = assign(coach, link, program).get("id").asString();
        String version = json.readTree(mvc.perform(as(get("/api/coach/programs/{id}", program), coach))
                .andReturn().getResponse().getContentAsString()).get("updatedAt").asString();
        mvc.perform(as(put("/api/coach/programs/{id}", program), coach).contentType("application/json")
                .content(PROGRAM.replace("READY", "DRAFT"))).andExpect(status().isOk());
        mvc.perform(assignRequest(coach, link, program)).andExpect(status().isBadRequest());
        mvc.perform(as(put("/api/coach/programs/{id}", program), coach).contentType("application/json")
                .content(PROGRAM)).andExpect(status().isOk());
        mvc.perform(as(post("/api/coach/clients/{link}/programs", link), coach).contentType("application/json")
                .content("""
                        {"programId":"%s","startDate":"%s","programUpdatedAt":"%s"}
                        """.formatted(program, LocalDate.now(), version)))
                .andExpect(status().isConflict());
        mvc.perform(as(get("/api/coach/clients/{link}/programs", link), coach))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(active))
                .andExpect(jsonPath("$[0].status").value("ACTIVE"));
    }

    @Test
    void assignsACopyOwnedByTheClientThatOutlivesTheOriginal() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), EDIT);
        String programId = createProgram(coach);

        mvc.perform(as(get("/api/coach/clients"), coach))
                .andExpect(jsonPath("$[0].permissions.editTraining").value(true));

        JsonNode assignment = assign(coach, linkId, programId);
        String copyId = assignment.get("programId").asString();
        assertThat(copyId).isNotEqualTo(programId);
        assertThat(assignment.get("sourceProgramId").asString()).isEqualTo(programId);
        assertThat(assignment.get("status").asString()).isEqualTo("ACTIVE");
        assertThat(assignment.get("programName").asString()).isEqualTo("Fuerza");

        assertThat(jdbc.queryForObject("""
                SELECT u.email FROM programs p JOIN users u ON u.id = p.owner_user_id
                WHERE p.id = ?::uuid AND NOT p.is_library
                """, String.class, copyId)).isEqualTo(client);
        // The copy never shows up in the coach's library.
        mvc.perform(as(get("/api/coach/programs"), coach)).andExpect(jsonPath("$.length()").value(1));

        mvc.perform(as(put("/api/coach/programs/{id}", programId), coach).contentType("application/json")
                .content(PROGRAM.replace("Fuerza", "Otro"))).andExpect(status().isOk());
        mvc.perform(as(delete("/api/coach/programs/{id}", programId), coach)).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT name FROM programs WHERE id = ?::uuid", String.class, copyId))
                .isEqualTo("Fuerza");
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM program_exercises e JOIN program_days d ON d.id = e.program_day_id
                WHERE d.program_id = ?::uuid
                """, Integer.class, copyId)).isEqualTo(1);
        mvc.perform(as(get("/api/coach/clients/{linkId}/programs", linkId), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].sourceProgramId").doesNotExist());
    }

    @Test
    void aNewAssignmentEndsTheActiveOne() throws Exception {
        String coach = coach();
        String linkId = accept(user(), invite(coach), EDIT);
        String first = assign(coach, linkId, createProgram(coach)).get("id").asString();
        String second = assign(coach, linkId, createProgram(coach)).get("id").asString();

        mvc.perform(as(get("/api/coach/clients/{linkId}/programs", linkId), coach))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].id").value(second))
                .andExpect(jsonPath("$[0].status").value("ACTIVE"))
                .andExpect(jsonPath("$[1].status").value("ENDED"))
                .andExpect(jsonPath("$[1].endedAt").exists());

        mvc.perform(as(post("/api/coach/clients/{linkId}/programs/{id}/end", linkId, first), coach))
                .andExpect(status().isNotFound());
        mvc.perform(as(post("/api/coach/clients/{linkId}/programs/{id}/end", linkId, second), coach))
                .andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM program_assignments WHERE coach_link_id = ?::uuid"
                + " AND status = 'ACTIVE'", Integer.class, linkId)).isZero();
    }

    @Test
    void assigningNeedsTheEditConsentAndViewingNeedsTraining() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), VIEW);
        String programId = createProgram(coach);

        mvc.perform(assignRequest(coach, linkId, programId)).andExpect(status().isForbidden());
        mvc.perform(as(get("/api/coach/clients/{linkId}/programs", linkId), coach)).andExpect(status().isOk());

        mvc.perform(as(patch("/api/coaching/coaches/{linkId}", linkId), client).contentType("application/json")
                .content(EDIT)).andExpect(status().isNoContent());
        mvc.perform(assignRequest(coach, linkId, programId)).andExpect(status().isCreated());

        // Edit without view is never stored: the client cannot grant prescribing on hidden training.
        mvc.perform(as(patch("/api/coaching/coaches/{linkId}", linkId), client).contentType("application/json")
                .content(EDIT_WITHOUT_VIEW)).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT can_edit_training FROM coach_clients WHERE id = ?::uuid",
                Boolean.class, linkId)).isFalse();
        mvc.perform(assignRequest(coach, linkId, programId)).andExpect(status().isForbidden());
        mvc.perform(as(get("/api/coach/clients/{linkId}/programs", linkId), coach)).andExpect(status().isForbidden());

        String other = accept(user(), invite(coach), EDIT_WITHOUT_VIEW);
        assertThat(jdbc.queryForObject("SELECT can_edit_training FROM coach_clients WHERE id = ?::uuid",
                Boolean.class, other)).isFalse();
    }

    @Test
    void foreignLinksProgramsAndEndedLinksAreNotFound() throws Exception {
        String coach = coach();
        String otherCoach = coach();
        String linkId = accept(user(), invite(coach), EDIT);
        String foreignProgram = createProgram(otherCoach);
        String programId = createProgram(coach);

        mvc.perform(assignRequest(otherCoach, linkId, foreignProgram)).andExpect(status().isNotFound());
        mvc.perform(as(get("/api/coach/clients/{linkId}/programs", linkId), otherCoach))
                .andExpect(status().isNotFound());
        mvc.perform(assignRequest(coach, linkId, foreignProgram)).andExpect(status().isNotFound());
        String assignmentId = assign(coach, linkId, programId).get("id").asString();
        mvc.perform(as(post("/api/coach/clients/{linkId}/programs/{id}/end", linkId, assignmentId), otherCoach))
                .andExpect(status().isNotFound());

        // A program already copied to a client cannot be assigned again as if it were the coach's.
        String copyId = jdbc.queryForObject("SELECT program_id FROM program_assignments WHERE id = ?::uuid",
                UUID.class, assignmentId).toString();
        mvc.perform(assignRequest(coach, linkId, copyId)).andExpect(status().isNotFound());

        mvc.perform(as(post("/api/coach/clients/{linkId}/end", linkId), coach)).andExpect(status().isNoContent());
        mvc.perform(assignRequest(coach, linkId, programId)).andExpect(status().isNotFound());
        // Ending the link leaves the client's copy and the record in place.
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM programs WHERE id = ?::uuid", Integer.class, copyId))
                .isEqualTo(1);
    }

    @Test
    void rejectsStartDatesTooFarAndMissingFields() throws Exception {
        String coach = coach();
        String linkId = accept(user(), invite(coach), EDIT);
        String programId = createProgram(coach);
        String[] invalid = {
                "{\"programId\":\"" + programId + "\",\"startDate\":\"" + LocalDate.now().plusYears(2) + "\"}",
                "{\"programId\":\"" + programId + "\",\"startDate\":\"" + LocalDate.now().minusYears(2) + "\"}",
                "{\"programId\":\"" + programId + "\"}",
                "{\"startDate\":\"" + LocalDate.now() + "\"}"
        };
        for (String body : invalid) {
            mvc.perform(as(post("/api/coach/clients/{linkId}/programs", linkId), coach)
                    .contentType("application/json").content(body)).andExpect(status().isBadRequest());
        }
    }

    @Test
    void oldCopiesNeverStopACoachFromPublishing() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), EDIT);
        String programId = createProgram(coach);
        jdbc.update("""
                INSERT INTO programs (owner_user_id, name, weeks, is_library)
                SELECT id, 'Semana', 1, false FROM users, generate_series(1, 200) WHERE email = ?
                """, client);
        mvc.perform(assignRequest(coach, linkId, programId)).andExpect(status().isBadRequest());

        jdbc.update("""
                UPDATE programs SET created_at = now() - INTERVAL '31 days'
                WHERE owner_user_id = (SELECT id FROM users WHERE email = ?)
                """, client);
        assign(coach, linkId, programId);
    }

    @Test
    void exportShowsBothSidesAndDeletingTheClientRemovesTheCopy() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), EDIT);
        String copyId = assign(coach, linkId, createProgram(coach)).get("programId").asString();

        mvc.perform(as(get("/api/user/export"), client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.coaching.programAssignments[0].role").value("CLIENT"))
                .andExpect(jsonPath("$.coaching.programAssignments[0].other.email").value(coach))
                .andExpect(jsonPath("$.coaching.programAssignments[0].programName").value("Fuerza"));
        mvc.perform(as(get("/api/user/export"), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.coaching.programAssignments[0].role").value("COACH"))
                .andExpect(jsonPath("$.coaching.programAssignments[0].other.email").value(client));

        accountDeletion.wipeAccountData(client);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM programs WHERE id = ?::uuid", Integer.class, copyId))
                .isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM program_assignments WHERE program_id = ?::uuid",
                Integer.class, copyId)).isZero();
    }

    @Test
    void adaptationPublishesANewCopyAndPreservesLibraryAndRecordedWorkouts() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        String library = createProgram(coach);
        JsonNode original = assign(coach, link, library);
        String assignmentId = original.get("id").asString();
        String copyId = original.get("programId").asString();
        String dayId = jdbc.queryForObject("SELECT id::text FROM program_days WHERE program_id = ?::uuid LIMIT 1",
                String.class, copyId);
        mvc.perform(as(post("/api/workouts"), client).contentType("application/json").content("""
                {"name":"Torso","startedAt":1000,"finishedAt":2000,"exercises":[],"programDayId":"%s"}
                """.formatted(dayId))).andExpect(status().isOk());

        JsonNode adapted = json.readTree(mvc.perform(adaptRequest(coach, link, assignmentId,
                        PROGRAM.replace("Fuerza", "Fuerza adaptada").replace("\"sets\":4", "\"sets\":3"), LocalDate.now()))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        assertThat(adapted.get("programId").asString()).isNotEqualTo(copyId);
        assertThat(adapted.get("sourceProgramId").asString()).isEqualTo(library);
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, assignmentId), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Fuerza"))
                .andExpect(jsonPath("$.days[0].exercises[0].sets").value(4));
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, adapted.get("id").asString()), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Fuerza adaptada"))
                .andExpect(jsonPath("$.days[0].exercises[0].sets").value(3));
        mvc.perform(as(get("/api/coach/programs/{id}", library), coach))
                .andExpect(jsonPath("$.name").value("Fuerza"));
        mvc.perform(as(get("/api/coach/clients/{link}/programs", link), coach))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].status").value("ACTIVE"))
                .andExpect(jsonPath("$[1].status").value("ENDED"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workouts WHERE program_day_id = ?::uuid", Integer.class, dayId))
                .isEqualTo(1);
        mvc.perform(adaptRequest(coach, link, assignmentId, PROGRAM, LocalDate.now()))
                .andExpect(status().isConflict());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM program_assignments WHERE coach_link_id = ?::uuid", Integer.class, link))
                .isEqualTo(2);
    }

    @Test
    void adaptationChecksConsentAndAssignmentOwnershipOnReadAndPublish() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        String assignment = assign(coach, link, createProgram(coach)).get("id").asString();
        String otherLink = accept(user(), invite(coach), EDIT);
        String otherCoach = coach();
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", otherLink, assignment), coach))
                .andExpect(status().isNotFound());
        mvc.perform(adaptRequest(coach, otherLink, assignment, PROGRAM, LocalDate.now()))
                .andExpect(status().isNotFound());
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, assignment), otherCoach))
                .andExpect(status().isNotFound());
        mvc.perform(adaptRequest(otherCoach, link, assignment, PROGRAM, LocalDate.now()))
                .andExpect(status().isNotFound());

        mvc.perform(as(patch("/api/coaching/coaches/{link}", link), client).contentType("application/json").content(VIEW))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, assignment), coach))
                .andExpect(status().isOk());
        mvc.perform(adaptRequest(coach, link, assignment, PROGRAM, LocalDate.now()))
                .andExpect(status().isForbidden());
        mvc.perform(as(patch("/api/coaching/coaches/{link}", link), client).contentType("application/json").content(EDIT_WITHOUT_VIEW))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, assignment), coach))
                .andExpect(status().isForbidden());
    }

    @Test
    void invalidAdaptationCannotEndTheCurrentProgram() throws Exception {
        String coach = coach();
        String link = accept(user(), invite(coach), EDIT);
        String assignment = assign(coach, link, createProgram(coach)).get("id").asString();
        mvc.perform(adaptRequest(coach, link, assignment, PROGRAM, LocalDate.now().minusDays(1)))
                .andExpect(status().isBadRequest());
        mvc.perform(adaptRequest(coach, link, assignment, "{\"name\":\"Vacío\",\"weeks\":1,\"days\":[]}", LocalDate.now()))
                .andExpect(status().isBadRequest());
        mvc.perform(adaptRequest(coach, link, assignment, PROGRAM.replace("\"sets\":4", "\"sets\":0"), LocalDate.now()))
                .andExpect(status().isBadRequest());
        mvc.perform(as(get("/api/coach/clients/{link}/programs", link), coach))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].status").value("ACTIVE"));
    }

    @Test
    void futureAdaptationKeepsTodayAndCancellationRestoresThePreviousSchedule() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        JsonNode current = assign(coach, link, createProgram(coach));
        LocalDate future = LocalDate.now().plusDays(2);
        JsonNode scheduled = json.readTree(mvc.perform(adaptRequest(coach, link, current.get("id").asString(),
                        PROGRAM.replace("Fuerza", "Semana siguiente"), future))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("SCHEDULED"))
                .andReturn().getResponse().getContentAsString());
        mvc.perform(as(get("/api/coach/clients/{link}/programs", link), coach))
                .andExpect(jsonPath("$[0].status").value("SCHEDULED"))
                .andExpect(jsonPath("$[1].status").value("ACTIVE"))
                .andExpect(jsonPath("$[1].endedAt").doesNotExist());
        mvc.perform(as(get("/api/coaching/today").param("date", LocalDate.now().toString()), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].phase").value("UPCOMING"))
                .andExpect(jsonPath("$[1].programId").value(current.get("programId").asString()));
        mvc.perform(as(get("/api/coaching/today").param("date", future.toString()), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].programId").value(scheduled.get("programId").asString()));
        mvc.perform(as(post("/api/coaching/programs/{id}/end", scheduled.get("id").asString()), client))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coaching/today").param("date", future.toString()), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].programId").value(current.get("programId").asString()));
    }

    @Test
    void weeklyDraftChecksOwnershipVersionsAndKeepsPrivateNotesOutOfThePublishedCopy() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        String monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY)).toString();
        String path = "/api/coach/clients/" + link + "/weeks/" + monday;
        mvc.perform(as(get(path), coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(0));
        String body = """
                {"expectedVersion":0,"content":{"program":%s,"privateNotes":"Solo entrenador",
                "intent":"DELOAD","decision":"Reducir fatiga"}}
                """.formatted(PROGRAM.replace("\"weeks\":2", "\"weeks\":1"));
        mvc.perform(as(put(path), coach).contentType("application/json").content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1));
        mvc.perform(as(get(path), coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.content.privateNotes").value("Solo entrenador"));
        assertThat(jdbc.queryForObject("""
                SELECT SUM(hits) FROM coach_access_log l JOIN users u ON u.id = l.coach_user_id
                WHERE u.email = ? AND l.action = 'VIEW_PROGRAMS'
                """, Integer.class, coach)).isEqualTo(2);
        mvc.perform(as(put(path), coach).contentType("application/json").content(body))
                .andExpect(status().isConflict());
        mvc.perform(as(get(path), coach())).andExpect(status().isNotFound());
        mvc.perform(as(get(path), client)).andExpect(status().isNotFound());
        JsonNode published = json.readTree(mvc.perform(as(post(path + "/publish"), coach)
                        .contentType("application/json").content("{\"expectedVersion\":1}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.publishedVersion").value(1))
                .andReturn().getResponse().getContentAsString());
        String assignment = published.get("assignmentId").asString();
        String copy = mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/plan", link, assignment), coach))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(copy).doesNotContain("Solo entrenador", "Reducir fatiga");
        // Delivered; written again without publishing it is «changed», never a draft the client lacks.
        mvc.perform(as(get("/api/coach/clients/status"), coach)).andExpect(jsonPath("$[0].nextWeekStatus").value("SCHEDULED"));
        jdbc.update("UPDATE coach_week_plans SET version = 2 WHERE link_id = ?::uuid", link);
        mvc.perform(as(get("/api/coach/clients/status"), coach)).andExpect(jsonPath("$[0].nextWeekStatus").value("CHANGED"));
        jdbc.update("UPDATE coach_week_plans SET version = 1 WHERE link_id = ?::uuid", link);
        mvc.perform(as(post(path + "/publish"), coach).contentType("application/json").content("{\"expectedVersion\":1}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.assignmentId").value(assignment));
        mvc.perform(as(get("/api/user/export"), coach)).andExpect(jsonPath("$.coachWeekPlans[0].content.privateNotes").value("Solo entrenador"));
        mvc.perform(as(get("/api/user/export"), client)).andExpect(jsonPath("$.coachWeekPlans").doesNotExist());
    }

    @Test
    void aWeekPublishedInsideAProgramReplacesOnlyThatWeekAndTheProgramCarriesOn() throws Exception {
        String coach = coach();
        String link = accept(user(), invite(coach), EDIT);
        String threeWeeks = PROGRAM.replace("\"weeks\":2", "\"weeks\":3").replace("]}]}", "]},"
                + "{\"week\":3,\"dayIndex\":2,\"name\":\"Pierna\",\"exercises\":[{\"exerciseId\":\"bench-press\","
                + "\"exerciseName\":\"Sentadilla\",\"sets\":5,\"repsMin\":3,\"repsMax\":5}]}]}");
        String library = json.readTree(mvc.perform(as(post("/api/coach/programs"), coach)
                        .contentType("application/json").content(threeWeeks))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
        String original = assign(coach, link, library).get("id").asString();
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        String path = "/api/coach/clients/" + link + "/weeks/" + monday;
        mvc.perform(as(put(path), coach).contentType("application/json").content(
                        "{\"expectedVersion\":0,\"content\":{\"program\":%s,\"privateNotes\":\"\",\"intent\":\"BUILD\",\"decision\":\"\"}}".formatted(PROGRAM.replace("\"weeks\":2", "\"weeks\":1"))))
                .andExpect(status().isOk());
        String week = json.readTree(mvc.perform(as(post(path + "/publish"), coach)
                        .contentType("application/json").content("{\"expectedVersion\":1}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("assignmentId").asString();

        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT a.id::text AS id, a.start_date, a.effective_until, p.weeks, p.source_program_id::text AS source
                FROM program_assignments a JOIN programs p ON p.id = a.program_id
                WHERE a.coach_link_id = ?::uuid AND a.status = 'ACTIVE' ORDER BY a.start_date, a.created_at
                """, link);
        assertThat(rows).hasSize(3);
        assertThat(rows.get(0)).containsEntry("id", original)
                .containsEntry("effective_until", java.sql.Date.valueOf(monday));
        assertThat(rows.get(1)).containsEntry("id", week)
                .containsEntry("effective_until", java.sql.Date.valueOf(monday.plusWeeks(1)));
        assertThat(rows.get(2)).containsEntry("start_date", java.sql.Date.valueOf(monday.plusWeeks(1)))
                .containsEntry("weeks", 3 - weeksElapsed(monday) - 1).containsEntry("source", library)
                .containsEntry("effective_until", null);
    }

    @Test
    void aProgramReplacesWhatWasScheduledInsideItsWeeksAndKeepsWhatComesAfter() throws Exception {
        String coach = coach();
        String link = accept(user(), invite(coach), EDIT);
        String library = createProgram(coach);
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        java.util.function.Function<LocalDate, String> from = date -> {
            try {
                return json.readTree(mvc.perform(as(post("/api/coach/clients/{linkId}/programs", link), coach)
                                .contentType("application/json")
                                .content("{\"programId\":\"%s\",\"startDate\":\"%s\"}".formatted(library, date)))
                        .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        };
        String after = from.apply(monday.plusWeeks(3));
        from.apply(monday.plusWeeks(1));
        // Two weeks from Monday: over the one that began in the second week, up to the one after.
        String block = from.apply(monday);

        assertThat(jdbc.queryForList("""
                SELECT id::text AS id, effective_until FROM program_assignments
                WHERE coach_link_id = ?::uuid AND status = 'ACTIVE' ORDER BY start_date
                """, link)).satisfiesExactly(
                row -> assertThat(row).containsEntry("id", block)
                        .containsEntry("effective_until", java.sql.Date.valueOf(monday.plusWeeks(3))),
                row -> assertThat(row).containsEntry("id", after).containsEntry("effective_until", null));
    }

    /** Program weeks before {@code monday}, counting the partial week it was assigned in. */
    private static int weeksElapsed(LocalDate monday) {
        LocalDate first = LocalDate.now().with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY));
        return (int) java.time.temporal.ChronoUnit.DAYS.between(first, monday) / 7;
    }

    @Test
    void blockRepeatsWeeksPublishesThemTogetherAndClosesWithItsOwnQuestions() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        LocalDate first = LocalDate.now().with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY));
        LocalDate second = first.plusWeeks(1);
        LocalDate third = first.plusWeeks(2);
        String base = "/api/coach/clients/" + link;
        String week = PROGRAM.replace("\"weeks\":2", "\"weeks\":1");
        String save = "{\"expectedVersion\":%d,\"content\":{\"program\":%s,\"privateNotes\":\"%s\",\"intent\":\"%s\",\"decision\":\"\"}}";

        mvc.perform(as(post(base + "/block/repeat"), coach).contentType("application/json")
                        .content("{\"source\":\"" + first + "\",\"targets\":[\"" + second + "\"]}"))
                .andExpect(status().isBadRequest());
        mvc.perform(as(put(base + "/weeks/" + first), coach).contentType("application/json")
                .content(save.formatted(0, week.replace("\"name\":\"Fuerza\"", "\"name\":\"Fuerza\",\"notes\":\"Solo para la 1\""),
                        "Base", "BUILD"))).andExpect(status().isOk());
        mvc.perform(as(put(base + "/weeks/" + third), coach).contentType("application/json")
                .content(save.formatted(0, week.replace("Torso", "Descarga"), "Bajar fatiga", "DELOAD")))
                .andExpect(status().isOk());
        mvc.perform(as(post(base + "/block/repeat"), coach).contentType("application/json")
                        .content("{\"source\":\"" + first + "\",\"targets\":[\"" + second + "\",\"" + third + "\"]}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].linkedFrom").value(first.toString()))
                // The sessions repeat; the note to the athlete was written for that week only.
                .andExpect(jsonPath("$[0].content.program.notes").doesNotExist())
                .andExpect(jsonPath("$[1].content.program.days[0].name").value("Torso"))
                .andExpect(jsonPath("$[1].content.intent").value("DELOAD"))
                .andExpect(jsonPath("$[1].content.privateNotes").value("Bajar fatiga"))
                .andExpect(jsonPath("$[1].version").value(2));

        // Saving the source carries its sessions to the weeks that repeat it.
        mvc.perform(as(put(base + "/weeks/" + first), coach).contentType("application/json")
                .content(save.formatted(1, week.replace("Torso", "Torso A"), "Base", "BUILD"))).andExpect(status().isOk());
        mvc.perform(as(get(base + "/block").param("from", first.toString()).param("weeks", "4"), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.block").doesNotExist())
                .andExpect(jsonPath("$.weeks.length()").value(4))
                .andExpect(jsonPath("$.weeks[1].content.program.days[0].name").value("Torso A"))
                .andExpect(jsonPath("$.weeks[2].content.program.days[0].name").value("Torso A"))
                .andExpect(jsonPath("$.weeks[3].version").value(0));

        // Changing only the type of a repeated week keeps it following the source.
        mvc.perform(as(put(base + "/weeks/" + second), coach).contentType("application/json")
                        .content(save.formatted(2, week.replace("Torso", "Torso A"), "", "MAINTAIN")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.linkedFrom").value(first.toString()));

        // Editing a repeated week by hand stops it from following the source.
        mvc.perform(as(put(base + "/weeks/" + third), coach).contentType("application/json")
                        .content(save.formatted(3, week.replace("Torso", "Descarga"), "Bajar fatiga", "DELOAD")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.linkedFrom").doesNotExist());
        mvc.perform(as(put(base + "/weeks/" + first), coach).contentType("application/json")
                .content(save.formatted(2, week.replace("Torso", "Torso B"), "Base", "BUILD"))).andExpect(status().isOk());
        mvc.perform(as(get(base + "/weeks/" + third), coach))
                .andExpect(jsonPath("$.content.program.days[0].name").value("Descarga"));

        // A stale version publishes nothing at all.
        String stale = "{\"weeks\":[{\"week\":\"" + first + "\",\"expectedVersion\":3},{\"week\":\"" + second + "\",\"expectedVersion\":1}]}";
        mvc.perform(as(post(base + "/block/publish"), coach).contentType("application/json").content(stale))
                .andExpect(status().isConflict());
        mvc.perform(as(get(base + "/weeks/" + first), coach)).andExpect(jsonPath("$.publishedVersion").doesNotExist());
        String both = "{\"weeks\":[{\"week\":\"" + second + "\",\"expectedVersion\":4},{\"week\":\"" + first + "\",\"expectedVersion\":3}]}";
        mvc.perform(as(post(base + "/block/publish"), coach).contentType("application/json").content(both))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].weekStart").value(first.toString()))
                .andExpect(jsonPath("$[0].publishedVersion").value(3))
                .andExpect(jsonPath("$[1].publishedVersion").value(4));

        // The block belongs to this coach and athlete only.
        mvc.perform(as(get(base + "/block").param("from", first.toString()), coach())).andExpect(status().isNotFound());
        mvc.perform(as(get(base + "/block").param("from", first.toString()), client)).andExpect(status().isNotFound());
        mvc.perform(as(post(base + "/block/publish"), client).contentType("application/json").content(both))
                .andExpect(status().isNotFound());
        mvc.perform(as(get(base + "/block").param("from", first.plusDays(1).toString()), coach))
                .andExpect(status().isBadRequest());

        // The check-in of the block's last week adds the closing questions; other weeks do not.
        LocalDate monday = LocalDate.now().with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY));
        String block = "{\"name\":\" Fuerza base \",\"startWeek\":\"%s\",\"weeks\":%d}";
        mvc.perform(as(put(base + "/block"), coach).contentType("application/json")
                .content(block.formatted(monday.minusWeeks(3), 1))).andExpect(status().isBadRequest());
        mvc.perform(as(put(base + "/block"), client).contentType("application/json")
                .content(block.formatted(monday.minusWeeks(3), 4))).andExpect(status().isNotFound());
        mvc.perform(as(put(base + "/block"), coach).contentType("application/json")
                        .content(block.formatted(monday.minusWeeks(3), 5)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Fuerza base"));
        mvc.perform(as(get("/api/coaching/coaches/{link}/checkin", link), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$.questions.length()").value(3));
        mvc.perform(as(put(base + "/block"), coach).contentType("application/json")
                .content(block.formatted(monday.minusWeeks(3), 4))).andExpect(status().isOk());
        mvc.perform(as(get(base + "/block").param("from", first.toString()), coach))
                .andExpect(jsonPath("$.block.weeks").value(4));
        mvc.perform(as(get("/api/coaching/coaches/{link}/checkin", link), client))
                .andExpect(jsonPath("$.questions.length()").value(5))
                .andExpect(jsonPath("$.questions[4]").value("Fin de bloque: ¿qué cambiarías para el siguiente?"));
        mvc.perform(as(delete(base + "/block"), coach)).andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coaching/coaches/{link}/checkin", link), client))
                .andExpect(jsonPath("$.questions.length()").value(3));
    }

    private MockHttpServletRequestBuilder adaptRequest(String coach, String link, String assignment, String program, LocalDate start) {
        return as(post("/api/coach/clients/{link}/programs/{id}/adapt", link, assignment), coach)
                .contentType("application/json").content("{\"program\":" + program + ",\"startDate\":\"" + start + "\"}");
    }

    private JsonNode assign(String coach, String linkId, String programId) throws Exception {
        return json.readTree(mvc.perform(assignRequest(coach, linkId, programId))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
    }

    private MockHttpServletRequestBuilder assignRequest(String coach, String linkId, String programId) {
        return as(post("/api/coach/clients/{linkId}/programs", linkId), coach).contentType("application/json")
                .content("{\"programId\":\"" + programId + "\",\"startDate\":\"" + LocalDate.now() + "\"}");
    }

    private String createProgram(String coach) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coach/programs"), coach)
                        .contentType("application/json").content(PROGRAM))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asString();
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String email) {
        return request.with(jwt().jwt(j -> j.subject(email).claim("email", email)
                .claim("auth_time", java.time.Instant.now().getEpochSecond())));
    }

    private String invite(String coach) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coach/invitations"), coach))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("token").asString();
    }

    private String accept(String client, String token, String permissions) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coaching/invitations/{token}/accept", token), client)
                        .contentType("application/json").content(permissions))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("linkId").asString();
    }

    private String coach() throws Exception {
        String email = user();
        mvc.perform(as(post("/api/coach/profile"), email)).andExpect(status().isOk());
        return email;
    }

    private String user() {
        String email = UUID.randomUUID() + "@assign.test";
        users.ensureUserExists(email, "Assign Test", null);
        return email;
    }
}
