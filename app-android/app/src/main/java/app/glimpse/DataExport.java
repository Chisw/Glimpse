package app.glimpse;

import android.content.Context;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import android.net.Uri;
import android.text.TextUtils;

import org.json.JSONException;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

final class DataExport {
    private DataExport() {}

    static void write(Context context, DataSources.Source source, List<String> tables, Uri destination)
            throws IOException, JSONException {
        if (tables.isEmpty()) throw new IOException("至少选择一张数据表");
        File staged = File.createTempFile("data-export-", ".db", context.getCacheDir());
        try {
            int flags = SQLiteDatabase.CREATE_IF_NECESSARY | SQLiteDatabase.NO_LOCALIZED_COLLATORS;
            try (SQLiteDatabase db = SQLiteDatabase.openDatabase(staged.getPath(), null, flags)) {
                db.beginTransaction();
                try {
                    for (String table : tables) copyTable(context, source, table, db);
                    db.setTransactionSuccessful();
                } finally {
                    db.endTransaction();
                }
            }

            // Complete the database before opening the user's destination for writing.
            try (FileInputStream input = new FileInputStream(staged);
                 OutputStream output = context.getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new IOException("无法写入所选位置");
                byte[] buffer = new byte[8192];
                int size;
                while ((size = input.read(buffer)) != -1) output.write(buffer, 0, size);
            }
        } finally {
            SQLiteDatabase.deleteDatabase(staged);
        }
    }

    private static void copyTable(Context context, DataSources.Source source, String table, SQLiteDatabase destination)
            throws JSONException {
        String quotedTable = DataSources.identifier(table);
        try (DataSources.TableRows input = DataSources.openTable(context, source, table, -1, 0)) {
            Cursor rows = input.cursor;
            String[] columns = rows.getColumnNames();
            List<String> definitions = new ArrayList<>();
            for (int i = 0; i < columns.length; i++) {
                String name = DataSources.identifier(columns[i]);
                ColumnType type = input.type(i);
                definitions.add(type == null ? name : name + " " + type.sqliteType);
            }
            destination.execSQL("CREATE TABLE " + quotedTable + " (" + TextUtils.join(", ", definitions) + ")");
            String parameters = TextUtils.join(", ", Collections.nCopies(columns.length, "?"));
            try (SQLiteStatement insert = destination.compileStatement(
                    "INSERT INTO " + quotedTable + " VALUES (" + parameters + ")")) {
                while (rows.moveToNext()) {
                    for (int i = 0; i < columns.length; i++) {
                        DatabaseUtils.bindObjectToProgram(insert, i + 1, input.exportValue(i));
                    }
                    insert.executeInsert();
                }
            }
        }
    }
}
