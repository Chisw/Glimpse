package app.glimpse;

import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

public final class MainActivity extends GlimpseActivity {
    private static final String[] TABS = {"小组件", "模板", "数据", "设置"};
    private static final int PICK_SOURCE = 20;
    private static final int REPLACE_SOURCE = 22;
    private String replacingSource;
    private static final int PICK_FONT_DIRECTORY = 21;
    private static final int DATA_TAB = 2;
    private static final int SETTINGS_TAB = 3;
    private static final int[] TAB_ICONS = {
            R.drawable.nav_widgets, R.drawable.nav_templates, R.drawable.nav_sources, R.drawable.nav_settings
    };
    private int selectedTab;
    private boolean showQueries;
    private RadioGroup dataSections;
    private LinearLayout tabs;
    private LinearLayout content;
    private ScrollView scroll;
    private boolean loadingFonts;
    private String fontStatus;
    private WidgetFontRefresh widgetFontRefresh;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        selectedTab = state == null ? 0 : state.getInt("tab");
        showQueries = state != null && state.getBoolean("showQueries");
        replacingSource = state == null ? null : state.getString("replacement");
        LinearLayout screen = new LinearLayout(this);
        screen.setOrientation(LinearLayout.VERTICAL);
        screen.setBackgroundColor(SURFACE);
        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setPadding(dp(22), 0, dp(22), 0);
        screen.addView(toolbar, new LinearLayout.LayoutParams(-1, dp(58)));
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.launcher_art);
        mark.setScaleType(ImageView.ScaleType.CENTER_CROP);
        mark.setBackground(shape(Color.WHITE, 10, 0));
        mark.setClipToOutline(true);
        mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        toolbar.addView(mark, new LinearLayout.LayoutParams(dp(32), dp(32)));
        TextView brand = text("Glimpse", 19, INK);
        brand.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        LinearLayout.LayoutParams brandParams = new LinearLayout.LayoutParams(-2, -2);
        brandParams.leftMargin = dp(10);
        toolbar.addView(brand, brandParams);

        dataSections = new RadioGroup(this);
        dataSections.setOrientation(RadioGroup.HORIZONTAL);
        dataSections.setPadding(dp(4), dp(4), dp(4), dp(4));
        dataSections.setBackground(shape(0xfff1f2f2, 8, 0));
        RadioButton sources = dataSection("数据源");
        RadioButton queries = dataSection("查询");
        dataSections.check(showQueries ? queries.getId() : sources.getId());
        dataSections.setOnCheckedChangeListener((group, checkedId) -> {
            showQueries = checkedId == queries.getId();
            renderDataSection();
            scroll.scrollTo(0, 0);
        });
        LinearLayout.LayoutParams sectionParams = new LinearLayout.LayoutParams(-1, -2);
        sectionParams.setMargins(dp(22), 0, dp(22), 0);
        screen.addView(dataSections, sectionParams);

        scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setVerticalScrollBarEnabled(false);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(22), dp(14), dp(22), dp(28));
        scroll.addView(content);
        screen.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

        View divider = new View(this);
        divider.setBackgroundColor(BORDER);
        screen.addView(divider, new LinearLayout.LayoutParams(-1, dp(1)));
        tabs = new LinearLayout(this);
        tabs.setBackgroundColor(Color.WHITE);
        tabs.setPadding(dp(12), dp(6), dp(12), dp(6));
        screen.addView(tabs, new LinearLayout.LayoutParams(-1, -2));
        setContentView(screen);
        if (Build.VERSION.SDK_INT < 26) getWindow().setNavigationBarColor(INK);
        if (Build.VERSION.SDK_INT >= 35) {
            screen.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                view.setPadding(bars.left, bars.top, bars.right, 0);
                tabs.setPadding(dp(12), dp(6), dp(12), dp(6) + bars.bottom);
                return insets;
            });
            screen.requestApplyInsets();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        render();
        refreshWidgetFonts();
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        int[] ids = manager.getAppWidgetIds(new ComponentName(this, TemplateWidgetProvider.class));
        for (int id : ids) WidgetRefreshService.restoreSchedule(this, id, TemplateWidgetProvider.read(this, id));
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putInt("tab", selectedTab);
        state.putBoolean("showQueries", showQueries);
        state.putString("replacement", replacingSource);
    }

    private void render() {
        tabs.removeAllViews();
        for (int i = 0; i < TABS.length; i++) {
            int tabIndex = i;
            boolean active = i == selectedTab;
            LinearLayout tab = new LinearLayout(this);
            tab.setOrientation(LinearLayout.VERTICAL);
            tab.setGravity(Gravity.CENTER);
            tab.setBackground(ripple(Color.TRANSPARENT, 16, 0));
            tab.setSelected(active);
            tab.setContentDescription(TABS[i]);
            tab.setFocusable(true);
            FrameLayout indicator = new FrameLayout(this);
            if (active) indicator.setBackground(shape(TINT, 20, 0));
            indicator.addView(icon(TAB_ICONS[i], active ? ACCENT : MUTED),
                    new FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER));
            tab.addView(indicator, new LinearLayout.LayoutParams(dp(58), dp(31)));
            TextView caption = text(TABS[i], 12, active ? ACCENT : MUTED);
            if (active) caption.setTypeface(Typeface.DEFAULT_BOLD);
            tab.addView(caption, new LinearLayout.LayoutParams(-2, -2));
            tab.setOnClickListener(view -> {
                if (selectedTab == tabIndex) return;
                selectedTab = tabIndex;
                render();
                scroll.scrollTo(0, 0);
            });
            tabs.addView(tab, new LinearLayout.LayoutParams(0, -1, 1));
            tab.setMinimumHeight(dp(60));
        }
        dataSections.setVisibility(selectedTab == DATA_TAB ? View.VISIBLE : View.GONE);
        content.removeAllViews();
        switch (selectedTab) {
            case 1: showTemplates(); break;
            case DATA_TAB: renderDataSection(); break;
            case SETTINGS_TAB: showSettings(); break;
            default: showWidgets();
        }
    }

    private RadioButton dataSection(String title) {
        RadioButton button = new RadioButton(this);
        button.setId(View.generateViewId());
        button.setText(title);
        button.setTextSize(15);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setButtonDrawable(null);
        button.setGravity(Gravity.CENTER);
        int[] checked = {android.R.attr.state_checked};
        int[] unchecked = {};
        button.setTextColor(new ColorStateList(
                new int[][]{checked, unchecked}, new int[]{ACCENT, INK}));
        StateListDrawable background = new StateListDrawable();
        background.addState(checked, ripple(Color.WHITE, 6, 0));
        background.addState(unchecked, ripple(Color.TRANSPARENT, 6, 0));
        button.setBackground(background);
        button.setPadding(0, 0, 0, 0);
        dataSections.addView(button, new RadioGroup.LayoutParams(0, dp(44), 1));
        return button;
    }

    private void renderDataSection() {
        content.removeAllViews();
        if (showQueries) WidgetQueriesActivity.showLibrary(this, content);
        else showSources();
    }

    private void showWidgets() {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        int[] custom = manager.getAppWidgetIds(new ComponentName(this, TemplateWidgetProvider.class));
        int[] demo = manager.getAppWidgetIds(new ComponentName(this, DemoWidgetProvider.class));

        action(content, "创建小组件", true, () -> startActivity(new Intent(this, TemplateActivity.class)
                .putExtra(WidgetLibrary.EXTRA_ID, WidgetLibrary.newId())));

        section("已保存");
        String[] savedIds = WidgetLibrary.ids(this);
        if (savedIds.length == 0) empty(R.drawable.nav_widgets, "还没有保存的小组件");
        for (String id : savedIds) {
            JSONObject saved = WidgetLibrary.read(this, id);
            String name = saved.optString("name", "未命名小组件");
            Runnable configure = () -> startActivity(new Intent(this, TemplateActivity.class)
                    .putExtra(WidgetLibrary.EXTRA_ID, id));
            LinearLayout row = item(name, "已保存", R.drawable.nav_widgets,
                    TemplateActivity.decode(saved.optString("png"), 4), configure);
            if (Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported()) {
                options(row, name, new String[]{"配置", "添加到桌面"},
                        new Runnable[]{configure, () -> pinSavedWidget(manager, id)});
            }
        }

        if (custom.length > 0 || demo.length > 0) section("已添加到桌面");
        for (int id : custom) {
            JSONObject saved = TemplateWidgetProvider.read(this, id);
            Runnable configure = () -> startActivity(new Intent(this, TemplateActivity.class)
                    .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
            String error = saved.optString("lastError");
            String subtitle = error.isEmpty() ? "自定义模板" : "刷新失败 · " + error;
            LinearLayout row = item(saved.optString("name", "自定义模板"), subtitle,
                    R.drawable.nav_widgets, TemplateActivity.decode(saved.optString("png"), 4), configure);
            ImageView chevron = icon(R.drawable.ui_chevron, MUTED);
            row.addView(chevron, new LinearLayout.LayoutParams(dp(22), dp(22)));
            row.setContentDescription(saved.optString("name", "自定义模板") + "，配置模板与数据");
        }
        if (demo.length > 0) item("每日一词", "已添加 " + demo.length + " 个", R.drawable.ui_spark, null, null);
    }

    private void pinSavedWidget(AppWidgetManager manager, String id) {
        if (Build.VERSION.SDK_INT < 26) return;
        Intent callback = TemplateWidgetProvider.pinCallback(this, id);
        android.app.PendingIntent pending = android.app.PendingIntent.getBroadcast(this, 0, callback,
                android.app.PendingIntent.FLAG_ONE_SHOT | android.app.PendingIntent.FLAG_MUTABLE);
        if (!manager.requestPinAppWidget(new ComponentName(this, TemplateWidgetProvider.class), null, pending)) {
            pending.cancel();
            message("添加到桌面", "当前桌面暂时无法添加小组件");
        }
    }

    private void showTemplates() {
        action(content, "导入 Web 模板", true,
                () -> startActivity(new Intent(this, TemplateActivity.class)
                        .putExtra(TemplateActivity.EXTRA_PICK_ON_START, true)));
        String[] ids = TemplateLibrary.ids(this);
        section("模板库");
        if (ids.length == 0) empty(R.drawable.nav_templates, "导入 Web 设计器导出的 .glimpse 文件");
        for (String id : ids) {
            JSONObject saved = TemplateLibrary.read(this, id);
            String name = saved.optString("name", "未命名模板");
            Runnable preview = () -> startActivity(new Intent(this, TemplateActivity.class)
                    .putExtra(TemplateLibrary.EXTRA_ID, id));
            LinearLayout row = item(name, "Web 模板", R.drawable.nav_templates,
                    TemplateActivity.decode(saved.optString("png"), 4), preview);
            options(row, name, new String[]{"预览与配置", "删除模板"}, new Runnable[]{preview,
                    () -> confirm(name, "删除后，已应用到桌面的实例仍保留当前快照",
                            () -> TemplateLibrary.delete(this, id))});
        }
    }

    private void showSources() {
        action(content, "导入 JSON、SQLite 或 SQL", true, () ->
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_SOURCE));
        List<DataSources.Source> sources = DataSources.list(this);
        section("本地数据");
        if (sources.isEmpty()) empty(R.drawable.nav_sources, "导入文件后可预览数据表");
        for (DataSources.Source source : sources) {
            Runnable preview = () -> showTables(source);
            LinearLayout row = item(source.name, "SQLite 数据库", R.drawable.nav_sources, null, preview);
            options(row, source.name, new String[]{"预览数据", "导出", "重新导入", "重命名", "删除数据源"}, new Runnable[]{preview,
                    () -> startActivity(DataExportActivity.open(this, source.id)),
                    () -> {
                        replacingSource = source.id;
                        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                                .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), REPLACE_SOURCE);
                    },
                    () -> rename(source),
                    () -> confirm(source.name, "删除后，已保存的模板数据和桌面快照仍可查看",
                            () -> DataSources.delete(this, source))});
        }
    }

    private void showSettings() {
        JSONObject fonts = FontLibrary.read(this);
        String current = fonts.optString("name");
        section("本地字体");
        label(content, current.isEmpty() ? "尚未选择字体目录" : current, 15, MUTED, 6);
        Button pick = action(content, "选择字体目录", true, () ->
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), PICK_FONT_DIRECTORY));
        pick.setEnabled(!loadingFonts && widgetFontRefresh == null);
        if (fontStatus != null) label(content, fontStatus, 14, MUTED, 10);

        action(content, "接口凭据", false,
                () -> startActivity(new Intent(this, WidgetCredentialsActivity.class)));
        JSONArray faces = fonts.optJSONArray("faces");
        if (faces == null) return;
        Set<String> names = new LinkedHashSet<>();
        for (int i = 0; i < faces.length(); i++) names.add(faces.optJSONObject(i).optString("name"));
        section("已加载字体 · " + names.size());
        if (fonts.optInt("skipped") > 0) {
            label(content, "有 " + fonts.optInt("skipped") + " 个字体文件无法读取", 14, MUTED, 6);
        }
        if (names.isEmpty()) label(content, "目录中未找到可用的 TTF、OTF、TTC 或 OTC 字体", 14, MUTED, 8);
        for (String family : names) label(content, family, 15, INK, 10);
    }

    private void loadFontDirectory(Uri uri, int flags) {
        Context context = getApplicationContext();
        String previous = FontLibrary.read(this).optString("uri");
        boolean newDirectory = !uri.toString().equals(previous);
        try {
            int permission = flags & Intent.FLAG_GRANT_READ_URI_PERMISSION;
            context.getContentResolver().takePersistableUriPermission(uri, permission);
        } catch (SecurityException error) {
            fontStatus = "无法取得字体目录的读取权限";
            render();
            return;
        }
        loadingFonts = true;
        fontStatus = "正在读取字体名称…";
        if (selectedTab == SETTINGS_TAB) render();
        new Thread(() -> {
            String error = null;
            try {
                FontLibrary.importDirectory(context, uri);
                if (newDirectory && !previous.isEmpty()) releaseFontDirectory(context, Uri.parse(previous));
            } catch (Exception failure) {
                error = failure.getMessage() == null ? "无法读取所选目录" : failure.getMessage();
                if (newDirectory) releaseFontDirectory(context, uri);
            }
            String result = error;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                loadingFonts = false;
                fontStatus = result == null ? "已更新字体目录" : "读取字体失败 · " + result;
                if (selectedTab == SETTINGS_TAB) render();
                if (result == null) refreshWidgetFonts();
            });
        }, "scan-font-directory").start();
    }

    private static void releaseFontDirectory(Context context, Uri uri) {
        try {
            context.getContentResolver().releasePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {
            // The provider may already have revoked the previous grant.
        }
    }

    private void refreshWidgetFonts() {
        if (loadingFonts || widgetFontRefresh != null) return;
        JSONObject fonts = FontLibrary.read(this);
        int[] ids = WidgetFontRefresh.pending(this, fonts.optString("revision"));
        if (ids.length == 0) return;
        try {
            widgetFontRefresh = new WidgetFontRefresh(this, fonts, ids, (updated, failed) -> {
                widgetFontRefresh = null;
                fontStatus = "已更新 " + updated + " 个桌面小组件"
                        + (failed > 0 ? "，" + failed + " 个更新失败" : "");
                render();
            });
            fontStatus = "正在更新桌面小组件…";
            if (selectedTab == SETTINGS_TAB) render();
            widgetFontRefresh.start();
        } catch (RuntimeException unavailable) {
            widgetFontRefresh = null;
            fontStatus = "更新小组件需要可用的 Android System WebView";
            if (selectedTab == SETTINGS_TAB) render();
        }
    }

    @Override
    protected void onDestroy() {
        if (widgetFontRefresh != null) widgetFontRefresh.close();
        super.onDestroy();
    }

    private void showTables(DataSources.Source source) {
        startActivity(DataSourceActivity.open(this, source.id));
    }

    private void rename(DataSources.Source source) {
        EditText input = new EditText(this);
        input.setSingleLine();
        input.setText(source.name);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("重命名数据源")
                .setView(input).setNegativeButton("取消", null).setPositiveButton("保存", null).show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            String name = input.getText().toString().trim();
            if (name.isEmpty()) {
                input.setError("请输入名称");
                return;
            }
            modify(() -> DataSources.rename(this, source, name));
            dialog.dismiss();
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        if (result != RESULT_OK || intent == null || intent.getData() == null) return;
        if (request == PICK_FONT_DIRECTORY) {
            loadFontDirectory(intent.getData(), intent.getFlags());
            return;
        }
        if (request != PICK_SOURCE && request != REPLACE_SOURCE) return;
        Intent importFile = new Intent(this, DataImportActivity.class)
                .setData(intent.getData()).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (request == REPLACE_SOURCE) {
            if (replacingSource == null) return;
            importFile.putExtra(DataImportActivity.EXTRA_REPLACE_SOURCE, replacingSource);
            replacingSource = null;
        }
        startActivity(importFile);
    }

    private interface Modification {
        void run() throws Exception;
    }

    private void confirm(String name, String detail, Modification action) {
        new AlertDialog.Builder(this).setTitle("删除「" + name + "」？").setMessage(detail)
                .setNegativeButton("取消", null).setPositiveButton("删除", (dialog, which) -> modify(action)).show();
    }

    private void modify(Modification action) {
        try {
            action.run();
            render();
        } catch (Exception error) {
            message("操作未完成", error.getMessage());
        }
    }

    private void message(String title, String detail) {
        new AlertDialog.Builder(this).setTitle(title).setMessage(detail).setPositiveButton("关闭", null).show();
    }

    private void section(String value) {
        TextView heading = label(content, value, 15, INK, 24);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
    }

    private void empty(int iconId, String message) {
        LinearLayout panel = surface(content, Color.WHITE, 20, BORDER);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(dp(12), dp(26), dp(12), dp(26));
        ImageView badge = badge(iconId);
        panel.addView(badge, new LinearLayout.LayoutParams(dp(46), dp(46)));
        label(panel, message, 14, MUTED, 10).setGravity(Gravity.CENTER);
    }

    private LinearLayout item(String title, String subtitle, int iconId, Bitmap thumbnail, Runnable open) {
        LinearLayout row = surface(content, Color.WHITE, 18, BORDER);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(12), dp(10), dp(10), dp(10));
        row.setMinimumHeight(dp(74));
        if (open != null) {
            row.setBackground(ripple(Color.WHITE, 18, BORDER));
            row.setFocusable(true);
            row.setOnClickListener(view -> open.run());
        }
        ImageView visual = badge(iconId);
        if (thumbnail != null) {
            visual.setImageTintList(null);
            visual.setImageBitmap(thumbnail);
            visual.setPadding(0, 0, 0, 0);
            visual.setScaleType(ImageView.ScaleType.CENTER_CROP);
            visual.setClipToOutline(true);
        }
        row.addView(visual, new LinearLayout.LayoutParams(dp(48), dp(48)));

        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, -2, 1);
        params.leftMargin = dp(12);
        params.rightMargin = dp(8);
        row.addView(body, params);
        TextView name = label(body, title, 16, INK, 0);
        name.setTypeface(Typeface.DEFAULT_BOLD);
        name.setMaxLines(2);
        name.setEllipsize(TextUtils.TruncateAt.END);
        label(body, subtitle, 13, MUTED, 2);
        return row;
    }

    private void options(LinearLayout row, String name, String[] labels, Runnable[] actions) {
        Button menu = new Button(this);
        menu.setText("⋮");
        menu.setTextSize(23);
        menu.setTextColor(MUTED);
        menu.setContentDescription(name + "，更多操作");
        menu.setBackground(ripple(Color.TRANSPARENT, 24, 0));
        menu.setPadding(0, 0, 0, 0);
        row.addView(menu, new LinearLayout.LayoutParams(dp(48), dp(48)));
        menu.setOnClickListener(view -> {
            PopupMenu popup = new PopupMenu(this, view);
            for (int i = 0; i < labels.length; i++) popup.getMenu().add(0, i, i, labels[i]);
            popup.setOnMenuItemClickListener(item -> {
                actions[item.getItemId()].run();
                return true;
            });
            popup.show();
        });
    }

}
