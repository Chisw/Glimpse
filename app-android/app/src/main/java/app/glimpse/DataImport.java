package app.glimpse;

import android.content.Context;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import android.net.Uri;
import android.util.JsonReader;
import android.util.JsonToken;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

final class DataImport implements AutoCloseable {
    private static final byte[] SQLITE_HEADER = "SQLite format 3\u0000".getBytes(StandardCharsets.US_ASCII);
    private static final int MAX_COLUMNS = 128;
    private static final String JSON_TABLE = "main";

    static final class Column {
        final String name;
        private final ColumnType declared;
        private ColumnType observed;
        private boolean mixed;
        private boolean booleanCompatible = true;

        Column(String name, ColumnType declared) {
            this.name = name;
            this.declared = declared;
        }

        void observe(Object value) {
            if (value == null || value == JSONObject.NULL) return;
            ColumnType type = ColumnType.detect(value);
            if (observed != null && type != observed) mixed = true;
            observed = type;
            if (declared == ColumnType.BOOLEAN && booleanCompatible) {
                try {
                    ColumnType.BOOLEAN.convert(value);
                } catch (IllegalArgumentException error) {
                    booleanCompatible = false;
                }
            }
        }

        ColumnType suggestion() {
            if (declared == ColumnType.BOOLEAN && booleanCompatible) return ColumnType.BOOLEAN;
            if (mixed) return null;
            return observed == null ? declared : observed;
        }
    }

    static final class Table {
        final String name;
        final List<Column> columns;

        Table(String name, List<Column> columns) {
            this.name = name;
            this.columns = columns;
        }
    }

    private final File file;
    private final boolean sqlite;
    final List<Table> tables;

    private DataImport(File file, boolean sqlite, List<Table> tables) {
        this.file = file;
        this.sqlite = sqlite;
        this.tables = tables;
    }

    static DataImport prepare(Context context, Uri uri) throws IOException, JSONException {
        File staged = File.createTempFile("data-import-", ".tmp", context.getCacheDir());
        boolean prepared = false;
        try {
            boolean sqlite = stage(context, uri, staged);
            if (!sqlite && isSql(staged)) {
                File converted = File.createTempFile("sql-import-", ".db", context.getCacheDir());
                try {
                    SqliteDump.convert(staged, converted);
                    if (!staged.delete() || !converted.renameTo(staged)) throw new IOException("无法保存转换结果");
                } finally {
                    SQLiteDatabase.deleteDatabase(converted);
                }
                sqlite = true;
            }
            List<Table> tables = sqlite ? inspectSqlite(staged) : Collections.singletonList(inspectJson(staged));
            DataImport draft = new DataImport(staged, sqlite, tables);
            prepared = true;
            return draft;
        } finally {
            if (!prepared) staged.delete();
        }
    }

