package app.glimpse;

import android.app.AlertDialog;
import android.os.Bundle;
import android.text.InputType;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class WidgetCredentialsActivity extends GlimpseActivity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        show();
    }

    private void show() {
        LinearLayout body = detailPage("接口凭据");
        label(body, "在 HTTPS 请求头中使用 {{secrets.名称}} 引用本机凭据", 14, MUTED, 4);
        action(body, "添加接口凭据", true, () -> edit(null));
        for (String name : WidgetCredentials.names(this)) {
            navigationRow(body, name, R.drawable.nav_settings, () -> edit(name));
        }
    }

    private void edit(String existing) {
        LinearLayout body = detailPage(existing == null ? "添加接口凭据" : "修改接口凭据", true, this::show);
        EditText name = new EditText(this);
        name.setSingleLine(true);
        name.setHint("凭据名称（字母、数字、下划线或连字符）");
        if (existing != null) {
            name.setText(existing);
            name.setEnabled(false);
        }
        body.addView(name, new LinearLayout.LayoutParams(-1, -2));
        EditText value = new EditText(this);
        value.setSingleLine(true);
        value.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        value.setHint("凭据值");
        value.setSaveEnabled(false);
        body.addView(value, new LinearLayout.LayoutParams(-1, -2));
        TextView status = label(body, "", 14, MUTED, 8);
        action(body, "保存凭据", true, () -> {
            try {
                String key = name.getText().toString().trim();
                if (existing == null && WidgetCredentials.names(this).contains(key)) {
                    status.setText("凭据名称已存在");
                    return;
                }
                WidgetCredentials.save(this, key, value.getText().toString());
                value.setText("");
                show();
            } catch (Exception error) {
                status.setText(error instanceof IllegalArgumentException
                        ? "请填写有效的凭据名称和值" : "无法保存本机凭据");
            }
        });
        if (existing != null) action(body, "删除凭据", false, () ->
                new AlertDialog.Builder(this).setTitle("删除凭据？").setMessage(existing)
                        .setNegativeButton("取消", null).setPositiveButton("删除", (dialog, which) -> {
                            WidgetCredentials.remove(this, existing);
                            show();
                        }).show());
    }
}
