package app.glimpse;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public final class DemoWidgetProvider extends AppWidgetProvider {
    private static final String ACTION_NEXT = "app.glimpse.action.NEXT";
    private static final String PREFS = "demo_widgets";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        for (int widgetId : widgetIds) {
            render(context, manager, widgetId);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (!ACTION_NEXT.equals(intent.getAction())) {
            return;
        }

        int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID
                || manager.getAppWidgetInfo(widgetId) == null) {
            return;
        }

        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        int next = (prefs.getInt(key(widgetId), 0) + 1) % DemoEntries.ALL.length;
        prefs.edit().putInt(key(widgetId), next).apply();
        render(context, manager, widgetId);
    }

    @Override
    public void onDeleted(Context context, int[] widgetIds) {
        SharedPreferences.Editor editor = context.getSharedPreferences(PREFS,
                Context.MODE_PRIVATE).edit();
        for (int widgetId : widgetIds) {
            editor.remove(key(widgetId));
        }
        editor.apply();
    }

    private static String key(int widgetId) {
        return "entry_" + widgetId;
    }

    private static void render(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        int index = prefs.getInt(key(widgetId), 0);
        String[] entry = DemoEntries.ALL[(index % DemoEntries.ALL.length + DemoEntries.ALL.length) % DemoEntries.ALL.length];
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.demo_widget);
        views.setTextViewText(R.id.word, entry[0]);
        views.setTextViewText(R.id.pronunciation, entry[1]);
        views.setTextViewText(R.id.meaning, entry[2]);
        views.setTextViewText(R.id.example, entry[3]);
        views.setContentDescription(R.id.widget_card, entry[0] + "，" + entry[2] + "。点击切换词条");

        Intent next = new Intent(context, DemoWidgetProvider.class)
                .setAction(ACTION_NEXT)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        // Distinct request codes keep separate widget instances from sharing a click target.
        PendingIntent click = PendingIntent.getBroadcast(context, widgetId, next,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_card, click);
        manager.updateAppWidget(widgetId, views);
    }
}
