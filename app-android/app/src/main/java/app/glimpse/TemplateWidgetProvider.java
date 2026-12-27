package app.glimpse;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.util.AtomicFile;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

public final class TemplateWidgetProvider extends AppWidgetProvider {
    private static final String PINNED = "app.glimpse.WIDGET_PINNED";
    static boolean ownsWidget(Context context, int id) {
        AppWidgetProviderInfo info = AppWidgetManager.getInstance(context).getAppWidgetInfo(id);
        return info != null && new ComponentName(context, TemplateWidgetProvider.class).equals(info.provider);
    }

    private static AtomicFile snapshot(Context context, int id) {
        return new AtomicFile(new File(context.getFilesDir(), "template-widget-" + id + ".json"));
    }

    static JSONObject read(Context context, int id) {
        try {
            return new JSONObject(new String(snapshot(context, id).readFully(), StandardCharsets.UTF_8));
        } catch (IOException | org.json.JSONException ignored) {
            return new JSONObject();
        }
    }

    static void save(Context context, int id, JSONObject config) throws IOException {
        AtomicFile file = snapshot(context, id);
        FileOutputStream out = file.startWrite();
        try {
            out.write(config.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException | RuntimeException error) {
            file.failWrite(out);
            throw error;
        }
    }

    static void update(Context context, AppWidgetManager manager, int id, Bitmap bitmap, String name) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.template_widget);
        views.setViewVisibility(R.id.template_placeholder, bitmap == null ? View.VISIBLE : View.GONE);
        views.setImageViewBitmap(R.id.template_image, bitmap);
        views.setContentDescription(R.id.template_card, bitmap == null ? "待配置小组件" : name);
        // Clear the whole-card click handler when the Launcher reapplies an existing view.
        views.setOnClickPendingIntent(R.id.template_card, null);
        manager.updateAppWidget(id, views);
    }

    static Intent pinCallback(Context context, String savedId) {
        return new Intent(context, TemplateWidgetProvider.class)
                .setAction(PINNED).setData(Uri.parse("glimpse://saved-widget/" + savedId))
                .putExtra(WidgetLibrary.EXTRA_ID, savedId);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (PINNED.equals(intent.getAction())) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            if (!ownsWidget(context, id) || read(context, id).has("template")) return;
            String savedId = intent.getStringExtra(WidgetLibrary.EXTRA_ID);
            JSONObject config = WidgetLibrary.read(context, savedId);
            if (!config.has("template")) return;
            try {
                save(context, id, config);
                WidgetRefreshService.schedule(context, id, config);
                update(context, AppWidgetManager.getInstance(context), id,
                        TemplateActivity.decode(config.optString("png")), config.optString("name"));
            } catch (IOException failure) {
                android.util.Log.e("Glimpse", "Unable to save pinned widget", failure);
            }
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            JSONObject config = read(context, id);
            WidgetRefreshService.restoreSchedule(context, id, config);
            update(context, manager, id, TemplateActivity.decode(config.optString("png")), config.optString("name"));
        }
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        for (int id : ids) {
            WidgetRefreshService.cancel(context, id);
            snapshot(context, id).delete();
        }
    }
}
