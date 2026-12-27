package app.glimpse;

import android.content.Context;
import android.util.AtomicFile;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.UUID;

final class TemplateLibrary {
    static final String EXTRA_ID = "app.glimpse.templateId";

    private TemplateLibrary() {}

    static String newId() {
        return UUID.randomUUID().toString();
    }

    private static File directory(Context context) {
        return new File(context.getFilesDir(), "templates");
    }

    static String[] ids(Context context) {
        File[] files = directory(context).listFiles((dir, name) -> name.endsWith(".json"));
        if (files == null) return new String[0];
        Arrays.sort(files, (first, second) -> Long.compare(second.lastModified(), first.lastModified()));
        String[] ids = new String[files.length];
        for (int i = 0; i < files.length; i++) ids[i] = files[i].getName().replaceFirst("\\.json$", "");
        return ids;
    }

    private static AtomicFile file(Context context, String id) {
        if (id == null || !id.matches("[a-f0-9-]{36}")) throw new IllegalArgumentException("模板 ID 无效");
        return new AtomicFile(new File(directory(context), id + ".json"));
    }

    static JSONObject read(Context context, String id) {
        try {
            return new JSONObject(new String(file(context, id).readFully(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException | IllegalArgumentException error) {
            return new JSONObject();
        }
    }

    static void save(Context context, String id, JSONObject snapshot) throws IOException {
        File directory = directory(context);
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("无法创建模板库");
        AtomicFile file = file(context, id);
        FileOutputStream out = file.startWrite();
        try {
            out.write(snapshot.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException | RuntimeException error) {
            file.failWrite(out);
            throw error;
        }
    }

    static void delete(Context context, String id) throws IOException {
        AtomicFile file = file(context, id);
        file.delete();
        if (file.getBaseFile().exists()) throw new IOException("无法删除模板");
    }
}
