package app.glimpse;

import android.content.Context;
import android.database.Cursor;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Random;

final class WidgetQueries {
    static final String[] MODES = {"first", "sequence", "random", "unique"};
    static final String[] MODE_LABELS = {"固定首条", "顺序", "随机", "随机不重复"};
    static final int[] INTERVALS = {0, 15, 30, 60, 120, 360, 1440};
    static final String[] INTERVAL_LABELS = {"手动", "15 分钟", "30 分钟", "1 小时", "2 小时", "6 小时", "每天"};
    private static final Random RANDOM = new Random();
    private static final java.util.concurrent.ScheduledExecutorService TIMEOUTS =
            java.util.concurrent.Executors.newSingleThreadScheduledExecutor();

    static final class Result {
        final JSONObject data;
        final JSONObject state;

        Result(JSONObject data, JSONObject state) {
            this.data = data;
            this.state = state;
        }
    }

    private WidgetQueries() {}

    static JSONObject object(JSONObject parent, String key) {
        JSONObject result = parent.optJSONObject(key);
        return result == null ? new JSONObject() : result;
    }

    static Result run(Context context, JSONObject bindings, JSONObject seed, JSONObject previous, List<String> names)
            throws Exception {
        JSONObject data = new JSONObject(seed.toString());
        JSONObject state = new JSONObject(previous.toString());
        for (Iterator<String> keys = bindings.keys(); keys.hasNext();) {
            String name = keys.next();
            if (names != null && !names.contains(name)) continue;
            JSONObject binding = bindings.getJSONObject(name);
            JSONObject cursor = new JSONObject(object(state, name).toString());
            try {
                JSONObject query = QueryLibrary.read(context, binding.getString("queryId"));
                if (query == null) throw new IOException("查询已删除或不可用，请重新绑定");
                // The display name can change without restarting the widget's row sequence.
                query.remove("name");
                query.remove("resultFields");
                JSONObject row = query.has("url") ? fetch(context, query, true) : local(context, query, cursor);
                JSONObject mapping = object(binding, "mapping");
                JSONObject values = new JSONObject(row.toString());
                for (Iterator<String> targets = mapping.keys(); targets.hasNext();) {
                    String target = targets.next();
                    String source = mapping.getString(target);
                    Object value = row.has(source) ? row.opt(source) : field(row, source);
                    putPath(values, target, value == null ? JSONObject.NULL : value);
                }
                data.put(name, values);
                state.put(name, cursor);
            } catch (Exception error) {
                throw new IOException("查询「" + name + "」：" + error.getMessage(), error);
            }
        }
        return new Result(data, state);
    }

    static boolean fieldPath(String value) {
        if (value.isEmpty()) return false;
        for (String key : value.split("\\.", -1)) {
            if (key.isEmpty() || !key.equals(key.trim()) || "__proto__".equals(key)
                    || "prototype".equals(key) || "constructor".equals(key)) return false;
        }
        return true;
    }

    private static void putPath(JSONObject object, String target, Object value) throws Exception {
        if (!fieldPath(target)) throw new IOException("模板字段路径无效");
        String[] path = target.split("\\.");
        JSONObject current = object;
        for (int i = 0; i < path.length - 1; i++) {
            JSONObject nested = current.optJSONObject(path[i]);
            if (nested == null) {
                nested = new JSONObject();
                current.put(path[i], nested);
            }
            current = nested;
        }
        current.put(path[path.length - 1], value);
    }

    private static Object field(JSONObject object, String path) {
        Object current = object;
        for (String key : path.split("\\.")) {
            if (!(current instanceof JSONObject)) return null;
            current = ((JSONObject) current).opt(key);
        }
        return current;
    }

    private static JSONObject local(Context context, JSONObject query, JSONObject state) throws Exception {
        android.os.CancellationSignal cancellation = new android.os.CancellationSignal();
        java.util.concurrent.ScheduledFuture<?> timeout = TIMEOUTS.schedule(cancellation::cancel, 8,
                java.util.concurrent.TimeUnit.SECONDS);
        try {
            return local(context, query, state, cancellation);
        } catch (android.os.OperationCanceledException error) {
            throw new IOException("本地查询超时");
        } finally {
            timeout.cancel(false);
        }
    }

