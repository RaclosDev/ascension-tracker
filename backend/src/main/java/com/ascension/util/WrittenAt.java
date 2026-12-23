package com.ascension.util;

import java.time.Instant;

/**
 * When something was written down on the device. It says how long ago, not at what time: the clock of the
 * device may be wrong.
 */
public final class WrittenAt {

    private static final long MAX_SECONDS = 10L * 366 * 24 * 60 * 60;

    private WrittenAt() {
    }

    public static Instant ago(long seconds) {
        return Instant.now().minusSeconds(Math.clamp(seconds, 0, MAX_SECONDS));
    }

    /** What is saved was written after this: what arrives late does not replace it. */
    public static boolean isNewer(Instant saved, Instant arriving) {
        return saved != null && saved.isAfter(arriving);
    }
}
