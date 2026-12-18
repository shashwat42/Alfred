package com.alfred.assistant

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.os.Build
import android.provider.Settings
import android.view.View

/** Shown immediately, before the assistant WebView has booted its document. */
class AssistantLoadingView(context: Context) : View(context) {
    private val density = resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var progress = -1f
    private var shimmer: ValueAnimator? = null
    private fun dp(value: Float) = value * density

    init {
        contentDescription = "Getting Alfred ready"
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
        // Loading does not become a tappable control or consume outside taps.
        isClickable = false
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        val animate = if (Build.VERSION.SDK_INT >= 26) ValueAnimator.areAnimatorsEnabled()
            else Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f
        if (!animate) return
        shimmer = ValueAnimator.ofFloat(-1f, 1f).apply {
            duration = 1800
            repeatCount = ValueAnimator.INFINITE
            addUpdateListener { progress = it.animatedValue as Float; invalidate() }
            start()
        }
    }

    override fun onDetachedFromWindow() {
        shimmer?.cancel(); shimmer = null
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val dockWidth = (width - dp(24f)).coerceAtMost(dp(560f)).coerceAtLeast(0f)
        if (dockWidth <= dp(100f)) return
        val left = (width - dockWidth) / 2f
        val right = left + dockWidth
        val bottom = height - dp(12f)
        val top = bottom - dp(62f)
        val center = (top + bottom) / 2f
        paint.shader = null
        paint.color = Color.rgb(28, 24, 25)
        canvas.drawRoundRect(left, top, right, bottom, dp(31f), dp(31f), paint)
        paint.color = Color.rgb(44, 38, 40)
        canvas.drawCircle(left + dp(24f), center, dp(15f), paint)
        canvas.drawRoundRect(left + dp(46f), top + dp(9f), right - dp(108f), bottom - dp(9f), dp(22f), dp(22f), paint)
        canvas.drawCircle(right - dp(80f), center, dp(22f), paint)
        canvas.drawCircle(right - dp(30f), center, dp(22f), paint)
        if (shimmer != null) {
            val sweep = left + dockWidth * progress
            paint.shader = LinearGradient(sweep, 0f, sweep + dockWidth * .6f, 0f,
                intArrayOf(Color.TRANSPARENT, 0x24ffffff, Color.TRANSPARENT), null, Shader.TileMode.CLAMP)
            canvas.drawRoundRect(left, top, right, bottom, dp(31f), dp(31f), paint)
            paint.shader = null
        }
    }
}
