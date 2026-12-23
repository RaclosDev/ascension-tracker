package com.ascension.service;

import com.ascension.dto.SavedReplyDtos.SavedReply;
import com.ascension.exception.EntityNotFoundException;
import com.ascension.exception.InvalidInputException;
import com.ascension.util.Emails;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/** The texts a coach keeps to answer the weekly check-ins: only theirs, never tied to a client. */
@Service
@RequiredArgsConstructor
public class CoachSavedReplyService {
    static final int MAX_REPLIES = 50;
    private static final RowMapper<SavedReply> ROW = (rs, n) -> new SavedReply(
            rs.getObject("id", UUID.class), rs.getString("body"), rs.getTimestamp("created_at").toInstant());

    private final JdbcTemplate jdbc;
    private final CoachService coaches;

    @Transactional(readOnly = true)
    public List<SavedReply> list(String email) {
        return list(coaches.requireCoachId(email));
    }

    @Transactional(readOnly = true)
    public List<SavedReply> exportFor(String email) {
        return jdbc.query("""
                SELECT r.* FROM coach_saved_replies r JOIN users u ON u.id = r.coach_user_id
                WHERE u.email = ? ORDER BY r.created_at DESC, r.id""", ROW, Emails.normalize(email));
    }

    /** The same text twice is kept once. */
    @Transactional
    public List<SavedReply> save(String email, String body) {
        UUID coach = coaches.requireCoachId(email);
        // One at a time per coach, or two at once would both fit under the limit.
        jdbc.queryForObject("SELECT user_id FROM coach_profiles WHERE user_id = ? FOR UPDATE", UUID.class, coach);
        String text = body.strip();
        if (text.isEmpty()) throw new InvalidInputException("Escribe la respuesta que quieres guardar");
        List<SavedReply> saved = list(coach);
        if (saved.stream().anyMatch(reply -> reply.body().equals(text))) return saved;
        if (saved.size() >= MAX_REPLIES) {
            throw new InvalidInputException("Puedes guardar hasta " + MAX_REPLIES + " respuestas. Borra alguna para añadir otra.");
        }
        jdbc.update("INSERT INTO coach_saved_replies (id, coach_user_id, body) VALUES (?, ?, ?)", UUID.randomUUID(), coach, text);
        return list(coach);
    }

    @Transactional
    public void delete(String email, UUID id) {
        if (jdbc.update("DELETE FROM coach_saved_replies WHERE id = ? AND coach_user_id = ?", id, coaches.requireCoachId(email)) == 0) {
            throw new EntityNotFoundException("Respuesta no encontrada");
        }
    }

    private List<SavedReply> list(UUID coach) {
        return jdbc.query("SELECT * FROM coach_saved_replies WHERE coach_user_id = ? ORDER BY created_at DESC, id", ROW, coach);
    }
}
