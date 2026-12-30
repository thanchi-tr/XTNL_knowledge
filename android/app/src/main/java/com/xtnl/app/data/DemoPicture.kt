package com.xtnl.app.data

import kotlin.math.sin

/** The demo's photos: a drawn hill under a drawn sky, as the bytes of a small bitmap file (no file ships with the app). */
internal object DemoPicture {
    fun bmp(seed: Int, w: Int = 240, h: Int = 180): ByteArray {
        val row = w * 3
        val out = ByteArray(54 + row * h)
        fun put(at: Int, v: Int, n: Int) { for (i in 0 until n) out[at + i] = (v shr (8 * i)).toByte() }
        out[0] = 'B'.code.toByte()
        out[1] = 'M'.code.toByte()
        put(2, out.size, 4); put(10, 54, 4); put(14, 40, 4); put(18, w, 4); put(22, h, 4); put(26, 1, 2); put(28, 24, 2); put(34, row * h, 4)
        val s = (seed and 0x7fffffff) % 97 / 97f
        for (y in 0 until h) for (x in 0 until w) {
            val up = y / h.toFloat()
            val far = 0.42f + 0.10f * sin(x / 34f + s * 9f)
            val near = 0.24f + 0.13f * sin(x / 52f + s * 21f)
            val sun = (x - w * (0.25f + s * 0.5f)).let { it * it } + (up * h - h * 0.72f).let { it * it } < 260f
            val (r, g, b) = when {
                up < near -> Triple(34 + 20 * s, 52f, 58f)
                up < far -> Triple(70 + 30 * s, 92f, 104f)
                sun -> Triple(244f, 214f, 170f)
                else -> Triple(214 - 90 * (up - far) - 30 * s, 168 - 40 * (up - far), 150 + 50 * (up - far))
            }
            val at = 54 + y * row + x * 3
            out[at] = b.toInt().toByte(); out[at + 1] = g.toInt().toByte(); out[at + 2] = r.toInt().toByte()
        }
        return out
    }
}
