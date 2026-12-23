package com.ascension.controller;

import com.ascension.TestcontainersConfiguration;
import com.ascension.service.UserService;
import com.ascension.support.DisabledIfDockerUnavailable;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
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

/** The coach's prescribed-versus-done view of a client's program, and comments on workouts. */
@SpringBootTest
@org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
@DisabledIfDockerUnavailable
@Import(TestcontainersConfiguration.class)
class CoachSessionIntegrationTest {

    private static final String EDIT = "{\"training\":true,\"nutrition\":false,\"body\":false,\"editTraining\":true}";
    private static final String NO_TRAINING = "{\"training\":false,\"nutrition\":true,\"body\":false,\"editTraining\":false}";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserService users;
    @Autowired ObjectMapper json;
    @Autowired com.ascension.service.ProgramSchedule schedule;

    private final LocalDate start = LocalDate.now();
    private final LocalDate monday = start.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

    @Test
    void freeWorkoutsKeepEffortSkipReasonsAndContextualVideosUnderTrainingConsent() throws Exception {
        String coach = coach(); String client = user(); String link = accept(client,invite(coach),EDIT);
        String body = """
                {"name":"Casa","startedAt":1000,"finishedAt":2000,"notes":"Solo tenía media hora","exercises":[
                  {"exerciseId":"goblet","notes":"Buena técnica","videoUrl":"https://example.com/technique","videoSet":1,"videoSeconds":12,
                   "sets":[{"type":"normal","weight":"10","reps":"12","rir":"2","completed":true},
                           {"type":"normal","weight":"10","reps":"12","completed":false,"skipReason":"Falta de tiempo"}]}]}
                """;
        var workout = json.readTree(mvc.perform(as(post("/api/workouts"),client).contentType("application/json").content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.exercises[0].sets[0].rir").value("2"))
                .andReturn().getResponse().getContentAsString());
        String id=workout.get("id").asString();
        mvc.perform(as(get("/api/coach/clients/{link}/workouts/{id}",link,id),coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.exercises[0].videoSeconds").value(12))
                .andExpect(jsonPath("$.exercises[0].sets[1].skipReason").value("Falta de tiempo"));
        mvc.perform(as(get("/api/coach/clients/{link}/workouts",link).param("origin","FREE").param("search","Casa"),coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(as(post("/api/workouts"),client).contentType("application/json").content(body.replace("https://example.com/technique","javascript:alert(1)")))
                .andExpect(status().isBadRequest());
        mvc.perform(as(post("/api/workouts"),client).contentType("application/json").content(body.replace("\"rir\":\"2\"","\"rir\":\"11\"")))
                .andExpect(status().isBadRequest());
        mvc.perform(as(patch("/api/coaching/coaches/{link}",link),client).contentType("application/json").content(NO_TRAINING)).andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/clients/{link}/workouts/{id}",link,id),coach)).andExpect(status().isForbidden());
    }

    @Test
    void showsEachPrescribedDayNextToTheWorkoutAndTheCoachComment() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), EDIT);
        String assignmentId = assign(coach, linkId, createProgram(coach), monday);
        String sessions = "/api/coach/clients/{linkId}/programs/{id}/sessions";

        mvc.perform(as(get(sessions, linkId, assignmentId), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].week").value(1))
                .andExpect(jsonPath("$[0].dayIndex").value(1))
                .andExpect(jsonPath("$[0].date").value(monday.toString()))
                .andExpect(jsonPath("$[0].name").value("Torso"))
                .andExpect(jsonPath("$[0].exercises[0].sets").value(4))
                .andExpect(jsonPath("$[0].workoutId").doesNotExist())
                .andExpect(jsonPath("$[1].week").value(2))
                .andExpect(jsonPath("$[1].date").value(monday.plusWeeks(1).plusDays(2).toString()));

        String dayId = jdbc.queryForObject("""
                SELECT d.id::text FROM program_days d JOIN program_assignments a ON a.program_id = d.program_id
                WHERE a.id = ?::uuid AND d.week = 1
                """, String.class, assignmentId);
        String workoutId = saveWorkout(client, dayId);

        String comment = "/api/coach/clients/{linkId}/workouts/{workoutId}/comment";
        mvc.perform(as(put(comment, linkId, workoutId), coach).contentType("application/json")
                .content("{\"text\":\"  \"}")).andExpect(status().isBadRequest());
        mvc.perform(as(put(comment, linkId, workoutId), coach).contentType("application/json")
                .content("{\"text\":\"Buen trabajo\"}")).andExpect(status().isNoContent());
        mvc.perform(as(put(comment, linkId, workoutId), coach).contentType("application/json")
                .content("{\"text\":\" Sube 2,5 kg la próxima \"}")).andExpect(status().isNoContent());

        mvc.perform(as(get(sessions, linkId, assignmentId), coach))
                .andExpect(jsonPath("$[0].workoutId").value(workoutId))
                .andExpect(jsonPath("$[0].workoutName").value("Torso"))
                .andExpect(jsonPath("$[0].finishedAt").value(2000))
                .andExpect(jsonPath("$[0].origin").value("PRESCRIBED_MODIFIED"))
                .andExpect(jsonPath("$[0].comment").value("Sube 2,5 kg la próxima"))
                .andExpect(jsonPath("$[1].workoutId").doesNotExist());

        mvc.perform(as(get("/api/coaching/workouts/{id}/comments", workoutId), client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].coach.email").value(coach))
                .andExpect(jsonPath("$[0].text").value("Sube 2,5 kg la próxima"));
        // Home hears of it, and of what is said about a day of this week or the last; not of older days.
        for (LocalDate day : List.of(LocalDate.now().minusDays(1), LocalDate.now().minusDays(20))) {
            mvc.perform(as(put("/api/coach/clients/{link}/day-comments/{day}", linkId, day), coach)
                    .contentType("application/json").content("{\"text\":\"Descansa\"}")).andExpect(status().isNoContent());
        }
        mvc.perform(as(get("/api/coaching/coaches/{link}/checkin", linkId), client)).andExpect(status().isOk())
                .andExpect(jsonPath("$.comments.length()").value(2))
                .andExpect(jsonPath("$.comments[0].day").value(LocalDate.now().minusDays(1).toString()))
                .andExpect(jsonPath("$.comments[1].workoutId").value(workoutId))
                .andExpect(jsonPath("$.comments[1].text").value("Sube 2,5 kg la próxima"));
        // Someone else's workout reads as having no comments.
        mvc.perform(as(get("/api/coaching/workouts/{id}/comments", workoutId), user()))
                .andExpect(jsonPath("$.length()").value(0));

        mvc.perform(as(get("/api/user/export"), client))
                .andExpect(jsonPath("$.coaching.workoutComments[0].role").value("CLIENT"))
                .andExpect(jsonPath("$.coaching.workoutComments[0].other.email").value(coach))
                .andExpect(jsonPath("$.coaching.workoutComments[0].workoutId").value(workoutId));
        mvc.perform(as(get("/api/user/export"), coach))
                .andExpect(jsonPath("$.coaching.workoutComments[0].role").value("COACH"))
                .andExpect(jsonPath("$.coaching.workoutComments[0].other.email").value(client));

        mvc.perform(as(delete(comment, linkId, workoutId), coach)).andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coaching/workouts/{id}/comments", workoutId), client))
                .andExpect(jsonPath("$.length()").value(0));

        // Comments go with the workout.
        mvc.perform(as(put(comment, linkId, workoutId), coach).contentType("application/json")
                .content("{\"text\":\"Otra vez\"}")).andExpect(status().isNoContent());
        readComments(user(), workoutId, client, false);
        readComments(client, workoutId, client, true);
        String whole = mvc.perform(as(get("/api/workouts/{id}", workoutId), client)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        mvc.perform(as(delete("/api/workouts/{id}", workoutId), client)).andExpect(status().is2xxSuccessful());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_comments WHERE workout_id = ?",
                Integer.class, workoutId)).isZero();

        // Another account that sends the same workout gets nothing; its owner, undoing, gets them back.
        String stranger = user();
        String copied = savedId(stranger, whole.replaceAll("\"programDayId\":\"[^\"]*\"", "\"programDayId\":null"));
        mvc.perform(as(get("/api/coaching/workouts/{id}/comments", copied), stranger))
                .andExpect(jsonPath("$.length()").value(0));
        String back = savedId(client, whole);
        mvc.perform(as(get("/api/coaching/workouts/{id}/comments", back), client))
                .andExpect(jsonPath("$[0].text").value("Otra vez"));
        assertThat(exportedRead(client)).isTrue();
        assertThat(json.readTree(export(coach)).at("/coaching/workoutComments/0/read").asString("")).isEmpty();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM deleted_workout_comments WHERE workout_id = ?",
                Integer.class, workoutId)).isZero();
    }

    /** The backup must come back whole: nothing the export carries may be dropped on the way in. */
    @Test
    void restoringTheExportedBackupKeepsEverySetTheProgramDayAndTheCoachComment() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        String assignment = assign(coach, link, createProgram(coach), monday);
        String day = jdbc.queryForObject("""
                SELECT d.id::text FROM program_days d JOIN program_assignments a ON a.program_id = d.program_id
                WHERE a.id = ?::uuid AND d.week = 1
                """, String.class, assignment);
        String workout = json.readTree(mvc.perform(as(post("/api/workouts"), client).contentType("application/json").content("""
                {"name":"Torso","startedAt":1000,"finishedAt":2000,"notes":"Bien","programDayId":"%s","programOrigin":"PRESCRIBED",
                 "exercises":[{"exerciseId":"press","notes":"n","videoUrl":"https://example.com/v","videoSet":1,"videoSeconds":12,
                   "supersetId":"A","variant":{"grip":"neutral","machine":"smith"},
                   "sets":[{"type":"warmup","weight":"40","reps":"10","rir":"5","completed":true},
                           {"type":"normal","weight":"62.5","reps":"8","rpe":"8.5","rir":"2","completed":true},
                           {"type":"normal","weight":"62.5","reps":"8","completed":false,"skipReason":"molestia"}]}]}
                """.formatted(day))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("id").asString();
        mvc.perform(as(put("/api/coach/clients/{link}/workouts/{id}/comment", link, workout), coach)
                .contentType("application/json").content("{\"text\":\"Buen trabajo\"}")).andExpect(status().isNoContent());
        mvc.perform(as(post("/api/nutrition/logs"), client).contentType("application/json").content("""
                {"date":"%s","mealIndex":0,"product":"Arroz","quantity":80,"kcal":280,"protein":6,"carbs":62,"fat":1,
                 "portionsJson":"[{\\"label\\":\\"taza\\",\\"grams\\":80}]"}
                """.formatted(start))).andExpect(status().is2xxSuccessful());

        readComments(client, workout, client, true);

        String backup = export(client);
        mvc.perform(as(post("/api/user/restore").param("mode", "OVERWRITE"), client)
                .contentType("application/json").content(backup)).andExpect(status().isOk());
        String again = export(client);

        assertThat(comparable(again, "workouts")).isEqualTo(comparable(backup, "workouts"));
        assertThat(comparable(again, "foodLogs")).isEqualTo(comparable(backup, "foodLogs"));
        String restored = json.readTree(again).get("workouts").get(0).get("id").asString();
        assertThat(restored).isNotEqualTo(workout);
        mvc.perform(as(get("/api/coaching/workouts/{id}/comments", restored), client))
                .andExpect(jsonPath("$[0].text").value("Buen trabajo"));
        assertThat(exportedRead(client)).isTrue();

        // Someone else's backup cannot claim days of a program they do not own.
        String stranger = user();
        mvc.perform(as(post("/api/user/restore").param("mode", "MERGE"), stranger)
                .contentType("application/json").content(backup)).andExpect(status().isOk());
        assertThat(json.readTree(export(stranger)).get("workouts").get(0).path("programDayId").isMissingNode()
                || json.readTree(export(stranger)).get("workouts").get(0).get("programDayId").isNull()).isTrue();
    }

    /** {@code reader} says they have read the comments of {@code owner}'s workout; read, or not, it is for the owner. */
    private void readComments(String reader, String workout, String owner, boolean read) throws Exception {
        String written = json.readTree(mvc.perform(as(get("/api/coaching/workouts/{id}/comments", workout), owner))
                .andReturn().getResponse().getContentAsString()).get(0).get("updatedAt").asString();
        mvc.perform(as(put("/api/coaching/comments-read"), reader).contentType("application/json")
                .content("{\"updatedAt\":[\"" + written + "\"]}")).andExpect(status().isNoContent());
        assertThat(exportedRead(owner)).isEqualTo(read);
    }

    private boolean exportedRead(String email) throws Exception {
        return json.readTree(export(email)).at("/coaching/workoutComments/0/read").asBoolean();
    }

    private String savedId(String email, String workout) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/workouts"), email).contentType("application/json").content(workout))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("id").asString();
    }

    private String export(String email) throws Exception {
        return mvc.perform(as(get("/api/user/export"), email)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    }

    /** One section of the export without what a restore is meant to renew. */
    private String comparable(String export, String section) {
        return json.readTree(export).get(section).toString()
                .replaceAll("\"(id|version|clientSessionId)\":(\"[^\"]*\"|[0-9]+|null),?", "");
    }

    @Test
    void savingTheSameSessionAgainUpdatesItAndAnEditFromAnOldCopyIsRefused() throws Exception {
        String client = user();
        String body = """
                {"name":"Pierna","startedAt":1000,"finishedAt":%d,"clientSessionId":"session-1","exercises":[
                  {"exerciseId":"squat","sets":[{"type":"normal","weight":"100","reps":"5","completed":true}]}]}
                """;
        var first = json.readTree(mvc.perform(as(post("/api/workouts"), client).contentType("application/json")
                .content(body.formatted(2000))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        // The phone never got the answer and, minutes later, sends it with another finish time.
        mvc.perform(as(post("/api/workouts"), client).contentType("application/json").content(body.formatted(9000)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(first.get("id").asString()))
                .andExpect(jsonPath("$.finishedAt").value(9000));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workouts WHERE user_email = ?", Integer.class, client)).isEqualTo(1);
        // Another person with the same id has their own workout.
        String other = user();
        mvc.perform(as(post("/api/workouts"), other).contentType("application/json").content(body.formatted(2000)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(org.hamcrest.Matchers.not(first.get("id").asString())));

        String edit = "/api/workouts/" + first.get("id").asString();
        String stale = body.formatted(3000).replace("\"clientSessionId\"", "\"version\":" + first.get("version").asLong() + ",\"clientSessionId\"");
        mvc.perform(as(put(edit), client).contentType("application/json").content(stale))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("WORKOUT_CHANGED"));
        // Copies of the app without the field keep working.
        mvc.perform(as(put(edit), client).contentType("application/json").content(body.formatted(3000)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.finishedAt").value(3000));
    }

    @Test
    void aCoachRetryWithTheSameKeyAssignsOnceAndNothingIsAssignedOnceTheLinkHasEnded() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        String request = "{\"programId\":\"" + createProgram(coach) + "\",\"startDate\":\"" + monday + "\"}";
        for (int i = 0; i < 2; i++) {
            mvc.perform(as(post("/api/coach/clients/{link}/programs", link), coach).header("Idempotency-Key", "assign-1")
                    .contentType("application/json").content(request)).andExpect(status().is2xxSuccessful());
        }
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM program_assignments WHERE coach_link_id = ?::uuid",
                Integer.class, link)).isEqualTo(1);
        jdbc.update("UPDATE coach_clients SET status = 'ENDED', ended_at = NOW() WHERE id = ?::uuid", link);
        assertThat(org.assertj.core.api.Assertions.catchThrowable(() -> schedule.lockActive(UUID.fromString(link))))
                .isInstanceOf(com.ascension.exception.EntityNotFoundException.class);
    }

    @Test
    void completesOnboardingFirstSessionAndWeeklyReview() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        mvc.perform(as(put("/api/coach/clients/{link}/setup", link), coach).contentType("application/json")
                .content("""
                        {"services":{"training":true,"nutrition":false,"progress":false},
                         "goal":"Aprender los básicos", "trainingDays":3, "reviewed":true}
                        """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.reviewed").value(true));
        String assignment = assign(coach, link, createProgram(coach), start);
        String dayId = jdbc.queryForObject("""
                SELECT d.id::text FROM program_days d JOIN program_assignments a ON a.program_id = d.program_id
                WHERE a.id = ?::uuid AND d.week = 1
                """, String.class, assignment);
        String workout = saveWorkout(client, dayId);
        mvc.perform(as(get("/api/coach/clients/{link}/programs/{id}/sessions", link, assignment), coach))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].workoutId").value(workout));
        mvc.perform(as(put("/api/coach/checkin-template"), coach).contentType("application/json")
                .content("{\"questions\":[\"¿Cómo fue la sesión?\"]}")).andExpect(status().isOk());
        String review = json.readTree(mvc.perform(as(put("/api/coaching/coaches/{link}/checkin", link), client)
                .contentType("application/json").content("""
                        {"energy":4,"sleep":4,"trainingAdherence":5,"answers":["Completada sin molestias"]}
                        """))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("id").asString();
        mvc.perform(as(put("/api/coach/clients/{link}/checkins/{id}/reply", link, review), coach)
                .contentType("application/json").content("{\"reply\":\"Mantenemos la carga esta semana\"}"))
                .andExpect(status().isOk());
        mvc.perform(as(get("/api/coaching/coaches/{link}/checkins", link), client))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].coachReply").value("Mantenemos la carga esta semana"));
        mvc.perform(as(get("/api/ruta-inexistente"), client)).andExpect(status().isNotFound());
    }

    @Test
    void sessionsAndCommentsStayWithinTheLinkAndItsConsent() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), EDIT);
        String assignmentId = assign(coach, linkId, createProgram(coach), start);
        String workoutId = saveWorkout(client, null);
        String sessions = "/api/coach/clients/{linkId}/programs/{id}/sessions";
        String comment = "/api/coach/clients/{linkId}/workouts/{workoutId}/comment";

        // Another coach, or the same coach through another client's link, sees nothing.
        String otherCoach = coach();
        mvc.perform(as(get(sessions, linkId, assignmentId), otherCoach)).andExpect(status().isNotFound());
        mvc.perform(as(put(comment, linkId, workoutId), otherCoach).contentType("application/json")
                .content("{\"text\":\"Hola\"}")).andExpect(status().isNotFound());
        String otherClient = user();
        String otherLink = accept(otherClient, invite(coach), EDIT);
        mvc.perform(as(get(sessions, otherLink, assignmentId), coach)).andExpect(status().isNotFound());
        mvc.perform(as(put(comment, otherLink, workoutId), coach).contentType("application/json")
                .content("{\"text\":\"Hola\"}")).andExpect(status().isNotFound());
        mvc.perform(as(put(comment, linkId, saveWorkout(otherClient, null)), coach).contentType("application/json")
                .content("{\"text\":\"Hola\"}")).andExpect(status().isNotFound());
        mvc.perform(as(get(sessions, linkId, UUID.randomUUID().toString()), coach)).andExpect(status().isNotFound());

        // Without training consent the coach can neither read sessions nor comment.
        mvc.perform(as(patch("/api/coaching/coaches/{linkId}", linkId), client).contentType("application/json")
                .content(NO_TRAINING)).andExpect(status().isNoContent());
        mvc.perform(as(get(sessions, linkId, assignmentId), coach)).andExpect(status().isForbidden());
        mvc.perform(as(put(comment, linkId, workoutId), coach).contentType("application/json")
                .content("{\"text\":\"Hola\"}")).andExpect(status().isForbidden());

        // Once the link ends, nothing at all.
        mvc.perform(as(post("/api/coach/clients/{linkId}/end", linkId), coach)).andExpect(status().isNoContent());
        mvc.perform(as(get(sessions, linkId, assignmentId), coach)).andExpect(status().isNotFound());
        mvc.perform(as(delete(comment, linkId, workoutId), coach)).andExpect(status().isNotFound());
    }

    /** One answer per comment, from its athlete only, and news for the coach until they read that very one. */
    @Test
    void theAthleteAnswersACommentAndOnlyTheirCoachHears() throws Exception {
        String coach = coach();
        String client = user();
        String link = accept(client, invite(coach), EDIT);
        String workout = saveWorkout(client, null);
        String own = "/api/coach/clients/{link}/workouts/{id}/comment";
        String reply = "/api/coaching/comments/{id}/reply";
        LocalDate rest = start.minusDays(1);
        mvc.perform(as(put(own, link, workout), coach).contentType("application/json").content("{\"text\":\"¿Qué tal el hombro?\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(put("/api/coach/clients/{link}/day-comments/{day}", link, rest), coach)
                .contentType("application/json").content("{\"text\":\"Descansa\"}")).andExpect(status().isNoContent());
        String onWorkout = first(mvc.perform(as(get("/api/coaching/workouts/{id}/comments", workout), client))
                .andExpect(jsonPath("$[0].canReply").value(true)).andReturn(), "id");
        String onDay = first(mvc.perform(as(get("/api/coaching/coaches/{link}/day-comments", link)
                .param("from", rest.toString()).param("to", rest.toString()), client)).andReturn(), "id");

        // Nobody else can answer, not even the coach, and it has a limit.
        for (String other : List.of(coach, user())) {
            mvc.perform(as(put(reply, onWorkout), other).contentType("application/json").content("{\"text\":\"Hola\"}"))
                    .andExpect(status().isNotFound());
            mvc.perform(as(put(reply, onDay), other).contentType("application/json").content("{\"text\":\"Hola\"}"))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(as(put(reply, onWorkout), client).contentType("application/json")
                .content("{\"text\":\"" + "a".repeat(501) + "\"}")).andExpect(status().isBadRequest());
        mvc.perform(as(put(reply, onWorkout), client).contentType("application/json").content("{\"text\":\" Mejor \"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(put(reply, onDay), client).contentType("application/json").content("{\"text\":\"Vale\"}"))
                .andExpect(status().isNoContent());

        mvc.perform(as(get(own, link, workout), coach)).andExpect(jsonPath("$.reply").value("Mejor"));
        mvc.perform(as(get("/api/coach/home"), coach)).andExpect(jsonPath("$.replies.length()").value(2))
                .andExpect(jsonPath("$.replies[0].day").value(rest.toString()))
                .andExpect(jsonPath("$.replies[1].workoutId").value(workout));
        mvc.perform(as(get("/api/coach/home"), coach())).andExpect(jsonPath("$.replies.length()").value(0));

        // Read as it was; another coach saying so changes nothing, and changed afterwards it is news again.
        String seen = json.readTree(mvc.perform(as(get(own, link, workout), coach)).andReturn().getResponse()
                .getContentAsString()).get("repliedAt").asString();
        String read = "/api/coach/comments/{id}/reply-read";
        mvc.perform(as(put(read, onWorkout), coach()).contentType("application/json").content("{\"repliedAt\":\"" + seen + "\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/home"), coach)).andExpect(jsonPath("$.replies.length()").value(2));
        mvc.perform(as(put(read, onWorkout), coach).contentType("application/json").content("{\"repliedAt\":\"" + seen + "\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/home"), coach)).andExpect(jsonPath("$.replies.length()").value(1));
        mvc.perform(as(put(reply, onWorkout), client).contentType("application/json").content("{\"text\":\"Peor\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(put(read, onWorkout), coach).contentType("application/json").content("{\"repliedAt\":\"" + seen + "\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/home"), coach)).andExpect(jsonPath("$.replies.length()").value(2));

        // The coach changing the comment keeps the answer. So do undoing a deletion and restoring a backup.
        mvc.perform(as(put(own, link, workout), coach).contentType("application/json").content("{\"text\":\"¿Y el hombro?\"}"))
                .andExpect(status().isNoContent());
        String whole = mvc.perform(as(get("/api/workouts/{id}", workout), client)).andReturn().getResponse()
                .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        mvc.perform(as(delete("/api/workouts/{id}", workout), client)).andExpect(status().is2xxSuccessful());
        savedId(client, whole);
        assertThat(json.readTree(export(client)).at("/coaching/workoutComments/0/reply").asString()).isEqualTo("Peor");
        mvc.perform(as(post("/api/user/restore").param("mode", "OVERWRITE"), client)
                .contentType("application/json").content(export(client))).andExpect(status().isOk());
        assertThat(json.readTree(export(client)).at("/coaching/workoutComments/0/reply").asString()).isEqualTo("Peor");
        assertThat(json.readTree(export(client)).at("/coaching/dayComments/0/reply").asString()).isEqualTo("Vale");
        assertThat(json.readTree(export(coach)).at("/coaching/workoutComments/0/reply").asString("")).isEmpty();

        // Without the training permission the coach hears only of the day; once it is over, nothing is sent or told.
        mvc.perform(as(patch("/api/coaching/coaches/{link}", link), client).contentType("application/json").content(NO_TRAINING))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/home"), coach)).andExpect(jsonPath("$.replies.length()").value(1));
        mvc.perform(as(put(reply, onDay), client).contentType("application/json").content("{\"text\":null}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(get("/api/coach/home"), coach)).andExpect(jsonPath("$.replies.length()").value(0));
        mvc.perform(as(put(reply, onDay), client).contentType("application/json").content("{\"text\":\"Ok\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(as(post("/api/coaching/coaches/{link}/end", link), client)).andExpect(status().is2xxSuccessful());
        mvc.perform(as(put(reply, onDay), client).contentType("application/json").content("{\"text\":\"Hola\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(as(get("/api/coach/home"), coach)).andExpect(jsonPath("$.replies.length()").value(0));
    }

    private String first(org.springframework.test.web.servlet.MvcResult result, String field) throws Exception {
        return json.readTree(result.getResponse().getContentAsString()).get(0).get(field).asString();
    }

    @Test
    void commentsAnyDayOfTheWeekWithinTheLink() throws Exception {
        String coach = coach();
        String client = user();
        String linkId = accept(client, invite(coach), NO_TRAINING);
        String day = "/api/coach/clients/{linkId}/day-comments/{day}";
        String list = "/api/coach/clients/{linkId}/day-comments";
        String mine = "/api/coaching/coaches/{linkId}/day-comments";
        LocalDate rest = start.minusDays(1);

        // A rest day needs no workout and no training consent: the comment belongs to the link.
        mvc.perform(as(put(day, linkId, rest), coach).contentType("application/json")
                .content("{\"text\":\"  \"}")).andExpect(status().isBadRequest());
        mvc.perform(as(put(day, linkId, start.plusDays(3)), coach).contentType("application/json")
                .content("{\"text\":\"Hola\"}")).andExpect(status().isBadRequest());
        mvc.perform(as(put(day, linkId, rest), coach).contentType("application/json")
                .content("{\"text\":\"Descansa\"}")).andExpect(status().isNoContent());
        mvc.perform(as(put(day, linkId, rest), coach).contentType("application/json")
                .content("{\"text\":\" Buen descanso, mañana pierna \"}")).andExpect(status().isNoContent());

        mvc.perform(as(get(list, linkId).param("from", rest.minusDays(6).toString()).param("to", start.toString()), coach))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].date").value(rest.toString()))
                .andExpect(jsonPath("$[0].text").value("Buen descanso, mañana pierna"));
        mvc.perform(as(get(list, linkId).param("from", start.minusDays(200).toString()).param("to", start.toString()), coach))
                .andExpect(status().isBadRequest());
        mvc.perform(as(get(mine, linkId).param("from", rest.toString()).param("to", rest.toString()), client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].text").value("Buen descanso, mañana pierna"));

        // Another coach, another athlete, or the same coach through another link reach nothing.
        String otherClient = user();
        String otherLink = accept(otherClient, invite(coach), NO_TRAINING);
        mvc.perform(as(put(day, linkId, rest), coach()).contentType("application/json")
                .content("{\"text\":\"Hola\"}")).andExpect(status().isNotFound());
        mvc.perform(as(get(list, otherLink).param("from", rest.toString()).param("to", rest.toString()), coach))
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(as(get(mine, linkId).param("from", rest.toString()).param("to", rest.toString()), otherClient))
                .andExpect(jsonPath("$.length()").value(0));

        mvc.perform(as(get("/api/user/export"), client))
                .andExpect(jsonPath("$.coaching.dayComments[0].role").value("CLIENT"))
                .andExpect(jsonPath("$.coaching.dayComments[0].other.email").value(coach))
                .andExpect(jsonPath("$.coaching.dayComments[0].day").value(rest.toString()));
        mvc.perform(as(get("/api/user/export"), coach))
                .andExpect(jsonPath("$.coaching.dayComments[0].role").value("COACH"))
                .andExpect(jsonPath("$.coaching.dayComments[0].other.email").value(client));

        mvc.perform(as(delete(day, linkId, rest), coach)).andExpect(status().isNoContent());
        mvc.perform(as(get(mine, linkId).param("from", rest.toString()).param("to", rest.toString()), client))
                .andExpect(jsonPath("$.length()").value(0));

        // Once the link ends the coach can no longer write.
        mvc.perform(as(post("/api/coach/clients/{linkId}/end", linkId), coach)).andExpect(status().isNoContent());
        mvc.perform(as(put(day, linkId, rest), coach).contentType("application/json")
                .content("{\"text\":\"Hola\"}")).andExpect(status().isNotFound());
    }

    private String saveWorkout(String email, String dayId) throws Exception {
        String link = dayId == null ? "" : ",\"programDayId\":\"" + dayId + "\",\"programOrigin\":\"PRESCRIBED_MODIFIED\"";
        return json.readTree(mvc.perform(as(post("/api/workouts"), email).contentType("application/json")
                        .content("{\"name\":\"Torso\",\"startedAt\":1000,\"finishedAt\":2000,"
                                + "\"exercises\":[]" + link + "}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("id").asString();
    }

    private String assign(String coach, String linkId, String programId, LocalDate start) throws Exception {
        return json.readTree(mvc.perform(as(post("/api/coach/clients/{linkId}/programs", linkId), coach)
                        .contentType("application/json")
                        .content("{\"programId\":\"" + programId + "\",\"startDate\":\"" + start + "\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString())
                .get("id").asString();
    }

    private String createProgram(String coach) throws Exception {
        String program = """
                {"name":"Fuerza","status":"READY","weeks":2,"days":[
                  {"week":2,"dayIndex":3,"name":"Pierna","exercises":[
                    {"exerciseId":"squat","exerciseName":"Sentadilla","sets":3}]},
                  {"week":1,"dayIndex":1,"name":"Torso","exercises":[
                    {"exerciseId":"bench-press","exerciseName":"Press banca","sets":4,"repsMin":6,"repsMax":8}]}]}
                """;
        return json.readTree(mvc.perform(as(post("/api/coach/programs"), coach)
                        .contentType("application/json").content(program))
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
        String email = UUID.randomUUID() + "@sessions.test";
        users.ensureUserExists(email, "Session Test", null);
        return email;
    }
}
