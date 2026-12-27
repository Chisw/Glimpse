package app.glimpse;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.ArrayAdapter;
import android.widget.AdapterView;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import android.view.View;
import android.content.res.ColorStateList;

import java.util.List;

public final class DataSourceActivity extends GlimpseActivity {
    static final String EXTRA_SOURCE = "sourceId";
    private static final int[] PAGE_SIZES = {100, 200, 500};
    private DataSources.TableRows openRows;
    private Spinner tables;
    private int pageSizeIndex;
    private long pageIndex;

    static Intent open(Context context, String sourceId) {
        return new Intent(context, DataSourceActivity.class).putExtra(EXTRA_SOURCE, sourceId);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) {
            pageSizeIndex = state.getInt("pageSizeIndex");
            pageIndex = state.getLong("pageIndex");
        }
        String sourceId = getIntent().getStringExtra(EXTRA_SOURCE);
        LinearLayout body = detailPage("数据源详情", false);
        try {
            DataSources.Source source = findSource(this, sourceId);
            if (source == null) {
                label(body, "该数据源已删除或不可用", 15, MUTED, 6);
            } else {
                showTableBrowser(body, source, state);
            }
        } catch (Exception error) {
            label(body, "无法读取数据 · " + error.getMessage(), 15, MUTED, 6);
        }
    }

    static DataSources.Source findSource(Context context, String id) {
        for (DataSources.Source source : DataSources.list(context)) {
            if (source.id.equals(id)) return source;
        }
        return null;
    }

    private void showTableBrowser(LinearLayout body, DataSources.Source source, Bundle state) {
        body.setPadding(0, body.getPaddingTop(), 0, body.getPaddingBottom());
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.VERTICAL);
        header.setPadding(dp(22), 0, dp(22), 0);
        body.addView(header, new LinearLayout.LayoutParams(-1, -2));
        label(header, source.name, 24, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        List<String> names = DataSources.tables(this, source);
        if (names.isEmpty()) {
            label(header, "没有可查看的数据表", 15, MUTED, 12);
            return;
        }

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        if (names.size() == 1) {
            label(header, names.get(0), 14, MUTED, 4);
            body.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
            showTable(content, source, names.get(0));
            return;
        }

        tables = new Spinner(this, Spinner.MODE_DROPDOWN);
        tables.setContentDescription("选择数据表");
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        tables.setAdapter(adapter);
        tables.setMinimumHeight(dp(44));
        if (state != null) tables.setSelection(Math.min(state.getInt("tableIndex"), names.size() - 1));
        header.addView(tables, new LinearLayout.LayoutParams(-1, -2));
        body.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
        tables.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            private int previousTable = -1;

            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                if (previousTable == position) return;
                if (previousTable != -1) pageIndex = 0;
                previousTable = position;
                showTable(content, source, names.get(position));
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
    }

    private void showTable(LinearLayout body, DataSources.Source source, String table) {
        body.removeAllViews();
        closeRows();
        try {
            long total = DataSources.rowCount(this, source, table);
            TextView countLabel = label(body, total == 0 ? "该表没有记录" : total + " 条记录",
                    14, MUTED, 8);
            countLabel.setPadding(dp(22), 0, dp(22), 0);
            new TablePager(source, table, total).attach(body);
        } catch (Exception error) {
            body.removeAllViews();
            closeRows();
            TextView errorLabel = label(body, "无法读取数据 · " + error.getMessage(), 15, MUTED, 8);
            errorLabel.setPadding(dp(22), 0, dp(22), 0);
        }
    }

    private final class TablePager {
        private final DataSources.Source source;
        private final String table;
        private final long total;
        private DataTableView grid;
        private TextView indicator;
        private ImageButton previous;
        private ImageButton next;
        private Spinner size;

        TablePager(DataSources.Source source, String table, long total) {
            this.source = source;
            this.table = table;
            this.total = total;
        }

        void attach(LinearLayout body) throws org.json.JSONException {
            long pageCount = pageCount(pageSizeIndex);
            pageIndex = Math.max(0, Math.min(pageIndex, pageCount - 1));
            long offset = pageIndex * PAGE_SIZES[pageSizeIndex];
            openRows = DataSources.openTable(DataSourceActivity.this, source, table,
                    PAGE_SIZES[pageSizeIndex], offset);
            grid = new DataTableView(DataSourceActivity.this, openRows, offset, total);
            LinearLayout.LayoutParams gridParams = new LinearLayout.LayoutParams(-1, 0, 1);
            gridParams.topMargin = dp(10);
            body.addView(grid, gridParams);

            LinearLayout footer = new LinearLayout(DataSourceActivity.this);
            footer.setGravity(Gravity.CENTER_VERTICAL);
            footer.setPadding(dp(12), 0, dp(12), 0);
            footer.setBackgroundColor(Color.WHITE);
            View divider = new View(DataSourceActivity.this);
            divider.setBackgroundColor(BORDER);
            body.addView(divider, new LinearLayout.LayoutParams(-1, dp(1)));
            body.addView(footer, new LinearLayout.LayoutParams(-1, dp(52)));

            size = new Spinner(DataSourceActivity.this, Spinner.MODE_DROPDOWN);
            size.setContentDescription("每页条数");
            ArrayAdapter<String> sizes = new ArrayAdapter<>(DataSourceActivity.this,
                    android.R.layout.simple_spinner_item, new String[]{"100 条/页", "200 条/页", "500 条/页"});
            sizes.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
            size.setAdapter(sizes);
            size.setSelection(pageSizeIndex);
            footer.addView(size, new LinearLayout.LayoutParams(-2, -1));
            size.setEnabled(total > 0);
            size.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
                @Override
                public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                    if (pageSizeIndex != position) {
                        // Keep the first record of the current page reachable when changing page size.
                        long offset = pageIndex * PAGE_SIZES[pageSizeIndex];
                        move(offset / PAGE_SIZES[position], position);
                    }
                }
                @Override public void onNothingSelected(AdapterView<?> parent) {}
            });

            LinearLayout controls = new LinearLayout(DataSourceActivity.this);
            controls.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
            footer.addView(controls, new LinearLayout.LayoutParams(0, -1, 1));
            previous = pageButton(controls, "上一页", true, () -> move(pageIndex - 1, pageSizeIndex));
            indicator = text("", 13, MUTED);
            indicator.setGravity(Gravity.CENTER);
            indicator.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            LinearLayout.LayoutParams indicatorParams = new LinearLayout.LayoutParams(-2, -1);
            indicatorParams.setMargins(dp(4), 0, dp(4), 0);
            controls.addView(indicator, indicatorParams);
            next = pageButton(controls, "下一页", false, () -> move(pageIndex + 1, pageSizeIndex));
            updateControls();
        }

        private long pageCount(int sizeIndex) {
            return total == 0 ? 0 : (total - 1) / PAGE_SIZES[sizeIndex] + 1;
        }

        private void move(long requestedPage, int requestedSize) {
            if (requestedPage < 0 || requestedPage >= pageCount(requestedSize)) return;
            long offset = requestedPage * PAGE_SIZES[requestedSize];
            DataSources.TableRows candidate = null;
            try {
                candidate = DataSources.openTable(DataSourceActivity.this, source, table,
                        PAGE_SIZES[requestedSize], offset);
                grid.setPage(candidate, offset);
            } catch (Exception error) {
                if (candidate != null) candidate.close();
                size.setSelection(pageSizeIndex);
                android.widget.Toast.makeText(DataSourceActivity.this, "无法加载该页", android.widget.Toast.LENGTH_SHORT).show();
                return;
            }
            closeRows();
            openRows = candidate;
            pageIndex = requestedPage;
            pageSizeIndex = requestedSize;
            updateControls();
        }

        private void updateControls() {
            long pages = pageCount(pageSizeIndex);
            indicator.setText((pages == 0 ? 0 : pageIndex + 1) + " / " + pages + " 页");
            previous.setEnabled(pageIndex > 0);
            next.setEnabled(pageIndex + 1 < pages);
        }
    }

    private ImageButton pageButton(LinearLayout parent, String label, boolean reverse, Runnable action) {
        ImageButton button = new ImageButton(this);
        button.setImageResource(R.drawable.ui_chevron);
        button.setImageTintList(new ColorStateList(new int[][]{{-android.R.attr.state_enabled}, {}},
                new int[]{0xff9e98ad, INK}));
        button.setScaleType(ImageView.ScaleType.CENTER);
        if (reverse) button.setRotation(180);
        button.setBackground(ripple(Color.TRANSPARENT, 24, 0));
        button.setContentDescription(label);
        button.setOnClickListener(view -> action.run());
        parent.addView(button, new LinearLayout.LayoutParams(dp(48), dp(48)));
        return button;
    }

    private void closeRows() {
        if (openRows != null) {
            openRows.close();
            openRows = null;
        }
    }

    @Override
    protected void onDestroy() {
        closeRows();
        super.onDestroy();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (tables != null) state.putInt("tableIndex", tables.getSelectedItemPosition());
        state.putInt("pageSizeIndex", pageSizeIndex);
        state.putLong("pageIndex", pageIndex);
    }
}
