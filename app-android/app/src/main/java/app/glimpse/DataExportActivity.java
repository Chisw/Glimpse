package app.glimpse;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

public final class DataExportActivity extends GlimpseActivity {
    private static final String EXTRA_SOURCE = "sourceId";
    private static final int PICK_DESTINATION = 30;
    private final List<CheckBox> options = new ArrayList<>();
    private DataSources.Source source;
    private List<String> tables;
    private CheckBox all;
    private TextView status;
    private Button save;
    private boolean exporting;

    static Intent open(Context context, String sourceId) {
        return new Intent(context, DataExportActivity.class).putExtra(EXTRA_SOURCE, sourceId);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout body = detailPage("导出数据源");
        try {
            source = DataSourceActivity.findSource(this, getIntent().getStringExtra(EXTRA_SOURCE));
            if (source == null) {
                label(body, "该数据源已删除或不可用", 14, MUTED, 6);
                return;
            }
            tables = DataSources.tables(this, source);
        } catch (RuntimeException error) {
            label(body, "无法读取数据表 · " + error.getMessage(), 14, MUTED, 6);
            return;
        }
        label(body, source.name, 24, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        if (tables.isEmpty()) {
            label(body, "没有可导出的表", 14, MUTED, 10);
            return;
        }

        LinearLayout list = surface(body, Color.WHITE, 18, BORDER);
        list.setPadding(dp(10), dp(4), dp(10), dp(4));
        all = checkBox(list, "全选");
        all.setOnClickListener(view -> {
            for (CheckBox check : options) check.setChecked(all.isChecked());
            updateSelection();
        });
        ArrayList<String> restored = state == null ? null : state.getStringArrayList("selectedTables");
        for (String table : tables) {
            CheckBox check = checkBox(list, table);
            check.setChecked(restored == null || restored.contains(table));
            check.setOnClickListener(view -> updateSelection());
            options.add(check);
        }
        status = label(body, "", 14, MUTED, 12);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        save = action(body, "导出 SQLite 文件", true, this::pickDestination);
        updateSelection();
    }

    private CheckBox checkBox(LinearLayout parent, String value) {
        CheckBox check = new CheckBox(this);
        check.setText(value);
        check.setTextColor(INK);
        check.setMinHeight(dp(48));
        parent.addView(check, new LinearLayout.LayoutParams(-1, -2));
        return check;
    }

    private ArrayList<String> selectedTables() {
        ArrayList<String> selected = new ArrayList<>();
        for (int i = 0; i < options.size(); i++) {
            if (options.get(i).isChecked()) selected.add(tables.get(i));
        }
        return selected;
    }

    private void updateSelection() {
        int selected = selectedTables().size();
        all.setChecked(selected == options.size());
        all.setEnabled(!exporting);
        for (CheckBox check : options) check.setEnabled(!exporting);
        save.setEnabled(!exporting && selected > 0);
        status.setText(exporting ? "正在导出…" : "已选 " + selected + " / " + options.size() + " 张表");
    }

    private void pickDestination() {
        String base = source.name.replaceFirst("(?i)\\.(?:json|sqlite3?|db)$", "")
                .replace('/', '_').replace('\\', '_');
        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/vnd.sqlite3")
                .putExtra(Intent.EXTRA_TITLE, base + ".db"), PICK_DESTINATION);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        if (request != PICK_DESTINATION || result != RESULT_OK || intent == null || intent.getData() == null
                || source == null || exporting) return;
        Uri destination = intent.getData();
        List<String> selected = selectedTables();
        if (selected.isEmpty()) return;
        exporting = true;
        updateSelection();

        Context context = getApplicationContext();
        new Thread(() -> {
            String outcome;
            try {
                DataExport.write(context, source, selected, destination);
                outcome = "已导出 " + selected.size() + " 张表";
            } catch (Exception error) {
                outcome = "导出失败 · " + error.getMessage();
            }
            String message = outcome;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                exporting = false;
                updateSelection();
                status.setText(message);
            });
        }, "export-data-source").start();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putStringArrayList("selectedTables", selectedTables());
    }
}
