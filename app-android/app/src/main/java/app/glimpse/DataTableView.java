package app.glimpse;

import android.content.Context;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AbsListView;
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;

import org.json.JSONException;

import java.util.Locale;

/** The list owns vertical scrolling. The outer scroller moves both the header and the data columns. */
final class DataTableView extends HorizontalScrollView {
    private static final int HEADER_COLOR = 0xffeee9fa;
    private static final int ROW_COLOR = Color.WHITE;
    private static final int ALT_ROW_COLOR = 0xfffaf8fd;
    private DataSources.TableRows table;
    private final String[] columns;
    private final int[] widths;
    private int count;
    private long startRow;
    private final int numberWidth;
    private final int rowHeight;
    private final int baseWidth;
    private int lastColumnExtra;
    private final ListView body;
    private final GridRow header;

    DataTableView(Context context, DataSources.TableRows table, long startRow, long totalRows) {
        super(context);
        this.table = table;
        this.startRow = startRow;
        columns = table.cursor.getColumnNames();
        count = table.cursor.getCount();
        setContentDescription("数据表格");
        numberWidth = dp(totalRows >= 100000 ? 68 : 54);
        rowHeight = dp(40);
        widths = new int[columns.length];
        int totalWidth = numberWidth;
        for (int i = 0; i < widths.length; i++) {
            widths[i] = measureColumn(i);
            totalWidth += widths[i];
        }

        baseWidth = totalWidth;
        setFillViewport(true);
        setHorizontalScrollBarEnabled(true);
        setBackgroundColor(ROW_COLOR);
        LinearLayout grid = new LinearLayout(context);
        grid.setOrientation(LinearLayout.VERTICAL);
        grid.setMinimumWidth(totalWidth);
        addView(grid, new FrameLayout.LayoutParams(totalWidth, -1));

        header = new GridRow(true);
        int scaledHeader = Math.round(30 * getResources().getDisplayMetrics().scaledDensity) + dp(6);
        grid.addView(header, new LinearLayout.LayoutParams(-1, Math.max(dp(38), scaledHeader)));

        body = new ListView(context);
        body.setDivider(null);
        body.setFocusable(false);
        body.setFocusableInTouchMode(false);
        body.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        body.setCacheColorHint(Color.TRANSPARENT);
        body.setVerticalScrollBarEnabled(false);
        grid.addView(body, new LinearLayout.LayoutParams(-1, 0, 1));
        body.setAdapter(new BaseAdapter() {
            @Override public int getCount() { return count; }
            @Override public Integer getItem(int position) { return position; }
            @Override public long getItemId(int position) { return startRow + position; }
            @Override public boolean isEnabled(int position) { return false; }

            @Override
            public View getView(int position, View reused, ViewGroup parent) {
                GridRow row = reused == null ? new GridRow(false) : (GridRow) reused;
                row.bind(position);
                row.freezeNumber(getScrollX());
                return row;
            }
        });
    }

    void setPage(DataSources.TableRows pageRows, long offset) {
        int pageCount = pageRows.cursor.getCount();
        table = pageRows;
        count = pageCount;
        startRow = offset;
        ((BaseAdapter) body.getAdapter()).notifyDataSetChanged();
        body.setSelection(0);
    }

    private int measureColumn(int index) {
        TextView sample = new TextView(getContext());
        sample.setTextSize(13);
        float width = sample.getPaint().measureText(columns[index]);
        for (int position = 0; position < Math.min(count, 8); position++) {
            if (!table.cursor.moveToPosition(position)) break;
            String value = cellText(index);
            width = Math.max(width, sample.getPaint().measureText(value, 0, Math.min(value.length(), 80)));
        }
        return Math.max(dp(108), Math.min(dp(310), Math.round(width) + dp(26)));
    }

    private String cellText(int index) {
        Cursor cursor = table.cursor;
        if (cursor.getType(index) == Cursor.FIELD_TYPE_BLOB) return "[BLOB]";
        try {
            return String.valueOf(table.value(index));
        } catch (JSONException error) {
            return cursor.getString(index);
        }
    }

    @Override
    protected void onMeasure(int widthSpec, int heightSpec) {
        lastColumnExtra = Math.max(0, MeasureSpec.getSize(widthSpec) - baseWidth);
        super.onMeasure(widthSpec, heightSpec);
    }

    @Override
    public boolean requestChildRectangleOnScreen(View child, Rect rectangle, boolean immediate) {
        // A recycled ListView row may request visibility during a vertical fling.
        // Only horizontal gestures should move the shared column viewport.
        return false;
    }

    @Override
    protected void onScrollChanged(int x, int y, int oldX, int oldY) {
        super.onScrollChanged(x, y, oldX, oldY);
        // Draw the row numbers over moving cells, at the viewport's leading edge.
        if (header != null) header.freezeNumber(x);
        if (body == null) return;
        for (int i = 0; i < body.getChildCount(); i++) {
            ((GridRow) body.getChildAt(i)).freezeNumber(x);
        }
    }

