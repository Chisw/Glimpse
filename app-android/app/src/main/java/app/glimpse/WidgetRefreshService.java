package app.glimpse;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;
import android.os.PersistableBundle;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

public final class WidgetRefreshService extends JobService {
    private static final String ID = "widgetId";
    private static final String NAMES = "queries";
    private final Map<Integer, Refresh> jobs = new HashMap<>();

    private static int jobId(int widgetId, boolean recurring) {
        return widgetId * 2 + (recurring ? 0 : 1);
    }

    private static JobScheduler scheduler(Context context) {
        return (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
    }

    static void schedule(Context context, int widgetId, JSONObject widget) {
        JSONObject queries = WidgetQueries.object(widget, "queryBindings");
        int period = widget.optInt("interval");
        if (queries.length() == 0 || period <= 0) {
            scheduler(context).cancel(jobId(widgetId, true));
            return;
        }
        long milliseconds = Math.max(15, period) * 60_000L;
        JobInfo.Builder job = builder(context, widgetId, true, null).setPersisted(true);
        if (android.os.Build.VERSION.SDK_INT >= 24) {
            job.setPeriodic(milliseconds, Math.max(5 * 60_000L, milliseconds / 10));
        } else {
            job.setPeriodic(milliseconds);
        }
        for (Iterator<String> keys = queries.keys(); keys.hasNext();) {
            JSONObject query = QueryLibrary.read(context, queries.optJSONObject(keys.next()).optString("queryId"));
            if (query != null && query.has("url")) {
                job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
                break;
            }
        }
        scheduler(context).schedule(job.build());
    }

    static void restoreSchedule(Context context, int widgetId, JSONObject widget) {
        if (widget.optInt("interval") <= 0 || WidgetQueries.object(widget, "queryBindings").length() == 0) return;
        for (JobInfo pending : scheduler(context).getAllPendingJobs()) {
            if (pending.getId() == jobId(widgetId, true)) return;
        }
        schedule(context, widgetId, widget);
    }

    static boolean request(Context context, int widgetId, String[] names) {
        return scheduler(context).schedule(builder(context, widgetId, false, names)
                .setOverrideDeadline(0).build()) == JobScheduler.RESULT_SUCCESS;
    }

    static void cancel(Context context, int widgetId) {
        scheduler(context).cancel(jobId(widgetId, true));
        scheduler(context).cancel(jobId(widgetId, false));
    }

    private static JobInfo.Builder builder(Context context, int widgetId, boolean recurring, String[] names) {
        PersistableBundle extras = new PersistableBundle();
        extras.putInt(ID, widgetId);
        if (names != null) extras.putStringArray(NAMES, names);
        return new JobInfo.Builder(jobId(widgetId, recurring), new ComponentName(context, WidgetRefreshService.class))
                .setExtras(extras);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        int id = params.getExtras().getInt(ID);
        JSONObject saved = TemplateWidgetProvider.read(this, id);
        JSONObject queries = WidgetQueries.object(saved, "queryBindings");
        if (!TemplateWidgetProvider.ownsWidget(this, id) || queries.length() == 0) return false;
        for (Refresh job : jobs.values()) {
            if (job.widgetId == id) return false;
        }
        Refresh task = new Refresh(params, id, saved);
        jobs.put(params.getJobId(), task);
        task.worker = new Thread(() -> {
            try {
                String initial = saved.optString("data");
                JSONObject seed = initial.trim().isEmpty() ? new JSONObject() : new JSONObject(initial);
                String[] names = params.getExtras().getStringArray(NAMES);
                WidgetQueries.Result result = WidgetQueries.run(getApplicationContext(), queries, seed,
                        WidgetQueries.object(saved, "queryState"), names == null ? null : Arrays.asList(names));
                new android.os.Handler(getMainLooper()).post(() -> render(task, result));
            } catch (Exception failure) {
                new android.os.Handler(getMainLooper()).post(() -> finish(task, failure.getMessage()));
            }
        }, "widget-query");
        task.worker.start();
        return true;
    }

    private void render(Refresh task, WidgetQueries.Result result) {
        if (!active(task)) return;
        JSONObject fonts = FontLibrary.read(this);
        try {
            task.renderer = new TemplateRenderer(this, fonts);
            task.renderer.render(WidgetStyle.template(task.snapshot.optString("template"),
                    WidgetQueries.object(task.snapshot, "style")), result.data.toString(),
                    new TemplateRenderer.Callback() {
                        @Override
                        public void ready(String png, String name, String warning) {
                            if (!active(task)) return;
                            try {
                                JSONObject current = current(task);
                                if (current != null) {
                                    Bitmap bitmap = TemplateActivity.decode(png);
                                    if (bitmap == null) throw new IllegalStateException("无法生成小组件快照");
                                    current.put("data", result.data.toString()).put("queryState", result.state)
                                            .put("png", png).put("fontRevision", fonts.optString("revision"))
                                            .put("refreshedAt", System.currentTimeMillis());
                                    current.remove("lastError");
                                    TemplateWidgetProvider.save(WidgetRefreshService.this, task.widgetId, current);
                                    TemplateWidgetProvider.update(WidgetRefreshService.this,
                                            AppWidgetManager.getInstance(WidgetRefreshService.this),
                                            task.widgetId, bitmap, current.optString("name", name));
                                }
                                finish(task, null);
                            } catch (Exception failure) {
                                finish(task, failure.getMessage());
                            }
                        }

                        @Override
                        public void failed(String error) {
                            finish(task, error);
                        }
                    });
        } catch (org.json.JSONException | RuntimeException unavailable) {
            finish(task, "模板刷新需要 Android System WebView");
        }
    }

    private JSONObject current(Refresh task) {
        JSONObject current = TemplateWidgetProvider.read(this, task.widgetId);
        return TemplateWidgetProvider.ownsWidget(this, task.widgetId)
                && current.optString("configVersion").equals(task.snapshot.optString("configVersion")) ? current : null;
    }

    private boolean active(Refresh task) {
        return jobs.get(task.params.getJobId()) == task;
    }

    private void finish(Refresh task, String error) {
        if (!active(task)) return;
        if (error != null) {
            try {
                JSONObject current = current(task);
                if (current != null) {
                    current.put("lastError", error);
                    TemplateWidgetProvider.save(this, task.widgetId, current);
                }
            } catch (Exception ignored) {
                // A failed refresh keeps the last rendered snapshot.
            }
        }
        release(task);
        jobFinished(task.params, false);
    }

    private void release(Refresh task) {
        jobs.remove(task.params.getJobId());
        if (task.worker != null) task.worker.interrupt();
        if (task.renderer != null) task.renderer.close();
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        Refresh task = jobs.get(params.getJobId());
        if (task != null) release(task);
        return false;
    }

    @Override
    public void onDestroy() {
        for (Refresh task : new ArrayList<>(jobs.values())) release(task);
        super.onDestroy();
    }

    private static final class Refresh {
        final JobParameters params;
        final int widgetId;
        final JSONObject snapshot;
        Thread worker;
        TemplateRenderer renderer;

        Refresh(JobParameters params, int widgetId, JSONObject snapshot) {
            this.params = params;
            this.widgetId = widgetId;
            this.snapshot = snapshot;
        }
    }
}
