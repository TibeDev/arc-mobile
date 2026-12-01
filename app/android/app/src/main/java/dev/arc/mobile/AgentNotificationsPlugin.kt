package dev.arc.mobile

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

@CapacitorPlugin(
    name = "AgentNotifications",
    permissions = [
        Permission(
            strings = [Manifest.permission.POST_NOTIFICATIONS],
            alias = AgentNotificationsPlugin.PERMISSION_NOTIFICATIONS,
        ),
    ],
)
class AgentNotificationsPlugin : Plugin() {
    @Volatile
    private var pendingThreadId: String? = null

    override fun load() {
        connectionListener = { connected, route ->
            val data = JSObject()
            data.put("connected", connected)
            data.put("route", route)
            notifyListeners("connection", data)
        }
        val enabled = runCatching { AgentNotificationStore.isEnabled(context) }
            .getOrDefault(false)
        if (enabled) {
            runCatching { AgentNotificationService.start(context) }
        }
        val intent = activity?.intent
        if (intent != null) captureThread(intent)
    }

    @PluginMethod
    fun start(call: PluginCall) {
        val environmentId = call.getString("environmentId")
        val credential = call.getString("credential")
        val label = call.getString("environmentLabel") ?: "Arc"
        val routes = call.getArray("routes")?.let { array ->
            (0 until array.length()).mapNotNull { index -> array.getString(index) }
        } ?: emptyList()
        if (environmentId.isNullOrEmpty() || credential.isNullOrEmpty() || routes.isEmpty()) {
            call.reject("A connected Arc host is required.")
            return
        }
        try {
            AgentNotificationStore.save(context, environmentId, label, routes, credential)
            AgentNotificationStore.setEnabled(context, true)
            AgentNotificationService.start(context)
            call.resolve()
        } catch (cause: Exception) {
            call.reject("Could not store the Arc session securely: ${cause.message}")
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        AgentNotificationService.stop(context)
        AgentNotificationStore.setEnabled(context, false)
        AgentNotificationStore.clear(context)
        call.resolve()
    }

    @PluginMethod
    fun status(call: PluginCall) {
        val result = JSObject()
        result.put("enabled", AgentNotificationStore.isEnabled(context))
        result.put("environmentId", AgentNotificationStore.environmentId(context))
        result.put("connected", AgentNotificationService.connected)
        result.put("route", AgentNotificationService.currentRoute)
        result.put("lastError", AgentNotificationService.lastError)
        result.put("batteryOptimized", !isIgnoringBatteryOptimizations())
        result.put("notificationsGranted", notificationsGranted())
        call.resolve(result)
    }

    @PluginMethod
    fun setForeground(call: PluginCall) {
        AgentNotificationService.appForeground = call.getBoolean("foreground", false) ?: false
        AgentNotificationService.activeThreadId = call.getString("activeThreadId")
        call.resolve()
    }

    @PluginMethod
    fun requestNotifications(call: PluginCall) {
        if (notificationsGranted()) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        if (Build.VERSION.SDK_INT < 33) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        requestPermissionForAlias(PERMISSION_NOTIFICATIONS, call, "notificationsCallback")
    }

    @PermissionCallback
    private fun notificationsCallback(call: PluginCall) {
        call.resolve(JSObject().put("granted", notificationsGranted()))
    }

    @PluginMethod
    fun openBatterySettings(call: PluginCall) {
        val activity = activity ?: run {
            call.reject("Settings are unavailable.")
            return
        }
        val intent = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:${context.packageName}"),
        )
        try {
            activity.startActivity(intent)
        } catch (cause: Exception) {
            runCatching {
                activity.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun consumeLaunchThread(call: PluginCall) {
        val threadId = pendingThreadId ?: activity?.intent?.getStringExtra(EXTRA_THREAD_ID)
        pendingThreadId = null
        activity?.intent?.removeExtra(EXTRA_THREAD_ID)
        call.resolve(JSObject().put("threadId", threadId))
    }

    override fun handleOnNewIntent(intent: Intent) {
        captureThread(intent)
    }

    override fun handleOnResume() {
        AgentNotificationService.appForeground = true
    }

    override fun handleOnPause() {
        AgentNotificationService.appForeground = false
    }

    private fun captureThread(intent: Intent) {
        val threadId = intent.getStringExtra(EXTRA_THREAD_ID) ?: return
        intent.removeExtra(EXTRA_THREAD_ID)
        pendingThreadId = threadId
        val data = JSObject()
        data.put("threadId", threadId)
        notifyListeners("notificationAction", data)
    }

    private fun notificationsGranted(): Boolean {
        if (Build.VERSION.SDK_INT < 33) return true
        return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun isIgnoringBatteryOptimizations(): Boolean {
        val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            ?: return true
        return power.isIgnoringBatteryOptimizations(context.packageName)
    }

    companion object {
        const val EXTRA_THREAD_ID = "dev.arc.mobile.extra.THREAD_ID"
        const val PERMISSION_NOTIFICATIONS = "notifications"

        @Volatile
        private var connectionListener: ((Boolean, String?) -> Unit)? = null

        fun emitConnection(connected: Boolean, route: String?) {
            connectionListener?.invoke(connected, route)
        }
    }
}
