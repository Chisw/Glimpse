package app.glimpse;

import org.json.JSONObject;

import java.util.Locale;
import java.util.regex.Pattern;

enum ColumnType {
    STRING("字符串", "TEXT"),
    NUMBER("数字", "NUMERIC"),
    BOOLEAN("布尔值", "BOOLEAN");

    private static final Pattern DECIMAL = Pattern.compile(
            "[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?");
    private static final Pattern INTEGER = Pattern.compile("[+-]?[0-9]+");

    final String label;
    final String sqliteType;

    ColumnType(String label, String sqliteType) {
        this.label = label;
        this.sqliteType = sqliteType;
    }

    Object convert(Object value) {
        if (value == null || value == JSONObject.NULL) return null;
        if (this == STRING && (value instanceof String || value instanceof Number || value instanceof Boolean)) {
            return value.toString();
        }
        if (this == NUMBER) {
            if (value instanceof Number && finite((Number) value)) return value;
            if (value instanceof String) {
                try {
                    return number(((String) value).trim());
                } catch (IllegalArgumentException ignored) {
                    // Report the selected column type below.
                }
            }
        }
        if (this == BOOLEAN) {
            if (value instanceof Boolean) return value;
            if (value instanceof Number) {
                double numeric = ((Number) value).doubleValue();
                if (numeric == 0 || numeric == 1) return numeric == 1;
            }
            if (value instanceof String) {
                String text = ((String) value).trim();
                if ("1".equals(text) || "true".equalsIgnoreCase(text)) return true;
                if ("0".equals(text) || "false".equalsIgnoreCase(text)) return false;
            }
        }
        throw new IllegalArgumentException("无法转换为" + label);
    }

    static ColumnType detect(Object value) {
        if (value instanceof String) return STRING;
        if (value instanceof Boolean) return BOOLEAN;
        if (value instanceof Number && finite((Number) value)) return NUMBER;
        throw new IllegalArgumentException("只支持字符串、有限数字、布尔值和 null");
    }

    static ColumnType declared(String value) {
        if (value == null) return null;
        String type = value.trim().toUpperCase(Locale.ROOT);
        if ("BOOL".equals(type) || "BOOLEAN".equals(type)) return BOOLEAN;
        if (type.contains("CHAR") || type.contains("CLOB") || type.contains("TEXT")) return STRING;
        if (type.contains("INT") || type.contains("REAL") || type.contains("FLOA")
                || type.contains("DOUB") || type.contains("NUMERIC") || type.contains("DECIMAL")) return NUMBER;
        return null;
    }

    static Number number(String text) {
        if (!DECIMAL.matcher(text).matches()) throw new IllegalArgumentException("数字格式无效");
        if (INTEGER.matcher(text).matches()) {
            try {
                return Long.parseLong(text);
            } catch (NumberFormatException ignored) {
                // Larger numbers use SQLite REAL and must still be finite.
            }
        }
        double value = Double.parseDouble(text);
        if (!finite(value)) throw new IllegalArgumentException("数字超出范围");
        return value;
    }

    private static boolean finite(Number value) {
        double numeric = value.doubleValue();
        return !Double.isNaN(numeric) && !Double.isInfinite(numeric);
    }
}
