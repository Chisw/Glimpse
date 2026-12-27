package app.glimpse;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

final class DataSources {
    static final class Source {
        final String id;
        final String name;

        Source(String id, String name) {
            this.id = id;
            this.name = name;
        }
    }

    private DataSources() {}

    private static File directory(Context context, String id) {
        File data = new File(context.getFilesDir(), "data");
        File current = new File(data, id);
        File backup = new File(data, id + ".backup");
        if (!current.exists() && backup.exists()) backup.renameTo(current);
        return current;
    }

    private static File database(Context context, Source source) {
        return new File(directory(context, source.id), "sqlite.db");
    }

    private static SQLiteDatabase catalog(Context context) {
        SQLiteDatabase db = context.openOrCreateDatabase("sources.db", Context.MODE_PRIVATE, null);
        db.execSQL("CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, name TEXT NOT NULL)");
        return db;
    }

    static List<Source> list(Context context) {
        List<Source> sources = new ArrayList<>();
        try (SQLiteDatabase db = catalog(context);
             Cursor rows = db.query("sources", null, null, null, null, null, "name COLLATE NOCASE")) {
            while (rows.moveToNext()) sources.add(new Source(rows.getString(0), rows.getString(1)));
        }
        return sources;
    }

    static void saveImport(Context context, String name, File prepared, JSONObject types, Source replacing)
            throws IOException {
        Source source = replacing == null ? new Source(UUID.randomUUID().toString(), name) : replacing;
        File folder = directory(context, source.id);
        File staged = new File(folder.getParentFile(), source.id + ".staged-" + UUID.randomUUID());
        if (!staged.mkdirs()) throw new IOException("无法创建数据源目录");
        try {
            try (InputStream in = new java.io.FileInputStream(prepared);
                 FileOutputStream out = new FileOutputStream(new File(staged, "sqlite.db"))) {
                byte[] buffer = new byte[8192];
                int size;
                while ((size = in.read(buffer)) != -1) out.write(buffer, 0, size);
            }
            try (FileOutputStream out = new FileOutputStream(new File(staged, "types.json"))) {
                out.write(types.toString().getBytes(StandardCharsets.UTF_8));
            }
            synchronized (DataSources.class) {
                File backup = new File(folder.getParentFile(), source.id + ".backup");
                if (replacing != null) {
                    if (DataSourceActivity.findSource(context, source.id) == null) throw new IOException("数据源已删除");
                    deleteFolder(backup);
                    if (!folder.renameTo(backup)) throw new IOException("无法暂存旧数据");
                }
                if (!staged.renameTo(folder)) {
                    if (replacing != null) backup.renameTo(folder);
                    throw new IOException("无法保存导入数据");
                }
                if (replacing != null) {
                    deleteFolder(backup);
                } else {
                    try (SQLiteDatabase db = catalog(context)) {
                        ContentValues values = new ContentValues();
                        values.put("id", source.id);
                        values.put("name", source.name);
                        db.insertOrThrow("sources", null, values);
                    } catch (RuntimeException failed) {
                        deleteFolder(folder);
                        throw failed;
                    }
                }
            }
        } finally {
            deleteFolder(staged);
        }
    }

    private static void deleteFolder(File folder) {
        File[] files = folder.listFiles();
        if (files != null) for (File file : files) file.delete();
        folder.delete();
    }

    private static File typesFile(Context context, Source source) {
        return new File(directory(context, source.id), "types.json");
    }

