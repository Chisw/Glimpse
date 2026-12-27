package app.glimpse;

import android.database.sqlite.SQLiteDatabase;

import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PushbackReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.List;

final class SqliteDump {
    private SqliteDump() {}

    static void convert(File input, File output) throws IOException {
        try (PushbackReader reader = new PushbackReader(new InputStreamReader(
                new java.io.FileInputStream(input), StandardCharsets.UTF_8.newDecoder()), 2);
             SQLiteDatabase database = SQLiteDatabase.openOrCreateDatabase(output, null)) {
            database.setMaximumSize(64L * 1024 * 1024);
            database.beginTransaction();
            try {
                StringBuilder statement = new StringBuilder();
                List<String> words = new ArrayList<>();
                int value;
                int number = 0;
                while ((value = reader.read()) != -1) {
                    char first = (char) value;
                    if (first == '\uFEFF' && statement.length() == 0) continue;
                    if (first == ';') {
                        if (!words.isEmpty()) execute(database, statement.toString(), words, ++number);
                        statement.setLength(0);
                        words.clear();
                    } else if (first == '\'' || first == '"' || first == '`' || first == '[') {
                        String quoted = quoted(reader, first);
                        statement.append(quoted);
                        words.add(first == '\'' ? "<literal>" : "<identifier>");
                    } else if (first == '-' || first == '/') {
                        int second = reader.read();
                        if (first == '-' && second == '-') {
                            while ((second = reader.read()) != -1 && second != '\n') {}
                            statement.append(' ');
                        } else if (first == '/' && second == '*') {
                            boolean end = false;
                            int previous = 0;
                            while ((second = reader.read()) != -1) {
                                if (previous == '*' && second == '/') { end = true; break; }
                                previous = second;
                            }
                            if (!end) throw new IOException("SQL 注释未闭合");
                            statement.append(' ');
                        } else {
                            if (second != -1) reader.unread(second);
                            statement.append(first);
                            words.add(String.valueOf(first));
                        }
                    } else if (Character.isLetterOrDigit(first) || first == '_') {
                        StringBuilder token = new StringBuilder();
                        token.append(first);
                        int next;
                        while ((next = reader.read()) != -1
                                && (Character.isLetterOrDigit((char) next) || next == '_')) token.append((char) next);
                        if (next != -1) reader.unread(next);
                        statement.append(token);
                        words.add(token.toString().toUpperCase(Locale.ROOT));
                    } else {
                        statement.append(first);
                        if (!Character.isWhitespace(first)) words.add(String.valueOf(first));
                    }
                }
                if (!words.isEmpty()) execute(database, statement.toString(), words, ++number);
                if (number == 0) throw new IOException("SQL 文件没有数据语句");
                database.setTransactionSuccessful();
            } finally {
                database.endTransaction();
            }
        }
    }

    private static String quoted(PushbackReader reader, char opening) throws IOException {
        char closing = opening == '[' ? ']' : opening;
        StringBuilder content = new StringBuilder().append(opening);
        int value;
        while ((value = reader.read()) != -1) {
            content.append((char) value);
            if (value != closing) continue;
            int next = reader.read();
            if (next == closing && opening != '[') {
                content.append((char) next);
                continue;
            }
            if (next != -1) reader.unread(next);
            return content.toString();
        }
        throw new IOException("SQL 引号未闭合");
    }

    private static void execute(SQLiteDatabase db, String statement, List<String> words, int number) throws IOException {
        String normalized = statement.trim().replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
        if (normalized.matches("(?:BEGIN(?: (?:DEFERRED|IMMEDIATE|EXCLUSIVE))?(?: TRANSACTION)?|COMMIT(?: TRANSACTION)?|END(?: TRANSACTION)?|PRAGMA FOREIGN_KEYS\\s*=\\s*(?:OFF|ON|0|1))")) return;
        boolean create = prefix(words, "CREATE", "TABLE") && words.contains("(") && !words.contains("AS");
        // A SQLite dump is data, not a migration script or an entry point for arbitrary commands.
        boolean insert = prefix(words, "INSERT", "INTO") && literalValues(words);
        if ((!create && !insert) || words.contains("SELECT") || words.contains("WITH")
                || words.contains("LOAD_EXTENSION") || words.contains("ATTACH") || words.contains("DETACH")) {
            throw new IOException("第 " + number + " 条 SQL 不受支持，仅接受 SQLite 建表与 VALUES 插入");
        }
        try {
            db.execSQL(statement);
        } catch (RuntimeException error) {
            throw new IOException("第 " + number + " 条 SQL 无法导入：" + error.getMessage(), error);
        }
    }

    private static boolean literalValues(List<String> words) {
        int start = words.indexOf("VALUES");
        if (start < 3 || start + 1 >= words.size() || !"(".equals(words.get(start + 1))) return false;
        for (String token : words.subList(start + 1, words.size())) {
            if (token.matches("[0-9]+(?:E[0-9]*)?") || token.matches("E[0-9]+")) continue;
            switch (token) {
                case "(":
                case ")":
                case ",":
                case ".":
                case "+":
                case "-":
                case "NULL":
                case "TRUE":
                case "FALSE":
                case "<literal>":
                    break;
                default:
                    return false;
            }
        }
        return true;
    }

    private static boolean prefix(List<String> words, String one, String two) {
        return words.size() >= 2 && one.equals(words.get(0)) && two.equals(words.get(1));
    }
}
