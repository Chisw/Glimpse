package app.glimpse;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

abstract class GlimpseActivity extends Activity {
    static final int ACCENT = 0xff29263d;
    static final int INK = 0xff29263d;
    static final int MUTED = 0xff625d73;
    static final int SURFACE = 0xfff7f6fb;
    static final int BORDER = 0xffe8e4f1;
    static final int TINT = 0xffebe8f2;

    final LinearLayout detailPage(String title) {
        return detailPage(title, true);
    }

    final LinearLayout detailPage(String title, boolean scrollBody) {
        return detailPage(title, scrollBody, this::finish);
    }

    final LinearLayout detailPage(String title, boolean scrollBody, Runnable goBack) {
        LinearLayout screen = new LinearLayout(this);
        screen.setOrientation(LinearLayout.VERTICAL);
        screen.setBackgroundColor(SURFACE);

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setPadding(dp(12), 0, dp(22), 0);
        screen.addView(toolbar, new LinearLayout.LayoutParams(-1, dp(58)));
        ImageButton back = new ImageButton(this);
        back.setImageResource(R.drawable.ui_back);
        back.setImageTintList(ColorStateList.valueOf(INK));
        back.setScaleType(ImageView.ScaleType.CENTER);
        back.setContentDescription("返回");
        back.setFocusable(true);
        back.setOnClickListener(view -> goBack.run());
        back.setBackground(ripple(Color.TRANSPARENT, 24, 0));
        toolbar.addView(back, new LinearLayout.LayoutParams(dp(48), dp(48)));
        TextView heading = text(title, 19, INK);
        heading.setSingleLine();
        heading.setEllipsize(TextUtils.TruncateAt.END);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        toolbar.addView(heading, new LinearLayout.LayoutParams(0, -2, 1));

        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(22), dp(12), dp(22), dp(28));
        body.setFocusableInTouchMode(true);
        if (scrollBody) {
            ScrollView scroll = new ScrollView(this);
            scroll.setFillViewport(true);
            scroll.addView(body);
            screen.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        } else {
            screen.addView(body, new LinearLayout.LayoutParams(-1, 0, 1));
        }
        setContentView(screen);
        body.requestFocus();
        if (Build.VERSION.SDK_INT >= 35) {
            screen.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                int keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard));
                return insets;
            });
            screen.requestApplyInsets();
        } else if (Build.VERSION.SDK_INT < 26) {
            getWindow().setNavigationBarColor(INK);
        }
        return body;
    }

    final LinearLayout surface(LinearLayout parent, int fill, int radius, int stroke) {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackground(shape(fill, radius, stroke));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(12);
        parent.addView(panel, params);
        return panel;
    }

    final ImageView icon(int resource, int tint) {
        ImageView image = new ImageView(this);
        image.setImageResource(resource);
        image.setImageTintList(ColorStateList.valueOf(tint));
        return image;
    }

    final ImageView badge(int resource) {
        ImageView image = icon(resource, ACCENT);
        image.setBackground(shape(TINT, 12, 0));
        image.setPadding(dp(12), dp(12), dp(12), dp(12));
        return image;
    }

    final TextView text(String value, int size, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }

    final TextView label(LinearLayout parent, String value, int size, int color, int top) {
        TextView view = text(value, size, color);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(top);
        parent.addView(view, params);
        return view;
    }

    final Button action(LinearLayout parent, String text, boolean primary, Runnable run) {
        Button button = new Button(this);
        int foreground = primary ? Color.WHITE : ACCENT;
        button.setAllCaps(false);
        button.setText(text);
        int[][] states = {{-android.R.attr.state_enabled}, {}};
        ColorStateList textColors = new ColorStateList(states, new int[]{MUTED, foreground});
        button.setTextColor(textColors);
        button.setTextSize(14);
        button.setLetterSpacing(0);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(15), dp(8), dp(15), dp(8));
        GradientDrawable fill = shape(primary ? ACCENT : Color.WHITE, 14, primary ? 0 : BORDER);
        fill.setColor(new ColorStateList(states, new int[]{BORDER, primary ? ACCENT : Color.WHITE}));
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x2329263d),
                fill, shape(Color.WHITE, 14, 0)));
        button.setStateListAnimator(null);
        button.setMinHeight(dp(48));
        button.setOnClickListener(view -> run.run());
        parent.addView(button, actionParams(-1, 14));
        return button;
    }

    final LinearLayout.LayoutParams actionParams(int width, int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(width, -2);
        params.topMargin = dp(top);
        return params;
    }

    final GradientDrawable shape(int fill, int radius, int stroke) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(dp(radius));
        if (stroke != 0) drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    final RippleDrawable ripple(int fill, int radius, int stroke) {
        return new RippleDrawable(ColorStateList.valueOf(0x2329263d),
                shape(fill, radius, stroke), shape(Color.WHITE, radius, 0));
    }

    final int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
    final void navigationRow(LinearLayout body, String title, int iconId, Runnable open) {
        LinearLayout row = surface(body, Color.WHITE, 18, BORDER);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setMinimumHeight(dp(64));
        row.setPadding(dp(12), dp(8), dp(12), dp(8));
        row.setBackground(ripple(Color.WHITE, 18, BORDER));
        row.setFocusable(true);
        row.setOnClickListener(view -> open.run());
        row.addView(badge(iconId), new LinearLayout.LayoutParams(dp(42), dp(42)));
        TextView label = text(title, 16, INK);
        label.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, -2, 1);
        params.leftMargin = dp(12);
        row.addView(label, params);
        ImageView chevron = icon(R.drawable.ui_chevron, MUTED);
        row.addView(chevron, new LinearLayout.LayoutParams(dp(22), dp(22)));
    }

}
