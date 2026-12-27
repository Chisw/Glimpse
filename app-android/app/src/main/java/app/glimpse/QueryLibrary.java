package app.glimpse;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.UUID;

final class QueryLibrary {
    private QueryLibrary() {}

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("query_library", Context.MODE_PRIVATE);
    }

    static String[] ids(Context context) {
        String[] ids = store(context).getAll().keySet().toArray(new String[0]);
        java.util.Arrays.sort(ids, (first, second) -> {
            int byName = name(context, first).compareToIgnoreCase(name(context, second));
            return byName == 0 ? first.compareTo(second) : byName;
        });
        return ids;
    }

    static String name(Context context, String id) {
        JSONObject query = read(context, id);
        return query == null ? "查询已删除" : query.optString("name");
    }

    static JSONObject read(Context context, String id) {
        String value = store(context).getString(id, null);
        if (value == null) return null;
        try {
            return new JSONObject(value);
        } catch (JSONException invalid) {
            return null;
        }
    }

    static void save(Context context, String id, JSONObject query) throws IOException {
        String key = id == null ? UUID.randomUUID().toString() : id;
        if (!store(context).edit().putString(key, query.toString()).commit()) {
            throw new IOException("无法保存查询");
        }
    }

    static void delete(Context context, String id) throws IOException {
        if (!store(context).edit().remove(id).commit()) throw new IOException("无法删除查询");
    }
}
