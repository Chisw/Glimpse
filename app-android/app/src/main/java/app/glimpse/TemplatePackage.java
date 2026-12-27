package app.glimpse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipInputStream;

final class TemplatePackage {
    private static final int MAX_TEMPLATE_BYTES = 6 * 1024 * 1024;
    private static final int MAX_PACKAGE_BYTES = 7 * 1024 * 1024;
    private static final String ENTRY_NAME = "template.json";

    private TemplatePackage() {}

    static String read(InputStream input) throws IOException {
        byte[] bytes = readLimited(input, MAX_PACKAGE_BYTES, "模板文件不得超过 7 MiB");
        if (bytes.length >= 4 && bytes[0] == 'P' && bytes[1] == 'K'
                && bytes[2] == 3 && bytes[3] == 4) {
            return unpack(bytes);
        }
        if (bytes.length > MAX_TEMPLATE_BYTES) throw new IOException("模板 JSON 不得超过 6 MiB");
        return decode(bytes);
    }

    private static String unpack(byte[] bytes) throws IOException {
        String entriesError = "模板包必须只包含一个 template.json";
        try (ZipInputStream archive = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry = archive.getNextEntry();
            if (entry == null || entry.isDirectory() || !ENTRY_NAME.equals(entry.getName())) {
                throw new IOException(entriesError);
            }
            String sizeError = "解压后的模板不得超过 6 MiB";
            if (entry.getSize() > MAX_TEMPLATE_BYTES) throw new IOException(sizeError);
            // Read into memory with a size limit, without extracting any files to disk.
            byte[] contents = readLimited(archive, MAX_TEMPLATE_BYTES, sizeError);
            if (archive.getNextEntry() != null) throw new IOException(entriesError);
            return decode(contents);
        } catch (ZipException invalid) {
            throw new IOException("模板包损坏或使用了不支持的 ZIP 格式", invalid);
        }
    }

    private static String decode(byte[] bytes) throws IOException {
        String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        return text.startsWith("\uFEFF") ? text.substring(1) : text;
    }

    private static byte[] readLimited(InputStream input, int limit, String sizeError) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int length;
        while ((length = input.read(buffer)) != -1) {
            if (output.size() + length > limit) throw new IOException(sizeError);
            output.write(buffer, 0, length);
        }
        return output.toByteArray();
    }
}
