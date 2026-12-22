package com.ascension.service;

import com.ascension.dto.ConsentDtos.Kind;
import com.ascension.dto.UserSettingsDTO;
import com.ascension.exception.HealthConsentRequiredException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Objects;

/**
 * The profile mixes preferences with body data, so its path cannot be closed as a whole like the
 * others in ConsentInterceptor: only new body data needs the consent.
 */
@Component
public class HealthDataConsent {

    private final ConsentService consents;
    private final SettingsService settings;
    private final boolean enforce;

    public HealthDataConsent(ConsentService consents, SettingsService settings,
                             @Value("${app.consent.enforce:true}") boolean enforce) {
        this.consents = consents;
        this.settings = settings;
        this.enforce = enforce;
    }

    public void requireFor(String email, UserSettingsDTO change) {
        if (!enforce || !addsBodyData(change, settings.getSettings(email)) || consents.isGranted(email, Kind.HEALTH_DATA)) {
            return;
        }
        throw new HealthConsentRequiredException();
    }

    static boolean addsBodyData(UserSettingsDTO change, UserSettingsDTO stored) {
        UserSettingsDTO old = stored != null ? stored : new UserSettingsDTO();
        return differs(change.getStartWeight(), old.getStartWeight())
                || differs(change.getGoalWeight(), old.getGoalWeight())
                || differs(change.getHeightCm(), old.getHeightCm())
                || differs(change.getAge(), old.getAge())
                || differs(change.getSex(), old.getSex());
    }

    private static boolean differs(Object sent, Object stored) {
        return sent != null && !Objects.equals(sent, stored);
    }
}
