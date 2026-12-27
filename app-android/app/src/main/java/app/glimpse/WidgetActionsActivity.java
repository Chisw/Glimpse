package app.glimpse;

import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class WidgetActionsActivity extends GlimpseActivity {
    private static final Pattern VARIABLE = Pattern.compile("\\$\\{([^{}]+)\\}");
    private int widgetId;
    private JSONObject state;
    private JSONObject data;
    private JSONObject constants;
    private TextView status;

    static Intent open(Context context, int widgetId) {
        return new Intent(context, WidgetActionsActivity.class)
                .setData(Uri.parse("glimpse://widget-actions/" + widgetId))
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
    }

    static boolean hasActions(JSONObject snapshot) {
        try {
            return hasActionsIn(new JSONObject(snapshot.getString("template")).optJSONObject("root"));
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean hasActionsIn(JSONObject node) {
        if (node == null || node.optBoolean("hidden")) return false;
        if (node.optJSONObject("action") != null) return true;
        JSONArray children = node.optJSONArray("children");
        for (int i = 0; children != null && i < children.length(); i++) {
            if (hasActionsIn(children.optJSONObject(i))) return true;
        }
        return false;
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout body = detailPage("小组件动作");
        widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        if (!TemplateWidgetProvider.ownsWidget(this, widgetId)) {
            finish();
            return;
        }
        state = TemplateWidgetProvider.read(this, widgetId);
        status = label(body, "", 14, MUTED, 0);
        try {
            JSONObject template = new JSONObject(state.getString("template"));
            JSONObject root = template.getJSONObject("root");
            String input = state.optString("data");
            data = input.trim().isEmpty() ? WidgetQueries.object(template, "mockData") : new JSONObject(input);
            constants = WidgetQueries.object(root, "constants");
            show(body, root);
        } catch (Exception invalid) {
            status.setText("无法读取小组件动作");
        }
    }

    private void show(LinearLayout body, JSONObject node) {
        if (node == null || node.optBoolean("hidden") || !visible(node.optJSONObject("visibilityCondition"))) return;
        JSONObject action = node.optJSONObject("action");
        if (action != null) {
            String type = action.optString("type");
            String prefix;
            switch (type) {
                case "query": prefix = "执行查询"; break;
                case "refresh": prefix = "刷新"; break;
                case "url": prefix = "打开链接"; break;
                case "request": prefix = "发送请求"; break;
                default: prefix = "";
            }
            if (!prefix.isEmpty()) {
                String title = node.optString("name", node.optString("content")).trim();
                navigationRow(body, title.isEmpty() ? prefix : prefix + " · " + title,
                        R.drawable.ui_arrow, () -> execute(action));
            }
        }
        JSONArray children = node.optJSONArray("children");
        for (int i = 0; children != null && i < children.length(); i++) show(body, children.optJSONObject(i));
    }

    private boolean visible(JSONObject condition) {
        if (condition == null) return true;
        Object value = conditionValue(condition.optString("path"));
        Object expected = condition.opt("value");
        String operator = condition.optString("operator");
        boolean numbers = value instanceof Number && expected instanceof Number;
        boolean equal = numbers ? ((Number) value).doubleValue() == ((Number) expected).doubleValue()
                : java.util.Objects.equals(value, expected);
        if ("=".equals(operator)) return equal;
        if ("!=".equals(operator)) return !equal;
        if (!numbers) return false;
        double left = ((Number) value).doubleValue();
        double right = ((Number) expected).doubleValue();
        switch (operator) {
            case ">": return left > right;
            case ">=": return left >= right;
            case "<": return left < right;
            case "<=": return left <= right;
            default: return true;
        }
    }

    private void execute(JSONObject action) {
        try {
            switch (action.optString("type")) {
                case "query":
                    JSONArray requested = action.getJSONArray("queries");
                    JSONObject configured = WidgetQueries.object(state, "queryBindings");
                    List<String> names = new ArrayList<>();
                    for (int i = 0; i < requested.length(); i++) {
                        String name = requested.getString(i);
                        if (!configured.has(name)) throw new IllegalArgumentException("未配置查询「" + name + "」");
                        names.add(name);
                    }
                    refresh(names.toArray(new String[0]));
                    break;
                case "refresh":
                    refresh(null);
                    break;
                case "url":
                    startActivity(new Intent(Intent.ACTION_VIEW, address(interpolate(action.getString("url"), true)))
                            .addCategory(Intent.CATEGORY_BROWSABLE));
                    break;
                case "request":
                    confirmRequest(action);
                    break;
            }
        } catch (Exception error) {
            status.setText(error.getMessage());
        }
    }

    private void refresh(String[] names) {
        if (WidgetQueries.object(state, "queryBindings").length() == 0) {
            status.setText("请先在小组件配置中添加查询");
            return;
        }
        status.setText(WidgetRefreshService.request(this, widgetId, names) ? "已请求刷新桌面" : "暂时无法刷新");
    }

    private void confirmRequest(JSONObject action) throws Exception {
        JSONObject request = new JSONObject(action.toString());
        Uri destination = address(interpolate(request.getString("url"), true));
        request.put("url", destination.toString());
        JSONObject headers = WidgetQueries.object(request, "headers");
        for (Iterator<String> names = headers.keys(); names.hasNext();) {
            String name = names.next();
            String text = interpolate(headers.getString(name), false);
            if (text.contains("\r") || text.contains("\n")) throw new IllegalArgumentException("请求头不能换行");
            headers.put(name, text);
        }
        Object payload = request.opt("body");
        if (payload != null) {
            Object resolved = resolveBody(payload);
            request.put("body", resolved instanceof String ? JSONObject.quote((String) resolved)
                    : String.valueOf(resolved));
        }
        if ("GET".equals(request.optString("method"))) request.remove("body");
        new AlertDialog.Builder(this).setTitle("发送接口请求？")
                .setMessage(request.optString("method") + " · " + destination.getHost())
                .setNegativeButton("取消", null).setPositiveButton("发送", (dialog, button) -> {
                    status.setText("正在发送请求…");
                    new Thread(() -> {
                        String message;
                        try {
                            WidgetQueries.fetch(getApplicationContext(), request, false);
                            message = "请求成功";
                        } catch (Exception failure) {
                            message = "请求失败 · " + failure.getMessage();
                        }
                        String result = message;
                        runOnUiThread(() -> {
                            if (!isDestroyed()) status.setText(result);
                        });
                    }, "template-request").start();
                }).show();
    }

    private Object resolveBody(Object payload) throws Exception {
        if (payload instanceof String) {
            String text = (String) payload;
            Matcher exact = VARIABLE.matcher(text);
            if (exact.matches()) return lookup(exact.group(1));
            if (text.matches("\\$[\\p{L}\\p{N}_-]+")) return lookup("$CONSTS." + text);
            return interpolate(text, false);
        }
        if (payload instanceof JSONObject) {
            JSONObject mapped = new JSONObject();
            JSONObject object = (JSONObject) payload;
            for (Iterator<String> keys = object.keys(); keys.hasNext();) {
                String key = keys.next();
                mapped.put(key, resolveBody(object.get(key)));
            }
            return mapped;
        }
        if (payload instanceof JSONArray) {
            JSONArray mapped = new JSONArray();
            JSONArray array = (JSONArray) payload;
            for (int i = 0; i < array.length(); i++) mapped.put(resolveBody(array.get(i)));
            return mapped;
        }
        return payload;
    }

    private String interpolate(String template, boolean encode) {
        if (!encode && template.matches("\\$[\\p{L}\\p{N}_-]+")) return String.valueOf(lookup("$CONSTS." + template));
        Matcher matcher = VARIABLE.matcher(template);
        StringBuffer result = new StringBuffer();
        while (matcher.find()) {
            Object value = lookup(matcher.group(1));
            if (value instanceof JSONObject || value instanceof JSONArray || encode && value == JSONObject.NULL) {
                throw new IllegalArgumentException("无法插入字段「" + matcher.group(1) + "」");
            }
            String replacement = String.valueOf(value);
            matcher.appendReplacement(result, Matcher.quoteReplacement(encode ? Uri.encode(replacement) : replacement));
        }
        matcher.appendTail(result);
        return result.toString();
    }

    private Object conditionValue(String path) {
        Object value = data;
        for (String part : path.split("\\.")) {
            value = value instanceof JSONObject ? ((JSONObject) value).opt(part) : null;
        }
        return value;
    }

    private Object lookup(String expression) {
        String path = expression.trim();
        Object value;
        if (path.startsWith("$CONSTS.")) {
            JSONObject item = constants.optJSONObject(path.substring("$CONSTS.".length()));
            value = item == null ? null : item.opt("value");
        } else {
            value = conditionValue(path);
        }
        if (value == null) throw new IllegalArgumentException("缺少字段「" + path + "」");
        return value;
    }

    private static Uri address(String value) {
        Uri uri = Uri.parse(value);
        if ((! "http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme()))
                || uri.getHost() == null || uri.getUserInfo() != null) {
            throw new IllegalArgumentException("仅支持 HTTP 或 HTTPS 地址");
        }
        return uri;
    }
}
