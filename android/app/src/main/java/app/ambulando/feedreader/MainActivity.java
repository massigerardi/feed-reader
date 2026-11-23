package app.ambulando.feedreader;

import android.content.res.Configuration;
import android.os.Bundle;
import android.view.Window;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DynamicColorPlugin.class);
        super.onCreate(savedInstanceState);
        // Android 15+ enforces edge-to-edge. This turns it on for API 26-34 too, so the WebView
        // draws behind transparent system bars and SystemBars hands the insets to CSS.
        EdgeToEdge.enable(this);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // SystemBars resolves style DEFAULT once and re-applies that resolved style on configuration
        // changes, which leaves dark icons on a dark bar after a dark-mode switch. Re-resolve it.
        boolean night = (newConfig.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        Window window = getWindow();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!night);
        controller.setAppearanceLightNavigationBars(!night);
    }
}
