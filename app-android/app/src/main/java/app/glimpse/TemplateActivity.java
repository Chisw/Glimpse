package app.glimpse;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.util.Base64;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class TemplateActivity extends GlimpseActivity {
    static final String EXTRA_PICK_ON_START = "app.glimpse.pickTemplate";
    private static final int PICK_TEMPLATE = 10;
    private static final int PICK_LIBRARY_TEMPLATE = 12;
    private static final int EDIT_QUERIES = 13;
    private static final int MAX_FILE_BYTES = 6 * 1024 * 1024;
    private int widgetId;
    private String savedWidgetId;
    private String templateId;
    private int generation;
    private String json = "";
    private String renderedData = "";
    private JSONObject snapshot;
    private JSONObject queries = new JSONObject();
    private JSONObject queryState = new JSONObject();
    private int refreshInterval;
    private boolean needsQueryPreview;
    private String instanceName = "";
    private EditText nameField;
    private EditText fontField;
    private EditText backgroundField;
    private Bitmap bitmap;
    private TemplateRenderer renderer;
    private EditText data;
    private ImageView preview;
    private TextView status;
    private Button save;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setResult(RESULT_CANCELED);
        widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID);
        savedWidgetId = getIntent().getStringExtra(WidgetLibrary.EXTRA_ID);
        if ((hasDesktopWidget() && !TemplateWidgetProvider.ownsWidget(this, widgetId))
                || (!hasDesktopWidget() && AppWidgetManager.ACTION_APPWIDGET_CONFIGURE.equals(getIntent().getAction()))) {
            finish();
            return;
        }

        LinearLayout content = detailPage(savedWidgetId != null ? "配置小组件" : hasDesktopWidget() ? "配置桌面模板" : "Web 模板预览");
        LinearLayout previewCard = surface(content, Color.WHITE, 20, BORDER);
        previewCard.setPadding(dp(16), dp(14), dp(16), dp(14));
        label(previewCard, "模板预览", 16, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        if (isWidget()) {
            nameField = new EditText(this);
            nameField.setSingleLine(true);
            nameField.setHint("小组件名称（可选）");
            previewCard.addView(nameField, new LinearLayout.LayoutParams(-1, -2));
            fontField = styleField(previewCard, "小组件字体（可选）");
            backgroundField = styleField(previewCard, "小组件背景色（如 #29263d）");
        }
        status = label(previewCard, savedWidgetId != null ? "请先选择模板" : "选择 Web 设计器导出的模板文件", 14, MUTED, 5);
        status.setAccessibilityLiveRegion(android.view.View.ACCESSIBILITY_LIVE_REGION_POLITE);
        preview = new ImageView(this);
        preview.setScaleType(ImageView.ScaleType.FIT_CENTER);
        preview.setVisibility(android.view.View.GONE);
        LinearLayout.LayoutParams previewParams = new LinearLayout.LayoutParams(-1, dp(220));
        previewParams.topMargin = dp(12);
        previewCard.addView(preview, previewParams);
        if (isWidget()) action(previewCard, "选择模板", false, this::pickLibraryTemplate);
        if (savedWidgetId == null) action(previewCard, "选择设计器导出的 JSON", false, this::pickTemplate);

        LinearLayout dataCard = surface(content, Color.WHITE, 20, BORDER);
        dataCard.setPadding(dp(16), dp(14), dp(16), dp(14));
        label(dataCard, isWidget() ? "查询与预览数据" : "模板预览数据", 16, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        data = new EditText(this);
        data.setHint("填写 JSON，留空使用模拟数据");
        data.setTextSize(14);
        data.setTextColor(INK);
        data.setHintTextColor(MUTED);
        data.setTypeface(Typeface.MONOSPACE);
        data.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
                | android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        data.setMinLines(2);
        data.setMaxLines(7);
        data.setSaveEnabled(false);
        data.setPadding(dp(12), dp(10), dp(12), dp(10));
        data.setBackground(shape(SURFACE, 12, BORDER));
        LinearLayout.LayoutParams dataParams = new LinearLayout.LayoutParams(-1, -2);
        dataParams.topMargin = dp(10);
        dataCard.addView(data, dataParams);
        if (isWidget()) {
            action(dataCard, "选择查询与字段映射", false, () -> {
                if (json.isEmpty()) status.setText("请先选择模板");
                else editQueries();
            });
            action(dataCard, "执行查询并预览", false, this::runQueries);
        }
        action(dataCard, "更新预览", false, this::render);
        save = action(content, savedWidgetId != null ? "保存小组件" : hasDesktopWidget() ? "应用到桌面" : "保存到模板库", true, this::save);
        save.setEnabled(false);

        templateId = getIntent().getStringExtra(TemplateLibrary.EXTRA_ID);
        JSONObject saved = hasDesktopWidget() ? TemplateWidgetProvider.read(this, widgetId)
                : savedWidgetId != null ? WidgetLibrary.read(this, savedWidgetId) : TemplateLibrary.read(this, templateId);
        if (isWidget()) {
            queries = WidgetQueries.object(saved, "queryBindings");
            queryState = WidgetQueries.object(saved, "queryState");
            refreshInterval = saved.optInt("interval");
            nameField.setText(saved.optString("instanceName"));
            JSONObject style = WidgetQueries.object(saved, "style");
            fontField.setText(style.optString("font"));
            backgroundField.setText(style.optString("background"));
        }
        setTemplate(saved);

        if (state == null && savedWidgetId != null && json.isEmpty()) {
            pickLibraryTemplate();
        } else if (state == null && !isWidget() && getIntent().getBooleanExtra(EXTRA_PICK_ON_START, false)) {
            pickTemplate();
        }
    }

    private EditText styleField(LinearLayout card, String hint) {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setHint(hint);
        card.addView(input, new LinearLayout.LayoutParams(-1, -2));
        return input;
    }

    private JSONObject style() throws org.json.JSONException {
        return isWidget() ? WidgetStyle.preferences(fontField.getText().toString().trim(),
                backgroundField.getText().toString().trim()) : new JSONObject();
    }

    private void pickLibraryTemplate() {
        startActivityForResult(new Intent(this, TemplatePickerActivity.class), PICK_LIBRARY_TEMPLATE);
    }

    private void editQueries() {
        startActivityForResult(new Intent(this, WidgetQueriesActivity.class)
                .putExtra(WidgetQueriesActivity.EXTRA_BINDINGS, queries.toString())
                .putExtra(WidgetQueriesActivity.EXTRA_FIELDS, templateFields())
                .putExtra(WidgetQueriesActivity.EXTRA_INTERVAL, refreshInterval), EDIT_QUERIES);
    }

    private void pickTemplate() {
        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_TEMPLATE);
    }

    private void setTemplate(JSONObject saved) {
        json = saved.optString("template");
        data.setText(saved.optString("data"));
        if (!json.isEmpty()) render();
    }

    private static final java.util.regex.Pattern FIELD_REFERENCE = java.util.regex.Pattern.compile("\\$\\{([^{}]+)\\}");

    private String[] templateFields() {
        java.util.Set<String> paths = new java.util.TreeSet<>();
        try {
            JSONObject template = new JSONObject(json);
            collectSampleFields(WidgetQueries.object(template, "mockData"), "", paths, 0);
            java.util.Iterator<String> fallbacks = WidgetQueries.object(template, "fieldFallbacks").keys();
            while (fallbacks.hasNext()) addTemplateField(paths, fallbacks.next());
            collectReferences(template.opt("root"), paths, 0);
        } catch (org.json.JSONException ignored) {
            // A template without sample fields can still accept manual field mappings.
        }
        return paths.toArray(new String[0]);
    }

    private static void collectSampleFields(JSONObject data, String prefix, java.util.Set<String> paths, int depth) {
        if (depth > 12) return;
        for (java.util.Iterator<String> keys = data.keys(); keys.hasNext();) {
            String key = keys.next();
            String path = prefix + key;
            addTemplateField(paths, path);
            JSONObject nested = data.optJSONObject(key);
            if (nested != null) collectSampleFields(nested, path + ".", paths, depth + 1);
        }
    }

    private static void collectReferences(Object value, java.util.Set<String> paths, int depth) {
        if (depth > 80) return;
        if (value instanceof JSONObject) {
            JSONObject object = (JSONObject) value;
            addTemplateField(paths, object.optString("binding"));
            if ("binding".equals(object.optString("type"))) addTemplateField(paths, object.optString("key"));
            for (java.util.Iterator<String> keys = object.keys(); keys.hasNext();) {
                collectReferences(object.opt(keys.next()), paths, depth + 1);
            }
        } else if (value instanceof org.json.JSONArray) {
            org.json.JSONArray array = (org.json.JSONArray) value;
            for (int i = 0; i < array.length(); i++) collectReferences(array.opt(i), paths, depth + 1);
        } else if (value instanceof String) {
            java.util.regex.Matcher matcher = FIELD_REFERENCE.matcher((String) value);
            while (matcher.find()) addTemplateField(paths, matcher.group(1));
        }
    }

    private static void addTemplateField(java.util.Set<String> fields, String path) {
        if (fields.size() < 200 && !path.startsWith("$") && path.indexOf('.') > 0
                && WidgetQueries.fieldPath(path)) fields.add(path);
    }

    private void clearBindings() {
        queries = new JSONObject();
        queryState = new JSONObject();
        needsQueryPreview = false;
    }

    private void runQueries() {
        if (queries.length() == 0) {
            status.setText("请先添加查询");
            return;
        }
        int token = ++generation;
        needsQueryPreview = true;
        save.setEnabled(false);
        status.setText("正在执行查询…");
        String current = data.getText().toString();
        JSONObject configured = queries;
        JSONObject previous = queryState;
        new Thread(() -> {
            try {
                JSONObject input = current.trim().isEmpty() ? new JSONObject() : new JSONObject(current);
                WidgetQueries.Result result = WidgetQueries.run(getApplicationContext(), configured, input, previous, null);
                runOnUiThread(() -> {
                    if (isDestroyed() || generation != token) return;
                    needsQueryPreview = false;
                    queryState = result.state;
                    data.setText(result.data.toString());
                    render();
                });
            } catch (Exception failure) {
                runOnUiThread(() -> {
                    if (!isDestroyed() && generation == token) status.setText(failure.getMessage());
                });
            }
        }, "query-preview").start();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!json.isEmpty() && (renderer == null
                || !renderer.fontRevision().equals(FontLibrary.read(this).optString("revision")))) {
            render();
        }
    }

    private boolean isWidget() {
        return savedWidgetId != null || hasDesktopWidget();
    }

    private boolean hasDesktopWidget() {
        return widgetId != AppWidgetManager.INVALID_APPWIDGET_ID;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        if (result != RESULT_OK || intent == null) return;
        if (request == EDIT_QUERIES) {
            try {
                JSONObject configured = new JSONObject(intent.getStringExtra(WidgetQueriesActivity.EXTRA_BINDINGS));
                JSONObject retained = new JSONObject();
                String current = data.getText().toString();
                JSONObject retainedData = current.trim().isEmpty() ? new JSONObject() : new JSONObject(current);
                boolean changed = queries.length() != configured.length();
                for (java.util.Iterator<String> names = queries.keys(); names.hasNext();) {
                    String name = names.next();
                    JSONObject before = queries.optJSONObject(name);
                    JSONObject after = configured.optJSONObject(name);
                    if (after == null || !before.toString().equals(after.toString())) {
                        changed = true;
                        retainedData.remove(name);
                    }
                    if (after != null && before.optString("queryId").equals(after.optString("queryId"))
                            && queryState.has(name)) {
                        retained.put(name, queryState.get(name));
                    }
                }
                if (!current.trim().isEmpty()) data.setText(retainedData.toString());
                queryState = retained;
                queries = configured;
                refreshInterval = intent.getIntExtra(WidgetQueriesActivity.EXTRA_INTERVAL, 0);
                needsQueryPreview = queries.length() > 0 && (changed || needsQueryPreview);
                if (needsQueryPreview) {
                    ++generation;
                    save.setEnabled(false);
                    status.setText("查询绑定已更新，请执行查询并预览");
                } else {
                    render();
                }
            } catch (Exception failure) {
                status.setText("查询配置无效");
            }
            return;
        }
        if (request == PICK_LIBRARY_TEMPLATE) {
            JSONObject selected = TemplateLibrary.read(this, intent.getStringExtra(TemplateLibrary.EXTRA_ID));
            if (!json.equals(selected.optString("template"))) clearBindings();
            else return;
            setTemplate(selected);
            if (savedWidgetId != null && !json.isEmpty()) editQueries();
            return;
        }
        if (request != PICK_TEMPLATE || intent.getData() == null) return;
        int importGeneration = ++generation;
        save.setEnabled(false);
        status.setText("正在读取模板…");
        new Thread(() -> {
            try (InputStream stream = getContentResolver().openInputStream(intent.getData())) {
                if (stream == null) throw new IOException("无法读取文件");
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int length;
                while ((length = stream.read(buffer)) != -1) {
                    if (output.size() + length > MAX_FILE_BYTES) throw new IOException("模板文件不得超过 6 MiB");
                    output.write(buffer, 0, length);
                }
                String imported = new String(output.toByteArray(), StandardCharsets.UTF_8);
                if (imported.startsWith("\uFEFF")) imported = imported.substring(1);
                final String template = imported;
                runOnUiThread(() -> {
                    if (isDestroyed() || importGeneration != generation) return;
                    templateId = null;
                    if (!json.equals(template)) {
                        clearBindings();
                        json = template;
                        data.setText("");
                    }
                    render();
                });
            } catch (IOException | SecurityException error) {
                runOnUiThread(() -> {
                    if (!isDestroyed() && importGeneration == generation) status.setText(error.getMessage());
                });
            }
        }, "template-import").start();
    }

    private void render() {
        if (json.isEmpty()) return;
        int token = ++generation;
        save.setEnabled(false);
        snapshot = null;
        bitmap = null;
        preview.setImageDrawable(null);
        preview.setVisibility(android.view.View.GONE);
        status.setText("正在渲染模板…");
        renderedData = data.getText().toString();
        JSONObject fonts = FontLibrary.read(this);
        String revision = fonts.optString("revision");
        try {
            if (renderer == null || !renderer.fontRevision().equals(revision)) {
                if (renderer != null) renderer.close();
                renderer = null;
                renderer = new TemplateRenderer(this, fonts);
            }
            JSONObject style = style();
            renderer.render(WidgetStyle.template(json, style), renderedData, new TemplateRenderer.Callback() {
                @Override
                public void ready(String png, String name, String warning) {
                    if (isDestroyed() || token != generation) return;
                    bitmap = decode(png);
                    if (bitmap == null) {
                        status.setText("无法生成模板图片");
                        return;
                    }
                    try {
                        snapshot = new JSONObject().put("template", json).put("data", renderedData)
                                .put("png", png).put("name", name).put("fontRevision", revision).put("style", style);
                        preview.setVisibility(android.view.View.VISIBLE);
                        preview.setImageBitmap(bitmap);
                        preview.setContentDescription(name);
                        status.setText(warning.isEmpty() ? name : name + "\n" + warning);
                        save.setEnabled(!needsQueryPreview);
                    } catch (org.json.JSONException error) {
                        status.setText("无法准备模板配置");
                    }
                }

                @Override
                public void failed(String message) {
                    if (!isDestroyed() && token == generation) status.setText(message);
                }
            });
        } catch (org.json.JSONException | IllegalArgumentException invalid) {
            status.setText(invalid.getMessage());
        } catch (RuntimeException unavailable) {
            status.setText("模板预览需要可用的 Android System WebView");
        }
    }

    private void save() {
        if (snapshot == null) return;
        if (needsQueryPreview) {
            status.setText("请先执行查询并预览");
            return;
        }
        if (!snapshot.optString("fontRevision").equals(FontLibrary.read(this).optString("revision"))) {
            render();
            return;
        }
        if (!renderedData.equals(data.getText().toString())) {
            status.setText("数据已修改，请先更新预览");
            return;
        }
        if (hasDesktopWidget() && !TemplateWidgetProvider.ownsWidget(this, widgetId)) {
            finish();
            return;
        }
        try {
            if (!style().toString().equals(WidgetQueries.object(snapshot, "style").toString())) {
                status.setText("外观已修改，请先更新预览");
                return;
            }
            if (isWidget()) {
                instanceName = nameField.getText().toString().trim();
                snapshot.put("queryBindings", queries).put("queryState", queryState).put("interval", refreshInterval)
                        .put("instanceName", instanceName).put("configVersion", java.util.UUID.randomUUID().toString());
                if (!instanceName.isEmpty()) snapshot.put("name", instanceName);
                if (savedWidgetId != null) {
                    WidgetLibrary.save(this, savedWidgetId, snapshot);
                    finish();
                    return;
                }
                TemplateWidgetProvider.save(this, widgetId, snapshot);
                WidgetRefreshService.schedule(this, widgetId, snapshot);
                TemplateWidgetProvider.update(this, AppWidgetManager.getInstance(this), widgetId,
                        bitmap, snapshot.optString("name"));
                setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
                finish();
            } else {
                if (templateId == null) templateId = TemplateLibrary.newId();
                TemplateLibrary.save(this, templateId, snapshot);
                finish();
            }
        } catch (IOException | org.json.JSONException | RuntimeException error) {
            status.setText("无法保存配置 · " + error.getMessage());
        }
    }

    static Bitmap decode(String png) {
        return decode(png, 1);
    }

    static Bitmap decode(String png, int sampleSize) {
        if (png.isEmpty()) return null;
        try {
            byte[] bytes = Base64.decode(png, Base64.DEFAULT);
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = sampleSize;
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    @Override
    protected void onDestroy() {
        if (renderer != null) renderer.close();
        super.onDestroy();
    }
}
