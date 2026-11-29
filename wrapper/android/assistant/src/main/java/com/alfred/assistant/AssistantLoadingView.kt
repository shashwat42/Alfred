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
        val dockWidth = (width - dp(8f)).coerceAtMost(dp(620f)).coerceAtLeast(0f)
        val left = (width - dockWidth) / 2f
        val bottom = height - dp(4f)
        val top = bottom - dp(48f)
        val circleRadius = dp(22f)
        val gap = dp(if (width / density < 359f) 10f else 14f)
        val pillRight = left + dockWidth - circleRadius * 2 - gap
        if (pillRight <= left) return
        paint.shader = null
        paint.color = Color.rgb(27, 27, 30)
        canvas.drawRoundRect(left, top, pillRight, bottom, dp(24f), dp(24f), paint)
        paint.color = Color.rgb(39, 39, 45)
        canvas.drawCircle(left + dockWidth - circleRadius, top + dp(24f), circleRadius, paint)
        paint.color = Color.rgb(58, 58, 63)
        val barLeft = left + dp(22f)
        canvas.drawRoundRect(barLeft, top + dp(18.5f), barLeft + (pillRight - left) * .47f,
            top + dp(29.5f), dp(6f), dp(6f), paint)
        paint.color = Color.rgb(54, 54, 60)
        canvas.drawCircle(pillRight - dp(24f), top + dp(24f), dp(12f), paint)
        if (shimmer != null) {
            val sweep = left + dockWidth * progress
            paint.shader = LinearGradient(sweep, 0f, sweep + dockWidth * .6f, 0f,
                intArrayOf(Color.TRANSPARENT, 0x24ffffff, Color.TRANSPARENT), null, Shader.TileMode.CLAMP)
            canvas.drawRoundRect(left, top, pillRight, bottom, dp(24f), dp(24f), paint)
            canvas.drawCircle(left + dockWidth - circleRadius, top + dp(24f), circleRadius, paint)
            paint.shader = null
        }
    }
}