    private static JSONObject local(Context context, JSONObject query, JSONObject state,
                                    android.os.CancellationSignal cancellation) throws Exception {
        DataSources.Source source = source(context, query);
        String table = query.optString("table");
        String sql = query.optString("sql").trim();
        String selection = selection(context, source, table, sql);
        // Computed or aliased SQL result columns need their actual SQLite value types.
        String typeTable = sql.isEmpty() ? table : "";
        List<String> args = new ArrayList<>();
        String filter = query.optString("filterColumn").trim();
        String key = query.optString("key").trim();
        String from = " FROM (" + selection + ") AS source_rows";
        if (!filter.isEmpty() || !key.isEmpty()) {
            try (DataSources.TableRows rows = DataSources.openQuery(context, source, typeTable,
                    "SELECT *" + from + " LIMIT 0", null, cancellation)) {
                List<String> columns = java.util.Arrays.asList(rows.cursor.getColumnNames());
                if (!filter.isEmpty() && !columns.contains(filter)) throw new IOException("筛选列不存在：" + filter);
                if (!key.isEmpty() && !columns.contains(key)) throw new IOException("排序列不存在：" + key);
            }
        }
        if (!filter.isEmpty()) {
            String operator = query.optString("filterOperator", "=");
            if (!java.util.Arrays.asList("=", "!=", ">", ">=", "<", "<=", "LIKE").contains(operator)) {
                throw new IOException("不支持筛选运算符");
            }
            from += " WHERE " + DataSources.identifier(filter) + " " + operator + " ?";
            args.add(query.optString("filterValue"));
        }
        long count;
        try (DataSources.TableRows rows = DataSources.openQuery(context, source, typeTable,
                "SELECT COUNT(*)" + from, args.toArray(new String[0]), cancellation)) {
            rows.cursor.moveToFirst();
            count = rows.cursor.getLong(0);
        }
        int start = Math.max(0, query.optInt("start", 1) - 1);
        int end = query.optInt("end", 0);
        int available = (int) Math.max(0, Math.min(Integer.MAX_VALUE,
                (end > 0 ? Math.min(count, end) : count) - start));
        if (available < 1) throw new IOException("筛选范围内没有数据");
        String signature = query.toString() + "/" + available;
        long step = signature.equals(state.optString("signature")) ? state.optLong("step") : 0;
        int position;
        switch (query.optString("mode")) {
            case "sequence":
                position = (int) (step % available);
                break;
            case "random":
                position = RANDOM.nextInt(available);
                break;
            case "unique":
                long round = step / available;
                long random = signature.equals(state.optString("signature"))
                        ? state.optLong("seed") : RANDOM.nextLong();
                Random permutation = new Random(random ^ round);
                int origin = permutation.nextInt(available);
                int stride = available < 2 ? 1 : permutation.nextInt(available - 1) + 1;
                while (divisor(stride, available) != 1) stride = stride == available - 1 ? 1 : stride + 1;
                position = (int) ((origin + (step % available) * stride) % available);
                state.put("seed", random);
                break;
            default:
                position = 0;
        }
        String order = key.isEmpty() ? "" : " ORDER BY " + DataSources.identifier(key);
        args.add(Long.toString(start + (long) position));
        try (DataSources.TableRows rows = DataSources.openQuery(context, source, typeTable,
                "SELECT *" + from + order + " LIMIT 1 OFFSET ?", args.toArray(new String[0]), cancellation)) {
            Cursor cursor = rows.cursor;
            if (!cursor.moveToFirst()) throw new IOException("没有找到查询记录");
            JSONObject read = new JSONObject();
            for (int i = 0; i < cursor.getColumnCount(); i++) read.put(cursor.getColumnName(i), rows.value(i));
            state.put("signature", signature).put("step", step + 1);
            return read;
        }
    }

    static JSONObject previewFields(Context context, JSONObject query) throws Exception {
        if (query.has("url")) {
            JSONObject fields = new JSONObject();
            collectFields(fetch(context, query, true), "", fields, 0);
            return fields;
        }
        DataSources.Source source = source(context, query);
        String sql = query.optString("sql").trim();
        String table = query.optString("table");
        String selection = selection(context, source, table, sql);
        android.os.CancellationSignal cancellation = new android.os.CancellationSignal();
        java.util.concurrent.ScheduledFuture<?> timeout = TIMEOUTS.schedule(cancellation::cancel, 8,
                java.util.concurrent.TimeUnit.SECONDS);
        try (DataSources.TableRows rows = DataSources.openQuery(context, source, sql.isEmpty() ? table : "",
                "SELECT * FROM (" + selection + ") AS source_rows LIMIT 32", null, cancellation)) {
            JSONObject fields = new JSONObject();
            String[] columns = rows.cursor.getColumnNames();
            String[] types = new String[columns.length];
            for (int i = 0; i < columns.length; i++) {
                ColumnType declared = rows.type(i);
                types[i] = declared == null ? "UNKNOWN" : declared.name();
            }
            while (rows.cursor.moveToNext()) {
                for (int i = 0; i < columns.length; i++) {
                    if (rows.type(i) != null) continue;
                    String observed = valueType(rows.value(i));
                    if ("UNKNOWN".equals(observed)) continue;
                    if ("UNKNOWN".equals(types[i])) types[i] = observed;
                    else if (!types[i].equals(observed)) types[i] = "MIXED";
                }
            }
            for (int i = 0; i < columns.length; i++) fields.put(columns[i], types[i]);
            return fields;
        } catch (android.os.OperationCanceledException error) {
            throw new IOException("本地查询超时");
        } finally {
            timeout.cancel(false);
        }
    }

