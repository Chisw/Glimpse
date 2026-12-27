package app.glimpse;

import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.Gravity;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;

import java.util.LinkedHashMap;
import java.util.Map;

public final class DataImportActivity extends GlimpseActivity {
    static final String EXTRA_REPLACE_SOURCE = "replaceSource";
    private static final String[] TYPE_LABELS = {"请选择", "字符串", "数字", "布尔值"};

    private final Map<String, ColumnType[]> selections = new LinkedHashMap<>();
    private DataImport draft;
    private DataSources.Source replacing;
    private LinearLayout body;
    private LinearLayout fields;
    private TextView status;
    private Button save;
    private String filename;
    private EditText sourceName;
    private int tableIndex;
    private boolean saving;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) tableIndex = state.getInt("tableIndex");
        body = detailPage("确认数据列类型");
        status = label(body, "正在检测列类型…", 14, MUTED, 6);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);

        String sourceId = getIntent().getStringExtra(EXTRA_REPLACE_SOURCE);
        if (sourceId != null) {
            replacing = DataSourceActivity.findSource(this, sourceId);
            if (replacing == null) {
                status.setText("该数据源已删除");
                return;
            }
        }
        Uri uri = getIntent().getData();
        if (uri == null) {
            status.setText("请选择要导入的数据文件");
            return;
        }
        Context context = getApplicationContext();
        new Thread(() -> {
            try {
                String filename = filename(context, uri);
                DataImport prepared = DataImport.prepare(context, uri);
                runOnUiThread(() -> {
                    if (isDestroyed()) {
                        prepared.close();
                        return;
                    }
                    draft = prepared;
                    this.filename = filename;
                    showTypes(state);
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (!isDestroyed()) status.setText("无法读取数据 · " + error.getMessage());
                });
            }
        }, "detect-column-types").start();
    }

    private static String filename(Context context, Uri uri) {
        try (Cursor cursor = context.getContentResolver().query(uri,
                new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) return cursor.getString(0);
        }
        return "导入的数据源";
    }

    private void showTypes(Bundle state) {
        body.removeAllViews();
        label(body, "数据源名称", 15, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        sourceName = new EditText(this);
        sourceName.setSingleLine(true);
        sourceName.setContentDescription("数据源名称");
        String defaultName = replacing == null ? filename : replacing.name;
        sourceName.setText(state == null ? defaultName : state.getString("sourceName", defaultName));
        sourceName.setEnabled(replacing == null);
        sourceName.setTextSize(16);
        sourceName.setTextColor(INK);
        sourceName.setBackground(shape(Color.WHITE, 14, BORDER));
        sourceName.setPadding(dp(12), dp(10), dp(12), dp(10));
        LinearLayout.LayoutParams nameParams = new LinearLayout.LayoutParams(-1, -2);
        nameParams.topMargin = dp(8);
        body.addView(sourceName, nameParams);
        label(body, "每列需确认类型，缺失值允许为 null", 14, MUTED, 12);

        for (int index = 0; index < draft.tables.size(); index++) {
            DataImport.Table table = draft.tables.get(index);
            ColumnType[] types = new ColumnType[table.columns.size()];
            int[] saved = state == null ? null : state.getIntArray("tableTypes:" + index);
            ColumnType[] available = ColumnType.values();
            for (int i = 0; i < types.length; i++) {
                types[i] = saved != null && saved.length == types.length
                        ? (saved[i] < 0 ? null : available[saved[i]]) : table.columns.get(i).suggestion();
            }
            selections.put(table.name, types);
        }

        action(body, "自动检测", false, () -> {
            if (saving) return;
            for (DataImport.Table table : draft.tables) {
                ColumnType[] types = selections.get(table.name);
                for (int i = 0; i < types.length; i++) types[i] = table.columns.get(i).suggestion();
            }
            showFields();
        });

        tableIndex = Math.min(tableIndex, draft.tables.size() - 1);
        if (draft.tables.size() > 1) {
            String[] names = new String[draft.tables.size()];
            for (int i = 0; i < names.length; i++) names[i] = draft.tables.get(i).name;
            Spinner tables = spinner(names);
            tables.setContentDescription("选择数据表");
            tables.setSelection(tableIndex);
            body.addView(tables, new LinearLayout.LayoutParams(-1, dp(50)));
            tables.setOnItemSelectedListener(listener(position -> {
                if (position == tableIndex) return;
                tableIndex = position;
                showFields();
            }));
        }
        fields = new LinearLayout(this);
        fields.setOrientation(LinearLayout.VERTICAL);
        body.addView(fields, new LinearLayout.LayoutParams(-1, -2));
        status = label(body, "", 14, MUTED, 14);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        save = action(body, "确认类型并导入", true, this::save);
        showFields();
    }

    private void showFields() {
        if (fields == null) return;
        fields.removeAllViews();
        DataImport.Table table = draft.tables.get(tableIndex);
        label(fields, table.name, 16, INK, 12).setTypeface(Typeface.DEFAULT_BOLD);
        ColumnType[] chosen = selections.get(table.name);
        ColumnType[] available = ColumnType.values();
        for (int i = 0; i < chosen.length; i++) {
            int index = i;
            DataImport.Column column = table.columns.get(i);
            LinearLayout row = surface(fields, Color.WHITE, 14, BORDER);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(12), 0, dp(8), 0);
            TextView title = text(column.name, 15, INK);
            row.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
            Spinner type = spinner(TYPE_LABELS);
            type.setContentDescription(column.name + "的列类型");
            type.setSelection(chosen[i] == null ? 0 : chosen[i].ordinal() + 1);
            type.setEnabled(!saving);
            row.addView(type, new LinearLayout.LayoutParams(dp(126), dp(50)));
            type.setOnItemSelectedListener(listener(position -> {
                if (saving || type.getParent() != row || row.getParent() != fields) return;
                ColumnType selection = position == 0 ? null : available[position - 1];
                if (chosen[index] != selection) {
                    chosen[index] = selection;
                    updateStatus();
                }
            }));
        }
        updateStatus();
    }

    private Spinner spinner(String[] items) {
        Spinner spinner = new Spinner(this, Spinner.MODE_DROPDOWN);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, items);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
        return spinner;
    }

    private interface Selection {
        void select(int position);
    }

    private AdapterView.OnItemSelectedListener listener(Selection callback) {
        return new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                callback.select(position);
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        };
    }

    private void updateStatus() {
        int missing = 0;
        for (ColumnType[] types : selections.values()) {
            for (ColumnType type : types) if (type == null) missing++;
        }
        status.setText(saving ? "正在校验并导入…" : missing == 0
                ? "请核对列类型后确认导入" : "还有 " + missing + " 列未指定类型");
        save.setEnabled(!saving && missing == 0);
    }

    private void save() {
        if (saving || draft == null) return;
        String name = sourceName.getText().toString().trim();
        if (name.isEmpty()) {
            sourceName.setError("请输入数据源名称");
            sourceName.requestFocus();
            return;
        }
        saving = true;
        sourceName.setEnabled(false);
        showFields();
        Context context = getApplicationContext();
        DataImport input = draft;
        Map<String, ColumnType[]> confirmed = new LinkedHashMap<>();
        for (Map.Entry<String, ColumnType[]> entry : selections.entrySet()) {
            confirmed.put(entry.getKey(), entry.getValue().clone());
        }
        new Thread(() -> {
            String failure = null;
            try {
                input.save(context, name, confirmed, replacing);
            } catch (Exception error) {
                failure = error.getMessage();
                if (failure == null) failure = "数据校验失败";
            }
            String reason = failure;
            runOnUiThread(() -> {
                saving = false;
                if (isDestroyed()) {
                    input.close();
                } else if (reason == null) {
                    setResult(RESULT_OK);
                    finish();
                } else {
                    sourceName.setEnabled(replacing == null);
                    showFields();
                    status.setText("导入失败 · " + reason);
                }
            });
        }, "validate-data-import").start();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putInt("tableIndex", tableIndex);
        if (draft == null) return;
        state.putString("sourceName", sourceName.getText().toString());
        for (int index = 0; index < draft.tables.size(); index++) {
            ColumnType[] types = selections.get(draft.tables.get(index).name);
            int[] saved = new int[types.length];
            for (int i = 0; i < types.length; i++) saved[i] = types[i] == null ? -1 : types[i].ordinal();
            state.putIntArray("tableTypes:" + index, saved);
        }
    }

    @Override
    protected void onDestroy() {
        if (draft != null && !saving) draft.close();
        super.onDestroy();
    }
}
