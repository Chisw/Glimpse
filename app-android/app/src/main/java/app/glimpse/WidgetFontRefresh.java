package app.glimpse;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;

import org.json.JSONObject;

import java.io.IOException;

final class WidgetFontRefresh implements AutoCloseable {
    interface Complete {
        void finished(int updated, int failed);
    }

    private final Context context;
    private final AppWidgetManager manager;
    private final String revision;
    private final int[] widgetIds;
    private final Complete complete;
    private final TemplateRenderer renderer;
    private int position;
    private int updated;
    private int failed;

    WidgetFontRefresh(Context context, JSONObject fonts, int[] widgetIds, Complete complete) {
        this.context = context;
        this.manager = AppWidgetManager.getInstance(context);
        this.revision = fonts.optString("revision");
        this.widgetIds = widgetIds;
        this.complete = complete;
        renderer = new TemplateRenderer(context, fonts);
    }

    static int[] pending(Context context, String revision) {
        int[] candidates = AppWidgetManager.getInstance(context)
                .getAppWidgetIds(new ComponentName(context, TemplateWidgetProvider.class));
        int[] pending = new int[candidates.length];
        int count = 0;
        for (int id : candidates) {
            JSONObject saved = TemplateWidgetProvider.read(context, id);
            if (saved.has("template") && !revision.equals(saved.optString("fontRevision"))) {
                pending[count++] = id;
            }
        }
        return java.util.Arrays.copyOf(pending, count);
    }

    void start() {
        next();
    }

    private void next() {
        while (position < widgetIds.length) {
            int id = widgetIds[position++];
            JSONObject saved = TemplateWidgetProvider.read(context, id);
            String template = saved.optString("template");
            String data = saved.optString("data");
            if (template.isEmpty() || revision.equals(saved.optString("fontRevision"))) continue;
            String styled;
            try {
                styled = WidgetStyle.template(template, WidgetQueries.object(saved, "style"));
            } catch (org.json.JSONException error) {
                failed++;
                continue;
            }
            renderer.render(styled, data, new TemplateRenderer.Callback() {
                @Override
                public void ready(String png, String name, String warning) {
                    try {
                        // A widget may have been removed or edited while this snapshot was rendering.
                        JSONObject current = TemplateWidgetProvider.read(context, id);
                        if (TemplateWidgetProvider.ownsWidget(context, id)
                                && template.equals(current.optString("template"))
                                && data.equals(current.optString("data"))
                                && saved.optString("configVersion").equals(current.optString("configVersion"))
                                && revision.equals(FontLibrary.read(context).optString("revision"))) {
                            Bitmap rendered = TemplateActivity.decode(png);
                            if (rendered == null) throw new IOException("无法生成模板图片");
                            current.put("png", png).put("fontRevision", revision);
                            TemplateWidgetProvider.save(context, id, current);
                            TemplateWidgetProvider.update(context, manager, id, rendered, name);
                            updated++;
                        }
                    } catch (IOException | org.json.JSONException | RuntimeException error) {
                        failed++;
                    }
                    next();
                }

                @Override
                public void failed(String message) {
                    failed++;
                    next();
                }
            });
            return;
        }
        close();
        complete.finished(updated, failed);
    }

    @Override
    public void close() {
        renderer.close();
    }
}