    private static void collectFields(JSONObject data, String prefix, JSONObject fields, int depth)
            throws Exception {
        if (depth > 8) return;
        for (Iterator<String> keys = data.keys(); keys.hasNext() && fields.length() < 200;) {
            String key = keys.next();
            String path = prefix + key;
            Object value = data.opt(key);
            fields.put(path, valueType(value));
            if (value instanceof JSONObject) collectFields((JSONObject) value, path + ".", fields, depth + 1);
        }
    }

    private static String valueType(Object value) {
        if (value instanceof String) return "STRING";
        if (value instanceof Number) return "NUMBER";
        if (value instanceof Boolean) return "BOOLEAN";
        if (value instanceof JSONObject) return "OBJECT";
        if (value instanceof org.json.JSONArray) return "ARRAY";
        return "UNKNOWN";
    }

    private static DataSources.Source source(Context context, JSONObject query) throws Exception {
        DataSources.Source source = DataSourceActivity.findSource(context, query.getString("source"));
        if (source == null) throw new IOException("数据源已删除或不可用");
        return source;
    }

    private static String selection(Context context, DataSources.Source source, String table, String sql)
            throws IOException {
        if (!sql.isEmpty()) return readOnly(sql);
        if (!DataSources.tables(context, source).contains(table)) throw new IOException("数据表不可用");
        return "SELECT * FROM " + DataSources.identifier(table);
    }

    static String readOnly(String sql) throws IOException {
        String text = sql.trim();
        if (text.endsWith(";")) text = text.substring(0, text.length() - 1).trim();
        String upper = text.toUpperCase(java.util.Locale.ROOT);
        if (!upper.matches("(?s)^(SELECT|WITH)\\b.*") || text.indexOf(';') >= 0) {
            throw new IOException("高级查询只接受一条 SELECT 或 WITH 查询");
        }
        // The connection is read-only and the statement is also nested inside a SELECT.
        return text;
    }

    private static int divisor(int a, int b) {
        while (b != 0) {
            int remainder = a % b;
            a = b;
            b = remainder;
        }
        return a;
    }

    static JSONObject fetch(Context context, JSONObject query, boolean readJson) throws Exception {
        URL url = new URL(query.getString("url"));
        if ((!url.getProtocol().equals("https") && !url.getProtocol().equals("http"))
                || url.getHost().isEmpty() || url.getUserInfo() != null) {
            throw new IOException("只支持 HTTP 或 HTTPS 地址");
        }
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(8000);
        connection.setRequestMethod(query.optString("method", "GET"));
        try {
            JSONObject headers = object(query, "headers");
            for (Iterator<String> names = headers.keys(); names.hasNext();) {
                String name = names.next();
                String value = WidgetCredentials.resolve(context, headers.getString(name), "https".equals(url.getProtocol()));
                if (value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) throw new IOException("请求头不能换行");
                connection.setRequestProperty(name, value);
            }
            if (query.has("body") && query.opt("body") != JSONObject.NULL) {
                Object body = query.opt("body");
                connection.setDoOutput(true);
                if (connection.getRequestProperty("Content-Type") == null) {
                    connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                }
                try (java.io.OutputStream out = connection.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("HTTP " + status);
            if (!readJson) return new JSONObject();
            try (InputStream in = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int size;
                while ((size = in.read(buffer)) != -1) {
                    if (bytes.size() + size > 2 * 1024 * 1024) throw new IOException("接口响应超过 2 MiB");
                    bytes.write(buffer, 0, size);
                }
                if (bytes.size() == 0) return new JSONObject();
                JSONTokener parser = new JSONTokener(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
                Object value = parser.nextValue();
                if (parser.nextClean() != 0) throw new IOException("接口响应包含多余内容");
                return value instanceof JSONObject ? (JSONObject) value : new JSONObject().put("value", value);
            }
        } finally {
            connection.disconnect();
        }
    }
}
