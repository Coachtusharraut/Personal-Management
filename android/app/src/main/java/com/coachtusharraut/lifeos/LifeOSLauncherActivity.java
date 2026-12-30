package com.coachtusharraut.lifeos;

import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Bundle;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

public class LifeOSLauncherActivity extends LauncherActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        Uri launchUri = getLaunchingUrl();
        if (LaunchUrlPolicy.wantsLandscape(launchUri == null ? null : launchUri.toString())) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
        super.onCreate(savedInstanceState);
    }

    @Override
    protected Uri getLaunchingUrl() {
        Uri uri = super.getLaunchingUrl();
        String safe = LaunchUrlPolicy.sanitizeUrl(uri == null ? null : uri.toString());
        return Uri.parse(safe);
    }
}
