package app.glimpse;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class OpenTypeFont {
    private static final int TTC = 0x74746366;
    private static final int OTF = 0x4f54544f;
    private static final int NAME = 0x6e616d65;
    private static final int HEAD = 0x68656164;
    private static final int OS_2 = 0x4f532f32;
    private static final int FVAR = 0x66766172;
    private static final int WGHT = 0x77676874;

    private static final class Table {
        final int tag;
        final int checksum;
        final long offset;
        final int length;

        Table(int tag, int checksum, long offset, int length) {
            this.tag = tag;
            this.checksum = checksum;
            this.offset = offset;
            this.length = length;
        }
    }

    final String name;
    final Set<String> aliases;
    final String weight;
    final String style;
    final boolean collection;
    private final int flavor;
    private final Map<Integer, Table> tables;

    private OpenTypeFont(String name, Set<String> aliases, String weight, String style,
                         boolean collection, int flavor, Map<Integer, Table> tables) {
        this.name = name;
        this.aliases = aliases;
        this.weight = weight;
        this.style = style;
        this.collection = collection;
        this.flavor = flavor;
        this.tables = tables;
    }

    static List<OpenTypeFont> read(File file) throws IOException {
        List<OpenTypeFont> result = new ArrayList<>();
        try (RandomAccessFile in = new RandomAccessFile(file, "r")) {
            if (in.readInt() != TTC) {
                result.add(readFace(in, 0, false));
                return result;
            }
            in.readInt();
            int count = in.readInt();
            if (count <= 0 || count > (in.length() - 12) / 4) throw new IOException("字体集合无效");
            for (int i = 0; i < count; i++) {
                in.seek(12L + i * 4L);
                result.add(readFace(in, unsigned(in.readInt()), true));
            }
        }
        return result;
    }

    private static OpenTypeFont readFace(RandomAccessFile in, long start, boolean collection) throws IOException {
        in.seek(start);
        int flavor = in.readInt();
        if (flavor != 0x00010000 && flavor != OTF && flavor != 0x74727565) {
            throw new IOException("字体格式无效");
        }
        int size = in.readUnsignedShort();
        if (size == 0 || start + 12L + size * 16L > in.length()) throw new IOException("字体目录无效");
        in.skipBytes(6);
        Map<Integer, Table> tables = new LinkedHashMap<>();
        for (int i = 0; i < size; i++) {
            int tag = in.readInt();
            int checksum = in.readInt();
            long offset = unsigned(in.readInt());
            int length = in.readInt();
            if (length < 0 || offset + length > in.length()) throw new IOException("字体表超出范围");
            tables.put(tag, new Table(tag, checksum, offset, length));
        }
        Table names = tables.get(NAME);
        if (names == null || names.length < 6) throw new IOException("字体没有名称表");
        in.seek(names.offset + 2);
        int count = in.readUnsignedShort();
        int strings = in.readUnsignedShort();
        if (6L + count * 12L > names.length || strings > names.length) throw new IOException("字体名称表无效");
        Set<String> aliases = new LinkedHashSet<>();
        String display = "";
        int rank = -1;
        for (int i = 0; i < count; i++) {
            in.seek(names.offset + 6L + i * 12L);
            int platform = in.readUnsignedShort();
            int encoding = in.readUnsignedShort();
            int language = in.readUnsignedShort();
            int id = in.readUnsignedShort();
            int length = in.readUnsignedShort();
            int offset = in.readUnsignedShort();
            if (id != 1 && id != 4 && id != 6 && id != 16 && id != 21) continue;
            if (strings + offset + length > names.length) continue;
            boolean unicode = platform == 0 || (platform == 3 && (encoding == 0 || encoding == 1 || encoding == 10));
            if (!unicode && !(platform == 1 && encoding == 0)) continue;
            byte[] value = new byte[length];
            in.seek(names.offset + strings + offset);
            in.readFully(value);
            String alias = new String(value, unicode ? StandardCharsets.UTF_16BE : StandardCharsets.ISO_8859_1).trim();
            if (alias.isEmpty() || alias.indexOf('\u0000') >= 0) continue;
            aliases.add(alias);
            int score = (id == 16 ? 30 : id == 1 ? 20 : id == 21 ? 15 : id == 4 ? 10 : 0)
                    + (language == 0x0409 || platform == 1 && language == 0 ? 2 : 0)
                    + (unicode ? 1 : 0);
            if (score > rank) {
                display = alias;
                rank = score;
            }
        }
        if (aliases.isEmpty()) throw new IOException("未找到字体名称");

        int weight = 400;
        boolean italic = false;
        Table head = tables.get(HEAD);
        if (head != null && head.length >= 46) {
            in.seek(head.offset + 44);
            int flags = in.readUnsignedShort();
            weight = (flags & 1) != 0 ? 700 : 400;
            italic = (flags & 2) != 0;
        }
        Table metrics = tables.get(OS_2);
        if (metrics != null && metrics.length >= 8) {
            in.seek(metrics.offset + 4);
            int found = in.readUnsignedShort();
            if (found >= 1 && found <= 1000) weight = found;
        }
        if (metrics != null && metrics.length >= 64) {
            in.seek(metrics.offset + 62);
            int selection = in.readUnsignedShort();
            italic |= (selection & 0x201) != 0;
        }
        String weightRange = Integer.toString(weight);
        Table variable = tables.get(FVAR);
        if (variable != null && variable.length >= 16) {
            in.seek(variable.offset + 4);
            int offset = in.readUnsignedShort();
            in.skipBytes(2);
            int axes = in.readUnsignedShort();
            int length = in.readUnsignedShort();
            if (length >= 20 && offset + (long) axes * length <= variable.length) {
                for (int i = 0; i < axes; i++) {
                    in.seek(variable.offset + offset + (long) i * length);
                    if (in.readInt() != WGHT) continue;
                    int min = (int) Math.ceil(in.readInt() / 65536.0);
                    in.readInt();
                    int max = (int) Math.floor(in.readInt() / 65536.0);
                    if (min >= 1 && max <= 1000 && min < max) weightRange = min + " " + max;
                }
            }
        }
        return new OpenTypeFont(display, aliases, weightRange, italic ? "italic" : "normal", collection, flavor, tables);
    }

    void extract(File source, File target) throws IOException {
        try (RandomAccessFile in = new RandomAccessFile(source, "r");
             RandomAccessFile out = new RandomAccessFile(target, "rw")) {
            int count = tables.size();
            int power = Integer.highestOneBit(count);
            out.writeInt(flavor);
            out.writeShort(count);
            out.writeShort(power * 16);
            out.writeShort(Integer.numberOfTrailingZeros(power));
            out.writeShort(count * 16 - power * 16);

            int offset = 12 + count * 16;
            int headOffset = -1;
            for (Table table : tables.values()) {
                out.writeInt(table.tag);
                out.writeInt(table.checksum);
                out.writeInt(offset);
                out.writeInt(table.length);
                if (table.tag == HEAD && table.length >= 12) headOffset = offset;
                offset += table.length + padding(table.length);
            }

            byte[] buffer = new byte[8192];
            for (Table table : tables.values()) {
                in.seek(table.offset);
                for (int remaining = table.length; remaining > 0;) {
                    int length = Math.min(remaining, buffer.length);
                    in.readFully(buffer, 0, length);
                    out.write(buffer, 0, length);
                    remaining -= length;
                }
                for (int i = 0; i < padding(table.length); i++) out.write(0);
            }
            if (headOffset >= 0) {
                out.seek(headOffset + 8L);
                out.writeInt(0);
                out.seek(0);
                int sum = 0;
                int n;
                while ((n = out.read(buffer)) != -1) {
                    for (int i = 0; i < n; i += 4) {
                        sum += (buffer[i] & 255) << 24 | (buffer[i + 1] & 255) << 16
                                | (buffer[i + 2] & 255) << 8 | (buffer[i + 3] & 255);
                    }
                }
                out.seek(headOffset + 8L);
                out.writeInt(0xb1b0afba - sum);
            }
        }
    }

    private static int padding(int size) {
        return (4 - size % 4) % 4;
    }

    private static long unsigned(int value) {
        return value & 0xffffffffL;
    }
}
