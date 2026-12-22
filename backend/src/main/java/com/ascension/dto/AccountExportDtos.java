package com.ascension.dto;

import java.time.Instant;
import java.time.LocalDate;

/** Parts of the data export about the account itself. A restore never reads them back. */
public final class AccountExportDtos {

    private AccountExportDtos() {
    }

    /** One answer to a legal question; the list is the whole history. */
    public record Consent(String kind, boolean granted, String version, Instant at) {
    }

    public record Passkey(String name, Instant createdAt, Instant lastUsedAt) {
    }

    public record Payment(String plan, int amountCents, int vatCents, String currency, LocalDate periodStart,
                          LocalDate periodEnd, String method, String reference, Instant createdAt) {
    }
}
