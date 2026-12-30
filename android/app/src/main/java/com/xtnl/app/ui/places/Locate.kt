package com.xtnl.app.ui.places

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.xtnl.app.core.PlaceLine
import com.xtnl.app.data.PlaceSpot
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume
import kotlin.math.roundToInt

/** "Use my location": the phone's own location, asked for once. No Google Play services, and nothing is followed. */
object Locate {
    val PERMISSIONS = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

    fun allowed(context: Context): Boolean = PERMISSIONS.any { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }

    class Found(val spot: PlaceSpot?, val line: String?)

    suspend fun now(context: Context): Found {
        val lm = context.getSystemService(LocationManager::class.java) ?: return Found(null, PlaceLine.LOCATION_FAILED)
        if (!LocationManagerCompat.isLocationEnabled(lm)) return Found(null, PlaceLine.LOCATION_OFF)
        val wanted = listOfNotNull(if (Build.VERSION.SDK_INT >= 31) LocationManager.FUSED_PROVIDER else null, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        val at = withTimeoutOrNull(20_000) {
            // The first way that answers: indoors the satellites often don't.
            wanted.filter { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) }.firstNotNullOfOrNull { p -> withTimeoutOrNull(9_000) { read(context, lm, p) } }
        } ?: return Found(null, PlaceLine.LOCATION_FAILED)
        fun six(d: Double) = Math.round(d * 1e6) / 1e6
        return Found(PlaceSpot(six(at.latitude), six(at.longitude), if (at.hasAccuracy()) at.accuracy.roundToInt().coerceIn(0, 100_000) else null), null)
    }

    /** Asked for only once [allowed]; a permission taken away in between reads as no answer. */
    @SuppressLint("MissingPermission")
    private suspend fun read(context: Context, lm: LocationManager, provider: String): Location? = suspendCancellableCoroutine { cont ->
        val stop = CancellationSignal()
        cont.invokeOnCancellation { stop.cancel() }
        try {
            LocationManagerCompat.getCurrentLocation(lm, provider, stop, ContextCompat.getMainExecutor(context)) { if (cont.isActive) cont.resume(it) }
        } catch (e: SecurityException) {
            if (cont.isActive) cont.resume(null)
        } catch (e: IllegalArgumentException) {
            if (cont.isActive) cont.resume(null)
        }
    }
}