    private static boolean isSql(File file) throws IOException {
        try (InputStreamReader reader = new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8)) {
            int first;
            do { first = reader.read(); } while (first == '\uFEFF' || first != -1 && Character.isWhitespace(first));
            return first != -1 && first != '{' && first != '[';
        }
    }

    private static boolean stage(Context context, Uri uri, File staged) throws IOException {
        InputStream input = context.getContentResolver().openInputStream(uri);
        if (input == null) throw new IOException("无法读取文件");
        try (BufferedInputStream in = new BufferedInputStream(input);
             FileOutputStream out = new FileOutputStream(staged)) {
            in.mark(SQLITE_HEADER.length);
            boolean sqlite = true;
            for (byte expected : SQLITE_HEADER) {
                if (in.read() != expected) {
                    sqlite = false;
                    break;
                }
            }
            in.reset();
            int limitMiB = sqlite ? 64 : 16;
            byte[] buffer = new byte[8192];
            int total = 0;
            int size;
            while ((size = in.read(buffer)) != -1) {
                total += size;
                if (total > limitMiB * 1024 * 1024) throw new IOException("文件不得超过 " + limitMiB + " MiB");
                out.write(buffer, 0, size);
            }
            return sqlite;
        }
    }

    private static Table inspectJson(File file) throws IOException {
        Map<String, Column> columns = new LinkedHashMap<>();
        Map<String, String> sqliteNames = new LinkedHashMap<>();
        scanJson(file, (row, fields) -> {
            for (Map.Entry<String, Object> field : fields.entrySet()) {
                String name = field.getKey();
                Column column = columns.get(name);
                if (column == null) {
                    String lowerCase = name.toLowerCase(Locale.ROOT);
                    if (name.isEmpty() || name.indexOf(0) >= 0 || sqliteNames.containsKey(lowerCase)) {
                        throw cellError(JSON_TABLE, row, name, "列名为空、重复或无效");
                    }
                    if (columns.size() == MAX_COLUMNS) throw new IOException("JSON 最多支持 128 列");
                    sqliteNames.put(lowerCase, name);
                    column = new Column(name, null);
                    columns.put(name, column);
                }
                column.observe(field.getValue());
            }
        });
        if (columns.isEmpty()) throw new IOException("JSON 至少需要一列");
        return new Table(JSON_TABLE, new ArrayList<>(columns.values()));
    }

    private interface JsonRow {
        void visit(long row, Map<String, Object> fields) throws IOException;
    }

    private static void scanJson(File file, JsonRow visitor) throws IOException {
        try (JsonReader reader = new JsonReader(new InputStreamReader(
                new FileInputStream(file), StandardCharsets.UTF_8.newDecoder()))) {
            reader.setLenient(false);
            JsonToken token = reader.peek();
            if (token == JsonToken.BEGIN_OBJECT) {
                visitor.visit(1, readJsonRow(reader, 1));
            } else if (token == JsonToken.BEGIN_ARRAY) {
                reader.beginArray();
                long row = 0;
                while (reader.hasNext()) visitor.visit(++row, readJsonRow(reader, row));
                reader.endArray();
            } else {
                throw new IOException("需要 JSON 对象、对象数组或 SQLite 数据库文件");
            }
            if (reader.peek() != JsonToken.END_DOCUMENT) throw new IOException("JSON 文件包含多余内容");
        } catch (IllegalStateException error) {
            throw new IOException("JSON 格式无效", error);
        }
    }

    private static Map<String, Object> readJsonRow(JsonReader reader, long row) throws IOException {
        if (reader.peek() != JsonToken.BEGIN_OBJECT) throw new IOException("第 " + row + " 行必须是对象");
        Map<String, Object> fields = new LinkedHashMap<>();
        reader.beginObject();
        while (reader.hasNext()) {
            String name = reader.nextName();
            if (fields.containsKey(name)) throw cellError(JSON_TABLE, row, name, "列名重复");
            Object value;
            try {
                switch (reader.peek()) {
                    case NULL: reader.nextNull(); value = null; break;
                    case STRING: value = reader.nextString(); break;
                    case BOOLEAN: value = reader.nextBoolean(); break;
                    case NUMBER: value = ColumnType.number(reader.nextString()); break;
                    default: throw new IllegalArgumentException("只支持字符串、数字、布尔值或 null");
                }
            } catch (IOException | IllegalArgumentException error) {
                throw cellError(JSON_TABLE, row, name, error.getMessage());
            }
            fields.put(name, value);
        }
        reader.endObject();
        return fields;
    }

    private static SQLiteDatabase open(File file) {
        return SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY);
    }

    private static List<Table> inspectSqlite(File file) throws IOException, JSONException {
        List<Table> result = new ArrayList<>();
        try (SQLiteDatabase db = open(file)) {
            List<String> names = DataSources.tables(db);
            if (names.isEmpty()) throw new IOException("SQLite 文件没有可用的数据表");
            for (String name : names) {
                Map<String, ColumnType> declared = DataSources.declaredTypes(db, name);
                String tableName = DataSources.identifier(name);
                try (Cursor rows = db.rawQuery("SELECT * FROM " + tableName, null)) {
                    List<Column> columns = new ArrayList<>();
                    for (String field : rows.getColumnNames()) columns.add(new Column(field, declared.get(field)));
                    long row = 0;
                    while (rows.moveToNext()) {
                        row++;
                        for (int i = 0; i < columns.size(); i++) {
                            Column column = columns.get(i);
                            try {
                                if (rows.getType(i) == Cursor.FIELD_TYPE_BLOB) {
                                    throw new IllegalArgumentException("不支持二进制值");
                                }
                                column.observe(DataSources.readValue(rows, i, false));
                            } catch (IllegalArgumentException error) {
                                throw cellError(name, row, column.name, error.getMessage());
                            }
                        }
                    }
                    result.add(new Table(name, columns));
                }
            }
        }
        return result;
    }

    void save(Context context, String name, Map<String, ColumnType[]> selections, DataSources.Source replacing) throws IOException, JSONException {
        JSONObject schema = new JSONObject();
        for (Table table : tables) {
            ColumnType[] types = selections.get(table.name);
            JSONObject columns = new JSONObject();
            for (int i = 0; i < table.columns.size(); i++) {
                Column column = table.columns.get(i);
                if (types == null || types[i] == null) throw new IOException("请选择「" + column.name + "」的类型");
                columns.put(column.name, types[i].name());
            }
            schema.put(table.name, columns);
        }
        if (sqlite) {
            validateSqlite(selections);
            DataSources.saveImport(context, name, file, schema, replacing);
        } else {
            File converted = File.createTempFile("data-converted-", ".db", context.getCacheDir());
            try {
                writeJsonDatabase(converted, tables.get(0), selections.get(JSON_TABLE));
                DataSources.saveImport(context, name, converted, schema, replacing);
            } finally {
                SQLiteDatabase.deleteDatabase(converted);
            }
        }
    }

    private void validateSqlite(Map<String, ColumnType[]> selections) throws IOException, JSONException {
        try (SQLiteDatabase db = open(file)) {
            for (Table table : tables) {
                ColumnType[] types = selections.get(table.name);
                try (Cursor rows = db.rawQuery("SELECT * FROM " + DataSources.identifier(table.name), null)) {
                    long row = 0;
                    while (rows.moveToNext()) {
                        row++;
                        for (int i = 0; i < types.length; i++) {
                            convert(table, row, i, types[i], DataSources.readValue(rows, i, false));
                        }
                    }
                }
            }
        }
    }

    private void writeJsonDatabase(File target, Table table, ColumnType[] types) throws IOException {
        List<String> definitions = new ArrayList<>();
        for (int i = 0; i < types.length; i++) {
            definitions.add(DataSources.identifier(table.columns.get(i).name) + " " + types[i].sqliteType);
        }
        String placeholders = android.text.TextUtils.join(", ", Collections.nCopies(types.length, "?"));
        try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(target, null)) {
            db.beginTransaction();
            try {
                db.execSQL("CREATE TABLE main (" + android.text.TextUtils.join(", ", definitions) + ")");
                try (SQLiteStatement insert = db.compileStatement("INSERT INTO main VALUES (" + placeholders + ")")) {
                    scanJson(file, (row, fields) -> {
                        for (int i = 0; i < types.length; i++) {
                            Object cell = convert(table, row, i, types[i], fields.get(table.columns.get(i).name));
                            Object stored = cell instanceof Boolean ? ((Boolean) cell ? 1L : 0L) : cell;
                            DatabaseUtils.bindObjectToProgram(insert, i + 1, stored);
                        }
                        insert.executeInsert();
                    });
                }
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
        }
    }

    private static Object convert(Table table, long row, int index, ColumnType type, Object value) throws IOException {
        try {
            return type.convert(value);
        } catch (IllegalArgumentException error) {
            throw cellError(table.name, row, table.columns.get(index).name, error.getMessage());
        }
    }

    private static IOException cellError(String table, long row, String column, String message) {
        return new IOException("「" + table + "」第 " + row + " 行「" + column + "」：" + message);
    }

    @Override
    public void close() {
        file.delete();
    }
}
