package app.ambulando.feedreader;

import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/**
 * Reports the Material You accent colours on Android 12+ (API 31), which the web app applies to
 * the Ionic primary colour. Older versions report that dynamic colour is unavailable.
 */
@CapacitorPlugin(name = "DynamicColor")
public class DynamicColorPlugin extends Plugin {

    @PluginMethod
    public void getColors(PluginCall call) {
        JSObject result = new JSObject();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            result.put("available", false);
            call.resolve(result);
            return;
        }
        result.put("available", true);
        result.put("light", toHex(getContext().getColor(android.R.color.system_accent1_600)));
        result.put("dark", toHex(getContext().getColor(android.R.color.system_accent1_200)));
        call.resolve(result);
    }

    private static String toHex(int color) {
        return String.format(Locale.US, "#%06X", color & 0xFFFFFF);
    }
}
