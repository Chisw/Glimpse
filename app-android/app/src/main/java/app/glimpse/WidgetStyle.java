package app.glimpse;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class WidgetStyle {
    private WidgetStyle() {}

    static JSONObject preferences(String font, String background) throws JSONException {
        if (!background.isEmpty() && !background.matches("#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})")) {
            throw new IllegalArgumentException("背景色需为 #RRGGBB 或 #RRGGBBAA");
        }
        JSONObject options = new JSONObject();
        if (!font.isEmpty()) options.put("font", font);
        if (!background.isEmpty()) options.put("background", background);
        return options;
    }

    static String template(String original, JSONObject options) throws JSONException {
        if (options.length() == 0) return original;
        JSONObject json = new JSONObject(original);
        JSONObject root = json.getJSONObject("root");
        String background = options.optString("background");
        if (!background.isEmpty()) root.put("backgroundColor", background);
        String font = options.optString("font");
        if (!font.isEmpty()) applyFont(root, font);
        return json.toString();
    }

    private static void applyFont(JSONObject node, String font) throws JSONException {
        String kind = node.optString("kind");
        if ("Text".equals(kind) || "Control".equals(kind) && !"progress".equals(node.optString("type"))) {
            JSONArray stack = new JSONArray().put(font);
            Object original = node.opt("fontFamily");
            if (original instanceof JSONArray) {
                JSONArray existing = (JSONArray) original;
                for (int i = 0; i < existing.length(); i++) {
                    String family = existing.getString(i);
                    if (!font.equalsIgnoreCase(family)) stack.put(family);
                }
            } else if (original instanceof String && !font.equalsIgnoreCase((String) original)) {
                stack.put(original);
            }
            node.put("fontFamily", stack);
        }
        JSONArray children = node.optJSONArray("children");
        for (int i = 0; children != null && i < children.length(); i++) applyFont(children.getJSONObject(i), font);
    }
}