    private static JSONObject readTypes(Context context, Source source) throws IOException, JSONException {
        File file = typesFile(context, source);
        if (!file.isFile()) return null;
        try (InputStream in = new java.io.FileInputStream(file);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int size;
            while ((size = in.read(buffer)) != -1) out.write(buffer, 0, size);
            return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    static String identifier(String name) {
        return "\"" + name.replace("\"", "\"\"") + "\"";
    }

    private static SQLiteDatabase open(Context context, Source source) {
        return SQLiteDatabase.openDatabase(database(context, source).getPath(), null, SQLiteDatabase.OPEN_READONLY);
    }

    static synchronized List<String> tables(Context context, Source source) {
        try (SQLiteDatabase db = open(context, source)) {
            return tables(db);
        }
    }

    static List<String> tables(SQLiteDatabase db) {
        List<String> tables = new ArrayList<>();
        try (Cursor rows = db.rawQuery("SELECT name FROM sqlite_master WHERE type = 'table'"
                + " AND name NOT GLOB 'sqlite_*' AND name NOT IN ('android_metadata', '_glimpse_json_import')"
                + " ORDER BY CASE WHEN name = 'main' THEN 0 ELSE 1 END, name", null)) {
            while (rows.moveToNext()) tables.add(rows.getString(0));
        }
        return tables;
    }

    static Map<String, ColumnType> declaredTypes(SQLiteDatabase db, String table) {
        Map<String, ColumnType> columns = new LinkedHashMap<>();
        try (Cursor definitions = db.rawQuery("PRAGMA table_info(" + identifier(table) + ")", null)) {
            int name = definitions.getColumnIndexOrThrow("name");
            int type = definitions.getColumnIndexOrThrow("type");
            while (definitions.moveToNext()) {
                columns.put(definitions.getString(name), ColumnType.declared(definitions.getString(type)));
            }
        }
        return columns;
    }

    static final class TableRows implements AutoCloseable {
        private final SQLiteDatabase db;
        final Cursor cursor;
        private final boolean decodeJson;
        private final ColumnType[] types;
        private final boolean confirmed;

        TableRows(SQLiteDatabase db, Cursor cursor, boolean decodeJson, JSONObject columns, String table)
                throws JSONException {
            this.db = db;
            this.cursor = cursor;
            this.decodeJson = decodeJson;
            String[] names = cursor.getColumnNames();
            types = new ColumnType[names.length];
            confirmed = columns != null;
            if (confirmed) {
                for (int i = 0; i < names.length; i++) types[i] = columns.has(names[i]) ? ColumnType.valueOf(columns.getString(names[i])) : null;
            } else {
                Map<String, ColumnType> declared = declaredTypes(db, table);
                for (int i = 0; i < names.length; i++) types[i] = declared.get(names[i]);
            }
        }

        ColumnType type(int index) {
            return types[index];
        }

        Object exportValue(int index) throws JSONException {
            if (!confirmed && cursor.getType(index) == Cursor.FIELD_TYPE_BLOB) return cursor.getBlob(index);
            Object cell = value(index);
            if (cell == JSONObject.NULL) return null;
            if (cell instanceof Boolean) return (Boolean) cell ? 1L : 0L;
            if (cell instanceof String || cell instanceof Number) return cell;
            return cell.toString();
        }

        Object value(int index) throws JSONException {
            Object value = readValue(cursor, index, decodeJson);
            if (!confirmed || types[index] == null) return value;
            Object converted = types[index].convert(value);
            return converted == null ? JSONObject.NULL : converted;
        }

        @Override
        public void close() {
            try {
                cursor.close();
            } finally {
                db.close();
            }
        }
    }

    static synchronized long rowCount(Context context, Source source, String table) throws JSONException {
        if (!tables(context, source).contains(table)) throw new JSONException("数据表不可用");
        try (SQLiteDatabase db = open(context, source)) {
            return DatabaseUtils.longForQuery(db, "SELECT COUNT(*) FROM " + identifier(table), null);
        }
    }

    static TableRows openTable(Context context, Source source, String table, int limit, long offset)
            throws JSONException {
        if (!tables(context, source).contains(table)) throw new JSONException("数据表不可用");
        String sql = "SELECT * FROM " + identifier(table) + " LIMIT ? OFFSET ?";
        return openQuery(context, source, table, sql, new String[]{Integer.toString(limit), Long.toString(offset)});
    }

    static TableRows openQuery(Context context, Source source, String table, String sql, String[] args)
            throws JSONException {
        return openQuery(context, source, table, sql, args, null);
    }

    static synchronized TableRows openQuery(Context context, Source source, String table, String sql, String[] args,
                                            android.os.CancellationSignal cancellation) throws JSONException {
        JSONObject schema;
        try {
            schema = readTypes(context, source);
        } catch (IOException error) {
            throw new JSONException("无法读取列类型配置");
        }
        JSONObject columns = schema == null ? null : schema.optJSONObject(table);
        SQLiteDatabase db = open(context, source);
        Cursor rows = null;
        try {
            boolean decodeJson = false;
            if (schema == null && table.equals("main")) {
                // Older JSON imports stored JSON-encoded cells.
                try (Cursor metadata = db.rawQuery("SELECT 1 FROM sqlite_master WHERE name = '_glimpse_json_import'", null)) {
                    decodeJson = metadata.moveToFirst();
                }
            }
            rows = db.rawQuery(sql, args, cancellation);
            return new TableRows(db, rows, decodeJson, columns, table);
        } catch (RuntimeException | JSONException error) {
            if (rows != null) rows.close();
            db.close();
            throw error;
        }
    }

    static Object readValue(Cursor rows, int index, boolean decodeJson) throws JSONException {
        switch (rows.getType(index)) {
            case Cursor.FIELD_TYPE_INTEGER: return rows.getLong(index);
            case Cursor.FIELD_TYPE_FLOAT: return rows.getDouble(index);
            case Cursor.FIELD_TYPE_STRING:
                String text = rows.getString(index);
                return decodeJson ? new JSONTokener(text).nextValue() : text;
            default: return JSONObject.NULL;
        }
    }

    static JSONArray preview(Context context, Source source, String table, int limit) throws JSONException {
        JSONArray result = new JSONArray();
        try (TableRows tableRows = openTable(context, source, table, limit, 0)) {
            Cursor rows = tableRows.cursor;
            while (rows.moveToNext()) {
                JSONObject row = new JSONObject();
                for (int i = 0; i < rows.getColumnCount(); i++) {
                    row.put(rows.getColumnName(i), tableRows.value(i));
                }
                result.put(row);
            }
        }
        return result;
    }

    static void rename(Context context, Source source, String name) {
        ContentValues values = new ContentValues();
        values.put("name", name);
        try (SQLiteDatabase db = catalog(context)) {
            db.update("sources", values, "id = ?", new String[]{source.id});
        }
    }

    static synchronized void delete(Context context, Source source) {
        try (SQLiteDatabase db = catalog(context)) {
            db.delete("sources", "id = ?", new String[]{source.id});
        }
        removeFiles(context, source);
    }

    private static void removeFiles(Context context, Source source) {
        SQLiteDatabase.deleteDatabase(database(context, source));
        typesFile(context, source).delete();
        directory(context, source.id).delete();
    }
}
