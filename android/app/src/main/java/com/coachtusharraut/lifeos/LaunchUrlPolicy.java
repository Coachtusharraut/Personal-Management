package com.coachtusharraut.lifeos;

import java.net.URI;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public final class LaunchUrlPolicy {
    public static final String DEFAULT_URL = "https://tusharraut.web.app/";

    private static final Set<String> ALLOWED_HOSTS = new HashSet<>(Arrays.asList(
            "tusharraut.web.app",
            "tusharraut.firebaseapp.com",
            "personal-mgmt-app.web.app",
            "personal-mgmt-app.firebaseapp.com"
    ));

    private LaunchUrlPolicy() {
    }

    public static String sanitizeUrl(String candidate) {
        if (candidate == null || candidate.trim().isEmpty()) {
            return DEFAULT_URL;
        }
        try {
            URI parsed = URI.create(candidate.trim());
            String scheme = parsed.getScheme() == null ? "" : parsed.getScheme().toLowerCase(Locale.ROOT);
            String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase(Locale.ROOT);
            if ("https".equals(scheme) && ALLOWED_HOSTS.contains(host)) {
                return candidate.trim();
            }
        } catch (IllegalArgumentException ignored) {
            return DEFAULT_URL;
        }
        return DEFAULT_URL;
    }

    public static boolean wantsLandscape(String candidate) {
        if (candidate == null) {
            return false;
        }
        try {
            String query = URI.create(candidate.trim()).getQuery();
            if (query == null) {
                return false;
            }
            for (String param : query.split("&")) {
                if ("layout=landscape".equalsIgnoreCase(param) || "autoplay=1".equalsIgnoreCase(param)) {
                    return true;
                }
            }
        } catch (IllegalArgumentException ignored) {
            return false;
        }
        return false;
    }
}