    private final class GridRow extends FrameLayout {
        private final TextView number;
        private final TextView[] cells;
        private final LinearLayout strip;

        GridRow(boolean heading) {
            super(DataTableView.this.getContext());
            strip = new LinearLayout(getContext());
            strip.setPadding(numberWidth, 0, 0, 0);
            addView(strip, new FrameLayout.LayoutParams(-1, -1));
            cells = new TextView[columns.length];
            for (int i = 0; i < columns.length; i++) {
                FrameLayout wrapper = new FrameLayout(getContext());
                wrapper.setPadding(0, 0, dp(1), dp(1));
                strip.addView(wrapper, new LinearLayout.LayoutParams(widths[i], -1));
                if (heading) {
                    wrapper.addView(createHeading(i), new FrameLayout.LayoutParams(-1, -1));
                } else {
                    cells[i] = createCell(false);
                    wrapper.addView(cells[i], new FrameLayout.LayoutParams(-1, -1));
                }
            }
            number = createCell(true);
            number.setGravity(Gravity.CENTER);
            number.setBackgroundColor(HEADER_COLOR);
            FrameLayout frozen = new FrameLayout(getContext());
            frozen.setPadding(0, 0, dp(1), dp(1));
            frozen.setBackgroundColor(GlimpseActivity.BORDER);
            frozen.addView(number, new FrameLayout.LayoutParams(-1, -1));
            addView(frozen, new FrameLayout.LayoutParams(numberWidth, -1));
            setBackgroundColor(GlimpseActivity.BORDER);
            if (heading) {
                number.setText("#");
                number.setContentDescription("行号");
            } else {
                setLayoutParams(new AbsListView.LayoutParams(-1, rowHeight));
            }
        }

        @Override
        protected void onMeasure(int widthSpec, int heightSpec) {
            int last = cells.length - 1;
            if (last >= 0) {
                View lastColumn = strip.getChildAt(last);
                lastColumn.getLayoutParams().width = widths[last] + lastColumnExtra;
            }
            super.onMeasure(widthSpec, heightSpec);
        }

        void bind(int position) {
            if (!table.cursor.moveToPosition(position)) return;
            int fill = position % 2 == 0 ? ROW_COLOR : ALT_ROW_COLOR;
            long rowNumber = startRow + position + 1;
            number.setText(Long.toString(rowNumber));
            number.setContentDescription("第 " + rowNumber + " 行");
            number.setBackgroundColor(position % 2 == 0 ? 0xfff2eef9 : HEADER_COLOR);
            for (int i = 0; i < cells.length; i++) {
                cells[i].setText(cellText(i));
                cells[i].setBackgroundColor(fill);
            }
        }

        void freezeNumber(int offset) {
            ((View) number.getParent()).setTranslationX(offset);
        }

        private LinearLayout createHeading(int index) {
            LinearLayout heading = new LinearLayout(getContext());
            heading.setOrientation(LinearLayout.VERTICAL);
            heading.setGravity(Gravity.CENTER_VERTICAL);
            heading.setPadding(dp(11), 0, dp(11), 0);
            heading.setBackgroundColor(HEADER_COLOR);
            TextView name = new TextView(getContext());
            name.setText(columns[index]);
            name.setTextSize(13);
            name.setTextColor(GlimpseActivity.INK);
            name.setTypeface(Typeface.DEFAULT_BOLD);
            name.setSingleLine();
            name.setEllipsize(TextUtils.TruncateAt.END);
            name.setIncludeFontPadding(false);
            heading.addView(name, new LinearLayout.LayoutParams(-1, -2));

            ColumnType type = table.type(index);
            if (type != null) {
                TextView caption = new TextView(getContext());
                caption.setText(type.name().toLowerCase(Locale.ROOT));
                caption.setTextSize(10);
                caption.setTextColor(0xff756d89);
                caption.setIncludeFontPadding(false);
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
                params.topMargin = dp(2);
                heading.addView(caption, params);
            }
            return heading;
        }

        private TextView createCell(boolean heading) {
            TextView cell = new TextView(getContext());
            cell.setTextSize(13);
            cell.setTextColor(GlimpseActivity.INK);
            cell.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
            cell.setPadding(dp(11), 0, dp(11), 0);
            cell.setEllipsize(TextUtils.TruncateAt.END);
            cell.setMaxLines(heading ? 1 : 2);
            if (heading) cell.setTypeface(Typeface.DEFAULT_BOLD);
            return cell;
        }
    }

    private int dp(int units) {
        return Math.round(units * getResources().getDisplayMetrics().density);
    }
}
