package app.glimpse;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class WidgetCredentials {
    private static final String KEY = "glimpse-widget-credentials";
    private static final Pattern REFERENCE = Pattern.compile("\\{\\{secrets\\.([\\w-]+)\\}\\}");

    private WidgetCredentials() {}

    static List<String> names(Context context) {
        List<String> names = new ArrayList<>(values(context).getAll().keySet());
        Collections.sort(names);
        return names;
    }

    static void save(Context context, String name, String value) throws Exception {
        if (!name.matches("[\\w-]+") || value.isEmpty()) throw new IllegalArgumentException("凭据名称或值无效");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
        String encrypted = Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        if (!values(context).edit().putString(name, iv + ":" + encrypted).commit()) {
            throw new java.io.IOException("无法保存凭据");
        }
    }

    static void remove(Context context, String name) {
        values(context).edit().remove(name).apply();
    }

    static String resolve(Context context, String header, boolean https) throws Exception {
        Matcher references = REFERENCE.matcher(header);
        StringBuffer result = new StringBuffer();
        while (references.find()) {
            if (!https) throw new IllegalArgumentException("凭据引用需要 HTTPS");
            String name = references.group(1);
            String stored = values(context).getString(name, null);
            if (stored == null) throw new IllegalArgumentException("缺少凭据「" + name + "」");
            String[] parts = stored.split(":", 2);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            String plain = new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
            references.appendReplacement(result, Matcher.quoteReplacement(plain));
        }
        references.appendTail(result);
        return result.toString();
    }

    private static SharedPreferences values(Context context) {
        return context.getSharedPreferences("widget-credentials", Context.MODE_PRIVATE);
    }

    private static synchronized SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey current = (SecretKey) store.getKey(KEY, null);
        if (current != null) return current;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
}
