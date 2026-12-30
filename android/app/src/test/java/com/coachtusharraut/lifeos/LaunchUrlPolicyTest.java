package com.coachtusharraut.lifeos;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class LaunchUrlPolicyTest {
    @Test
    public void keepsTrustedWorkoutDeepLinks() {
        String deepLink = "https://tusharraut.web.app/?tab=workout&day=wed&autoplay=1&layout=landscape&source=calendar";
        assertEquals(deepLink, LaunchUrlPolicy.sanitizeUrl(deepLink));
        assertTrue(LaunchUrlPolicy.wantsLandscape(deepLink));
    }

    @Test
    public void keepsSecondaryFirebaseSiteAndDetectsDefaultRoot() {
        String secondary = "https://personal-mgmt-app.web.app/?tab=workout";
        assertEquals(secondary, LaunchUrlPolicy.sanitizeUrl(secondary));
        assertFalse(LaunchUrlPolicy.wantsLandscape(secondary));
    }

    @Test
    public void rejectsUntrustedOrNonHttpsUrls() {
        assertEquals(LaunchUrlPolicy.DEFAULT_URL, LaunchUrlPolicy.sanitizeUrl("http://tusharraut.web.app/"));
        assertEquals(LaunchUrlPolicy.DEFAULT_URL, LaunchUrlPolicy.sanitizeUrl("https://evil.example.com/phish"));
        assertEquals(LaunchUrlPolicy.DEFAULT_URL, LaunchUrlPolicy.sanitizeUrl("javascript:alert(1)"));
        assertEquals(LaunchUrlPolicy.DEFAULT_URL, LaunchUrlPolicy.sanitizeUrl(null));
    }
}
