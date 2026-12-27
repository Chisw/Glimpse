package app.glimpse;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;

public final class WidgetQueriesActivity extends GlimpseActivity {
    static final String EXTRA_BINDINGS = "queryBindings";
    static final String EXTRA_FIELDS = "templateFields";
    static final String EXTRA_INTERVAL = "interval";
    private JSONObject queries;
    private int interval;
    private static final String EXTRA_ID = "queryId";
    private static final String EXTRA_HTTP = "http";
    private boolean editingQuery;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (!getIntent().hasExtra(EXTRA_BINDINGS)) {
            edit(getIntent().getStringExtra(EXTRA_ID), getIntent().getBooleanExtra(EXTRA_HTTP, false));
            return;
        }
        try {
            String initial = getIntent().getStringExtra(EXTRA_BINDINGS);
            queries = new JSONObject(initial == null ? "{}" : initial);
        } catch (org.json.JSONException error) {
            queries = new JSONObject();
        }
        interval = getIntent().getIntExtra(EXTRA_INTERVAL, 0);
        showQueries();
    }

    static void showLibrary(GlimpseActivity host, LinearLayout body) {
        host.action(body, "新建 SQLite 查询", true,
                () -> openEditor(host, null, false));
        host.action(body, "新建 HTTP 查询", false,
                () -> openEditor(host, null, true));
        for (String id : QueryLibrary.ids(host)) {
            JSONObject query = QueryLibrary.read(host, id);
            if (query == null) continue;
            boolean http = query.has("url");
            String type = http ? "HTTP" : "SQLite";
            host.navigationRow(body, query.optString("name") + " · " + type,
                    R.drawable.nav_queries, () -> openEditor(host, id, http));
        }
    }

    private static void openEditor(GlimpseActivity host, String id, boolean http) {
        host.startActivity(new Intent(host, WidgetQueriesActivity.class)
                .putExtra(EXTRA_ID, id).putExtra(EXTRA_HTTP, http));
    }

    private void showQueries() {
        editingQuery = false;
        LinearLayout body = detailPage("查询与刷新");
        label(body, "刷新频率", 15, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        Spinner frequencies = spinner(body, WidgetQueries.INTERVAL_LABELS);
        for (int i = 0; i < WidgetQueries.INTERVALS.length; i++) {
            if (interval == WidgetQueries.INTERVALS[i]) frequencies.setSelection(i);
        }
        action(body, "绑定查询", true, () -> editBinding(null));
        for (Iterator<String> names = queries.keys(); names.hasNext();) {
            String name = names.next();
            String queryName = QueryLibrary.name(this, queries.optJSONObject(name).optString("queryId"));
            navigationRow(body, name + " → " + queryName, R.drawable.nav_sources, () -> editBinding(name));
        }
        action(body, "应用查询配置", true, () -> {
            interval = WidgetQueries.INTERVALS[frequencies.getSelectedItemPosition()];
            setResult(RESULT_OK, new Intent().putExtra(EXTRA_BINDINGS, queries.toString()).putExtra(EXTRA_INTERVAL, interval));
            finish();
        });
        frequencies.setOnItemSelectedListener(change(() ->
                interval = WidgetQueries.INTERVALS[frequencies.getSelectedItemPosition()]));
    }

    private void edit(String id, boolean http) {
        JSONObject saved = id == null ? new JSONObject() : QueryLibrary.read(this, id);
        if (saved == null) {
            finish();
            return;
        }
        LinearLayout body = detailPage(http ? "HTTP 查询" : "SQLite 查询");
        Spinner selectedSource;
        Spinner selectedTable;
        Spinner mode;
        List<DataSources.Source> sources;
        EditText sql;
        EditText key;
        EditText filterColumn;
        Spinner filterOperator;
        EditText filterValue;
        EditText start;
        EditText end;
        EditText url;
        Spinner method;
        EditText headers;
        EditText requestBody;
        JSONObject savedFields = WidgetQueries.object(saved, "resultFields");
        EditText queryName = input(body, "查询名称", saved.optString("name"));
        String[] methods = {"GET", "POST", "PUT", "PATCH", "DELETE"};
        String[] operators = {"=", "!=", ">", ">=", "<", "<=", "LIKE"};
        if (http) {
            selectedSource = selectedTable = mode = filterOperator = null;
            sources = java.util.Collections.emptyList();
            sql = key = filterColumn = filterValue = start = end = null;
            url = input(body, "HTTP 或 HTTPS 地址", saved.optString("url"));
            label(body, "请求方法", 14, MUTED, 12);
            method = spinner(body, methods);
            method.setSelection(Math.max(0, Arrays.asList(methods).indexOf(saved.optString("method"))));
            headers = input(body, "请求头 JSON（仅保存在本机）", WidgetQueries.object(saved, "headers").toString());
            requestBody = input(body, "请求体（可选）", saved.optString("body"));
            android.widget.TextView fields = label(body, describeFields(savedFields), 14, MUTED, 8);
            action(body, "预览字段", false, () -> {
                try {
                    JSONObject request = httpDefinition(url, method, headers, requestBody);
                    Runnable preview = () -> previewFields(request, fields);
                    if ("GET".equals(request.optString("method"))) preview.run();
                    else new android.app.AlertDialog.Builder(this)
                            .setMessage("预览会发送一次 " + request.optString("method") + " 请求")
                            .setNegativeButton("取消", null)
                            .setPositiveButton("发送", (dialog, which) -> preview.run()).show();
                } catch (Exception invalid) {
                    fields.setText(invalid.getMessage());
                }
            });
        } else {
            url = headers = requestBody = null;
            method = null;
            sources = DataSources.list(this);
            String[] names = new String[sources.size()];
            int chosen = 0;
            for (int i = 0; i < sources.size(); i++) {
                names[i] = sources.get(i).name;
                if (sources.get(i).id.equals(saved.optString("source"))) chosen = i;
            }
            label(body, "数据源", 14, MUTED, 12);
            selectedSource = spinner(body, names);
            label(body, "数据表", 14, MUTED, 12);
            selectedTable = spinner(body, new String[0]);
            if (!sources.isEmpty()) {
                selectedSource.setSelection(chosen);
                loadTables(selectedTable, sources.get(chosen), saved.optString("table"));
                final int initial = chosen;
                selectedSource.setOnItemSelectedListener(change(() -> {
                    int index = selectedSource.getSelectedItemPosition();
                    if (index >= 0) loadTables(selectedTable, sources.get(index),
                            index == initial ? saved.optString("table") : "");
                }));
            } else {
                label(body, "请先在「数据 → 数据源」导入数据", 14, MUTED, 0);
            }
            sql = input(body, "SQL（留空时查询所选表）", saved.optString("sql"));
            sql.setSingleLine(false);
            sql.setMinLines(3);
            sql.setTypeface(Typeface.MONOSPACE);
            android.widget.TextView fields = label(body, describeFields(savedFields), 14, MUTED, 8);
            action(body, "预览字段", false, () -> {
                try {
                    ++previewGeneration;
                    JSONObject selection = localSelection(sources, selectedSource, selectedTable, sql);
                    previewFields(selection, fields);
                } catch (Exception invalid) {
                    fields.setText(invalid.getMessage());
                }
            });
            label(body, "抽取规则", 14, MUTED, 12);
            mode = spinner(body, WidgetQueries.MODE_LABELS);
            mode.setSelection(Math.max(0, Arrays.asList(WidgetQueries.MODES).indexOf(saved.optString("mode"))));
            key = input(body, "主键或排序列（可选）", saved.optString("key"));
            filterColumn = input(body, "筛选字段（可选）", saved.optString("filterColumn"));
            filterOperator = spinner(body, operators);
            filterOperator.setSelection(Math.max(0, Arrays.asList(operators).indexOf(saved.optString("filterOperator"))));
            filterValue = input(body, "筛选值", saved.optString("filterValue"));
            start = input(body, "起始行（默认 1）", saved.optString("start"));
            end = input(body, "结束行（留空不限）", saved.optString("end"));
        }

        android.widget.TextView error = label(body, "", 14, MUTED, 8);
        android.widget.Button save = action(body, "保存查询", true, () -> {});
        save.setOnClickListener(view -> {
            try {
                String title = value(queryName);
                if (title.isEmpty()) throw new IllegalArgumentException("请输入查询名称");
                for (String existingId : QueryLibrary.ids(this)) {
                    if (!existingId.equals(id) && title.equalsIgnoreCase(QueryLibrary.name(this, existingId))) {
                        throw new IllegalArgumentException("查询名称已存在");
                    }
                }
                if (http) {
                    JSONObject query = httpDefinition(url, method, headers, requestBody);
                    String signature = query.toString();
                    if (signature.equals(previewSignature)) {
                        query.put("resultFields", previewedFields);
                    } else {
                        JSONObject previousRequest = new JSONObject(saved.toString());
                        previousRequest.remove("name");
                        previousRequest.remove("resultFields");
                        if (signature.equals(previousRequest.toString())) query.put("resultFields", savedFields);
                    }
                    QueryLibrary.save(this, id, query.put("name", title));
                    finish();
                } else {
                    int first = integer(start, 1);
                    int last = integer(end, 0);
                    if (first < 1 || last != 0 && last < first) throw new IllegalArgumentException("数据范围无效");
                    JSONObject query = localSelection(sources, selectedSource, selectedTable, sql).put("name", title)
                            .put("mode", WidgetQueries.MODES[mode.getSelectedItemPosition()])
                            .put("key", value(key))
                            .put("filterColumn", value(filterColumn)).put("filterValue", value(filterValue))
                            .put("filterOperator", filterOperator.getSelectedItem().toString())
                            .put("start", first).put("end", last);
                    saveLocal(id, query, save, error);
                }
            } catch (Exception invalid) {
                error.setText(invalid.getMessage());
            }
        });
        if (id != null) action(body, "删除此查询", false, () ->
                new android.app.AlertDialog.Builder(this)
                        .setMessage("删除后，引用此查询的小组件将保留上次快照，直到重新绑定")
                        .setNegativeButton("取消", null)
                        .setPositiveButton("删除", (dialog, which) -> {
                            try {
                                QueryLibrary.delete(this, id);
                                finish();
                            } catch (java.io.IOException failure) {
                                error.setText(failure.getMessage());
                            }
                        }).show());
    }

    private static JSONObject localSelection(List<DataSources.Source> sources, Spinner source,
                                             Spinner table, EditText sqlInput) throws Exception {
        int position = source.getSelectedItemPosition();
        if (position < 0) throw new IllegalArgumentException("请选择 SQLite 数据源");
        String sql = value(sqlInput);
        Object selectedTable = table.getSelectedItem();
        if (sql.isEmpty() && selectedTable == null) throw new IllegalArgumentException("请选择数据表或填写 SQL");
        if (!sql.isEmpty()) WidgetQueries.readOnly(sql);
        return new JSONObject().put("source", sources.get(position).id)
                .put("table", selectedTable == null ? "" : selectedTable.toString()).put("sql", sql);
    }

    private static JSONObject httpDefinition(EditText url, Spinner method, EditText headers, EditText body)
            throws Exception {
        if (!value(url).matches("https?://.+")) throw new IllegalArgumentException("请输入 HTTP 或 HTTPS 地址");
        JSONObject query = new JSONObject().put("url", value(url)).put("method", method.getSelectedItem().toString())
                .put("headers", new JSONObject(value(headers).isEmpty() ? "{}" : value(headers)));
        if (!value(body).isEmpty()) {
            if ("GET".equals(query.optString("method"))) throw new IllegalArgumentException("GET 查询不能设置请求体");
            query.put("body", value(body));
        }
        return query;
    }

    private int previewGeneration;
    private String previewSignature;
    private JSONObject previewedFields;

    private void previewFields(JSONObject query, android.widget.TextView fields) {
        int token = ++previewGeneration;
        previewSignature = null;
        fields.setText("正在读取结果字段…");
        new Thread(() -> {
            try {
                JSONObject result = WidgetQueries.previewFields(getApplicationContext(), query);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || token != previewGeneration) return;
                    previewSignature = query.toString();
                    previewedFields = result;
                    fields.setText(describeFields(result));
                });
            } catch (Exception failure) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed() && token == previewGeneration) {
                        fields.setText("无法预览字段 · " + failure.getMessage());
                    }
                });
            }
        }, "query-fields").start();
    }

    private void saveLocal(String id, JSONObject query, android.widget.Button save, android.widget.TextView status) {
        save.setEnabled(false);
        status.setText("正在确认并保存查询字段…");
        new Thread(() -> {
            try {
                JSONObject fields = WidgetQueries.previewFields(getApplicationContext(), query);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    try {
                        QueryLibrary.save(this, id, query.put("resultFields", fields));
                        finish();
                    } catch (Exception failure) {
                        status.setText(failure.getMessage());
                        save.setEnabled(true);
                    }
                });
            } catch (Exception failure) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    status.setText("无法保存查询字段 · " + failure.getMessage());
                    save.setEnabled(true);
                });
            }
        }, "query-save").start();
    }

    private static String describeFields(JSONObject fields) {
        if (fields.length() == 0) return "";
        return "结果字段（" + fields.length() + "）：" + android.text.TextUtils.join("、", fieldLabels(fields));
    }

    private static List<String> fieldLabels(JSONObject fields) {
        List<String> labels = new ArrayList<>();
        for (Iterator<String> keys = fields.keys(); keys.hasNext();) {
            String path = keys.next();
            labels.add(path + " · " + typeLabel(fields.optString(path)));
        }
        return labels;
    }

    private static String typeLabel(String type) {
        switch (type) {
            case "STRING": return "字符串";
            case "NUMBER": return "数字";
            case "BOOLEAN": return "布尔值";
            case "OBJECT": return "对象";
            case "ARRAY": return "数组";
            case "MIXED": return "混合";
            default: return "未知";
        }
    }

    private void editBinding(String name) {
        editingQuery = true;
        JSONObject saved = name == null ? new JSONObject() : queries.optJSONObject(name);
        LinearLayout body = detailPage("查询绑定", true, this::showQueries);
        String[] templateFields = getIntent().getStringArrayExtra(EXTRA_FIELDS);
        java.util.Set<String> slots = new java.util.TreeSet<>();
        if (templateFields != null) {
            for (String path : templateFields) slots.add(path.substring(0, path.indexOf('.')));
        }
        if (!slots.isEmpty()) {
            label(body, "模板中的查询名：" + android.text.TextUtils.join("、", slots), 14, MUTED, 0);
        }
        EditText aliasInput = input(body, "模板逻辑查询名（例如 quote）", name == null ? "" : name);
        String[] ids = QueryLibrary.ids(this);
        String[] titles = new String[ids.length + 1];
        titles[0] = "选择查询";
        int selected = 0;
        for (int i = 0; i < ids.length; i++) {
            JSONObject definition = QueryLibrary.read(this, ids[i]);
            titles[i + 1] = QueryLibrary.name(this, ids[i])
                    + (definition != null && definition.has("url") ? " · HTTP" : " · SQLite");
            if (ids[i].equals(saved.optString("queryId"))) selected = i + 1;
        }
        if (ids.length == 0) label(body, "请先在「数据 → 查询」新建查询", 14, MUTED, 8);
        Spinner choice = spinner(body, titles);
        choice.setSelection(selected);

        label(body, "字段映射", 16, INK, 18).setTypeface(Typeface.DEFAULT_BOLD);
        label(body, "同名字段自动绑定，可为模板字段指定其他结果列或 JSON 路径", 14, MUTED, 4);
        LinearLayout mappings = new LinearLayout(this);
        mappings.setOrientation(LinearLayout.VERTICAL);
        body.addView(mappings);
        JSONObject existing = WidgetQueries.object(saved, "mapping");
        for (Iterator<String> targets = existing.keys(); targets.hasNext();) {
            String target = targets.next();
            mappingRow(mappings, target, existing.optString(target), choice, ids, aliasInput, templateFields);
        }
        action(body, "添加字段映射", false, () -> mappingRow(mappings, "", "", choice, ids, aliasInput, templateFields));
        android.widget.TextView error = label(body, "", 14, MUTED, 8);
        action(body, "保存绑定", true, () -> {
            try {
                String alias = value(aliasInput);
                if (!WidgetQueries.fieldPath(alias) || !alias.matches("[^\\s.]+")) {
                    throw new IllegalArgumentException("请输入有效的模板逻辑查询名");
                }
                if (!alias.equals(name) && queries.has(alias)) throw new IllegalArgumentException("模板查询名已绑定");
                int position = choice.getSelectedItemPosition();
                if (position <= 0) throw new IllegalArgumentException("请选择查询");
                JSONObject fields = new JSONObject();
                for (int i = 0; i < mappings.getChildCount(); i++) {
                    LinearLayout row = (LinearLayout) mappings.getChildAt(i);
                    String target = value((EditText) row.getChildAt(0));
                    String field = value((EditText) row.getChildAt(1));
                    if (target.isEmpty() && field.isEmpty()) continue;
                    if (!WidgetQueries.fieldPath(target) || field.isEmpty()) throw new IllegalArgumentException("请填写有效的字段映射");
                    for (Iterator<String> paths = fields.keys(); paths.hasNext();) {
                        String path = paths.next();
                        if (path.equals(target) || path.startsWith(target + ".") || target.startsWith(path + ".")) {
                            throw new IllegalArgumentException("模板字段映射重复或路径重叠");
                        }
                    }
                    fields.put(target, field);
                }
                JSONObject binding = new JSONObject().put("queryId", ids[position - 1]).put("mapping", fields);
                queries.put(alias, binding);
                if (name != null && !name.equals(alias)) queries.remove(name);
                showQueries();
            } catch (Exception invalid) {
                error.setText(invalid.getMessage());
            }
        });
        if (name != null) action(body, "移除此绑定", false, () -> {
            queries.remove(name);
            showQueries();
        });
    }

    @Override
    public void onBackPressed() {
        if (editingQuery) showQueries();
        else super.onBackPressed();
    }

    private void mappingRow(LinearLayout list, String target, String field, Spinner choice, String[] ids,
                            EditText alias, String[] templateFields) {
        LinearLayout row = surface(list, Color.WHITE, 14, BORDER);
        EditText logical = input(row, "模板字段", target);
        EditText column = input(row, "结果字段 / 路径", field);
        action(row, "选模板字段", false, () -> {
            String prefix = value(alias) + ".";
            List<String> paths = new ArrayList<>();
            if (templateFields != null) {
                for (String path : templateFields) {
                    if (path.startsWith(prefix)) paths.add(path.substring(prefix.length()));
                }
            }
            chooseField("模板字段", paths, paths, logical, "请填写逻辑查询名，或手动输入模板字段");
        });
        action(row, "选查询字段", false, () -> {
            int position = choice.getSelectedItemPosition();
            JSONObject query = position < 1 ? null : QueryLibrary.read(this, ids[position - 1]);
            JSONObject fields = query == null ? new JSONObject() : WidgetQueries.object(query, "resultFields");
            List<String> paths = new ArrayList<>();
            for (Iterator<String> keys = fields.keys(); keys.hasNext();) paths.add(keys.next());
            chooseField("查询结果字段", paths, fieldLabels(fields), column, "请选择已保存结果字段的查询，或手动输入路径");
        });
    }

    private void chooseField(String title, List<String> paths, List<String> labels, EditText input, String empty) {
        if (paths.isEmpty()) {
            input.setError(empty);
            return;
        }
        new android.app.AlertDialog.Builder(this).setTitle(title)
                .setItems(labels.toArray(new String[0]), (dialog, index) -> input.setText(paths.get(index))).show();
    }

    private EditText input(LinearLayout body, String label, String value) {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setText(value);
        input.setHint(label);
        input.setContentDescription(label);
        input.setTextSize(15);
        body.addView(input, new LinearLayout.LayoutParams(-1, -2));
        return input;
    }

    private static String value(EditText input) {
        return input.getText().toString().trim();
    }

    private static int integer(EditText input, int fallback) {
        return value(input).isEmpty() ? fallback : Integer.parseInt(value(input));
    }

    private Spinner spinner(LinearLayout body, String[] data) {
        Spinner spinner = new Spinner(this, Spinner.MODE_DROPDOWN);
        setItems(spinner, data);
        body.addView(spinner, new LinearLayout.LayoutParams(-1, dp(48)));
        return spinner;
    }

    private void loadTables(Spinner spinner, DataSources.Source source, String selected) {
        List<String> tables = new ArrayList<>(DataSources.tables(this, source));
        setItems(spinner, tables.toArray(new String[0]));
        spinner.setSelection(Math.max(0, tables.indexOf(selected)));
    }

    private void setItems(Spinner spinner, String[] values) {
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, values);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
    }

    private AdapterView.OnItemSelectedListener change(Runnable action) {
        return new AdapterView.OnItemSelectedListener() {
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) { action.run(); }
            public void onNothingSelected(AdapterView<?> parent) {}
        };
    }
}
