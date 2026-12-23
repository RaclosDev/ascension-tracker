package com.ascension.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class SavedReplyDtos {
    private SavedReplyDtos() { }

    public record SavedReply(UUID id, String body, Instant createdAt) { }

    /** As long as an answer to a check-in can be. */
    public record SaveRequest(@NotBlank @Size(max = 2000) String body) { }
}
