package app.glimpse;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.AtomicFile;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

final class FontLibrary {
    private static final String DIRECTORY = DocumentsContract.Document.MIME_TYPE_DIR;
    private static final int MAX_FONT_BYTES = 64 * 1024 * 1024;
    private static final String[] PROJECTION = {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
    };

    private FontLibrary() {}

    private static AtomicFile index(Context context) {
        return new AtomicFile(new File(context.getFilesDir(), "font-directory.json"));
    }

    static JSONObject read(Context context) {
        try {
            return new JSONObject(new String(index(context).readFully(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException ignored) {
            return new JSONObject();
        }
    }

    private static File folder(Context context, String revision) {
        return new File(new File(context.getFilesDir(), "fonts"), revision);
    }

    static InputStream openFace(Context context, JSONObject configuration, String path) throws IOException {
        String revision = configuration.optString("revision");
        String prefix = "/fonts/" + revision + "/";
        if (revision.isEmpty() || !path.startsWith(prefix)) throw new IOException("字体不可用");
        String name = path.substring(prefix.length());
        if (!name.matches("[0-9]+\\.font")) throw new IOException("字体不可用");
        return new java.io.FileInputStream(new File(folder(context, revision), name));
    }

    static synchronized JSONObject importDirectory(Context context, Uri uri) throws IOException, JSONException {
        JSONObject previous = read(context);
        String revision = UUID.randomUUID().toString();
        File staged = folder(context, revision);
        if (!staged.mkdirs()) throw new IOException("无法创建字体目录");
        boolean saved = false;
        try {
            String root = DocumentsContract.getTreeDocumentId(uri);
            String name = root;
            Uri document = DocumentsContract.buildDocumentUriUsingTree(uri, root);
            try (Cursor details = context.getContentResolver().query(document, PROJECTION, null, null, null)) {
                if (details != null && details.moveToFirst() && !details.isNull(1)) name = details.getString(1);
            }
            Deque<String> parents = new ArrayDeque<>();
            Set<String> visited = new HashSet<>();
            List<JSONObject> faces = new ArrayList<>();
            parents.add(root);
            int skipped = 0;
            while (!parents.isEmpty()) {
                String parent = parents.removeFirst();
                if (!visited.add(parent)) continue;
                Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(uri, parent);
                try (Cursor rows = context.getContentResolver().query(children, PROJECTION, null, null, null)) {
                    if (rows == null) throw new IOException("无法读取字体目录");
                    while (rows.moveToNext()) {
                        String id = rows.getString(0);
                        String filename = rows.getString(1);
                        if (DIRECTORY.equals(rows.getString(2))) {
                            parents.add(id);
                        } else if (filename != null && filename.toLowerCase(Locale.ROOT).matches(".*\\.(ttf|otf|ttc|otc)$")) {
                            Uri font = DocumentsContract.buildDocumentUriUsingTree(uri, id);
                            try {
                                importFile(context, font, staged, revision, faces);
                            } catch (IOException | SecurityException unreadable) {
                                skipped++;
                            }
                        }
                    }
                }
            }
            // Sort duplicate aliases predictably; the renderer uses the first matching face for a style.
            java.util.Collections.sort(faces, (first, second) -> first.optString("name").compareToIgnoreCase(second.optString("name")));
            JSONObject current = new JSONObject().put("uri", uri.toString()).put("name", name)
                    .put("revision", revision).put("faces", new JSONArray(faces)).put("skipped", skipped);
            write(context, current);
            saved = true;
            String oldRevision = previous.optString("revision");
            if (!oldRevision.isEmpty()) delete(folder(context, oldRevision));
            return current;
        } finally {
            if (!saved) delete(staged);
        }
    }

    private static void importFile(Context context, Uri uri, File folder, String revision, List<JSONObject> faces)
            throws IOException, JSONException {
        File input = File.createTempFile("font-", ".tmp", folder);
        List<JSONObject> imported = new ArrayList<>();
        List<File> files = new ArrayList<>();
        try {
            try (InputStream stream = context.getContentResolver().openInputStream(uri);
                 FileOutputStream out = new FileOutputStream(input)) {
                if (stream == null) throw new IOException("无法读取字体");
                byte[] buffer = new byte[8192];
                int length;
                int total = 0;
                while ((length = stream.read(buffer)) != -1) {
                    total += length;
                    if (total > MAX_FONT_BYTES) throw new IOException("字体文件超过 64 MiB");
                    out.write(buffer, 0, length);
                }
            }
            for (OpenTypeFont face : OpenTypeFont.read(input)) {
                String id = (faces.size() + files.size()) + ".font";
                File target = new File(folder, id);
                files.add(target);
                if (face.collection) face.extract(input, target);
                else if (!input.renameTo(target)) throw new IOException("无法保存字体");
                imported.add(new JSONObject().put("name", face.name).put("aliases", new JSONArray(face.aliases))
                        .put("weight", face.weight).put("style", face.style)
                        .put("url", "/fonts/" + revision + "/" + id));
            }
            faces.addAll(imported);
        } catch (IOException | JSONException | RuntimeException error) {
            for (File file : files) file.delete();
            throw error;
        } finally {
            input.delete();
        }
    }

    private static void write(Context context, JSONObject config) throws IOException {
        AtomicFile file = index(context);
        FileOutputStream out = file.startWrite();
        try {
            out.write(config.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException | RuntimeException failure) {
            file.failWrite(out);
            throw failure;
        }
    }

    private static void delete(File folder) {
        File[] files = folder.listFiles();
        if (files != null) for (File file : files) file.delete();
        folder.delete();
    }
}
