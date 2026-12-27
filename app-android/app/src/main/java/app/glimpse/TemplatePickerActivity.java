package app.glimpse;

import android.content.Intent;
import android.os.Bundle;
import android.widget.LinearLayout;

public final class TemplatePickerActivity extends GlimpseActivity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout body = detailPage("选择模板");
        String[] ids = TemplateLibrary.ids(this);
        if (ids.length == 0) label(body, "请先在模板 Tab 导入 Web 模板", 15, MUTED, 6);
        for (String id : ids) {
            String name = TemplateLibrary.read(this, id).optString("name", "未命名模板");
            navigationRow(body, name, R.drawable.nav_templates, () -> {
                setResult(RESULT_OK, new Intent().putExtra(TemplateLibrary.EXTRA_ID, id));
                finish();
            });
        }
    }
}
