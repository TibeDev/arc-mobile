package dev.arc.mobile

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONArray
import java.util.concurrent.TimeUnit
import kotlin.math.min
import kotlin.random.Random

object AgentNotificationStore {
    private const val FILE = "arc_agent_notifications"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_ENVIRONMENT_ID = "environmentId"
    private const val KEY_LABEL = "environmentLabel"
    private const val KEY_ROUTES = "routes"
    private const val KEY_CREDENTIAL = "credential"

    @Volatile
    private var prefs: SharedPreferences? = null

    private fun create(context: Context): SharedPreferences {
        val key = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        return EncryptedSharedPreferences.create(
            context,
            FILE,
            key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    private fun get(context: Context): SharedPreferences {
        prefs?.let { return it }
        synchronized(this) {
            prefs?.let { return it }
            val created = try {
                create(context)
            } catch (_: Exception) {
                // The Keystore key can be lost after a restore or lock-screen change.
                context.deleteSharedPreferences(FILE)
                create(context)
            }
            prefs = created
            return created
        }
    }

    fun save(
        context: Context,
        environmentId: String,
        environmentLabel: String,
        routes: List<String>,
        credential: String,
    ) {
        get(context).edit()
            .putString(KEY_ENVIRONMENT_ID, environmentId)
            .putString(KEY_LABEL, environmentLabel)
            .putString(KEY_ROUTES, JSONArray(routes).toString())
            .putString(KEY_CREDENTIAL, credential)
            .apply()
    }

    fun clear(context: Context) {
        runCatching {
            get(context).edit()
                .remove(KEY_ENVIRONMENT_ID)
                .remove(KEY_LABEL)
                .remove(KEY_ROUTES)
                .remove(KEY_CREDENTIAL)
                .apply()
        }
    }

    fun setEnabled(context: Context, enabled: Boolean) {
        runCatching { get(context).edit().putBoolean(KEY_ENABLED, enabled).apply() }
    }

    fun isEnabled(context: Context): Boolean =
        runCatching { get(context).getBoolean(KEY_ENABLED, false) }.getOrDefault(false)

    fun environmentId(context: Context): String? =
        runCatching { get(context).getString(KEY_ENVIRONMENT_ID, null) }.getOrNull()

    fun environmentLabel(context: Context): String =
        runCatching { get(context).getString(KEY_LABEL, "Arc") }.getOrNull() ?: "Arc"

    fun credential(context: Context): String =
        runCatching { get(context).getString(KEY_CREDENTIAL, "") }.getOrNull() ?: ""

    fun routes(context: Context): List<String> = runCatching {
        val raw = get(context).getString(KEY_ROUTES, "[]") ?: "[]"
        val array = JSONArray(raw)
        (0 until array.length()).mapNotNull { array.optString(it).ifEmpty { null } }
    }.getOrDefault(emptyList())
}

class AgentNotificationService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private val client = OkHttpClient.Builder()
        .pingInterval(25, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()
    private val seen = LinkedHashSet<String>()
    private var socket: WebSocket? = null
    private var connectivity: ConnectivityManager? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private var routes: List<String> = emptyList()
    private var credential = ""
    private var environmentLabel = "Arc"
    private var routeIndex = 0
    private var attempt = 0
    private var running = false
    private var unauthorized = false
    private var generation = 0

    override fun onCreate() {
        super.onCreate()
        createChannels()
        registerNetworkCallback()
        running = true
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                AgentNotificationStore.setEnabled(this, false)
                AgentNotificationStore.clear(this)
                stopSelf()
                return START_NOT_STICKY
            }
            else -> {
                startForegroundNow()
                loadOptions()
                if (!AgentNotificationStore.isEnabled(this) ||
                    credential.isEmpty() ||
                    routes.isEmpty()
                ) {
                    stopSelf()
                    return START_NOT_STICKY
                }
                connect()
            }
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        running = false
        handler.removeCallbacksAndMessages(null)
        generation++
        socket?.close(1000, "service stopped")
        socket = null
        connectivity?.let { manager ->
            networkCallback?.let { callback ->
                runCatching { manager.unregisterNetworkCallback(callback) }
            }
        }
        networkCallback = null
        connected = false
        currentRoute = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    private fun loadOptions() {
        credential = AgentNotificationStore.credential(this)
        environmentLabel = AgentNotificationStore.environmentLabel(this)
        routes = AgentNotificationStore.routes(this)
    }

    private fun createChannels() {
        val manager = getSystemService(NotificationManager::class.java)
        val background = NotificationChannel(
            CHANNEL_BACKGROUND,
            "Arc background connection",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Keeps Arc connected for chat completion alerts"
            setShowBadge(false)
        }
        val agents = NotificationChannel(
            CHANNEL_AGENTS,
            "Agent notifications",
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = "Chat completion alerts from Arc"
        }
        manager.createNotificationChannel(background)
        manager.createNotificationChannel(agents)
    }

    private fun startForegroundNow() {
        val type = if (Build.VERSION.SDK_INT >= 34) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
        } else {
            0
        }
        ServiceCompat.startForeground(this, ID_ONGOING, ongoingNotification("Waiting for Arc"), type)
    }

    private fun ongoingNotification(text: String): Notification {
        val stop = PendingIntent.getService(
            this,
            2,
            Intent(this, AgentNotificationService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_BACKGROUND)
            .setSmallIcon(R.drawable.ic_stat_arc)
            .setContentTitle("Arc notifications on")
            .setContentText(text)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(R.drawable.ic_stat_arc, "Turn off", stop)
            .build()
    }

    private fun updateOngoing(text: String) {
        getSystemService(NotificationManager::class.java)
            .notify(ID_ONGOING, ongoingNotification(text))
    }

    private fun connect() {
        if (socket != null) return
        if (credential.isEmpty() || routes.isEmpty()) {
            updateOngoing("Waiting for Arc")
            return
        }
        unauthorized = false
        routeIndex = 0
        attempt = 0
        tryConnect()
    }

    private fun tryConnect() {
        if (!running || unauthorized) return
        val route = routes.getOrNull(routeIndex) ?: return
        val url = webSocketUrl(route)
        val origin = originOf(route)
        if (url == null || origin == null) {
            handleRouteFailure(null)
            return
        }
        generation++
        val requestGeneration = generation
        val request = Request.Builder()
            .url(url)
            .header("Origin", origin)
            .header("Authorization", "Bearer $credential")
            .build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                handler.post {
                    if (requestGeneration != generation) return@post
                    attempt = 0
                    connected = true
                    currentRoute = route
                    AgentNotificationService.lastError = null
                    updateOngoing("Connected to ${hostOf(route)}")
                    AgentNotificationsPlugin.emitConnection(true, route)
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                handler.post {
                    if (requestGeneration != generation) return@post
                    handleEvent(text)
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                handler.post {
                    if (requestGeneration != generation) return@post
                    socket = null
                    connected = false
                    val code = response?.code
                    if (code == 401) {
                        unauthorized = true
                        AgentNotificationService.lastError = "Arc session expired"
                        updateOngoing("Waiting for Arc")
                        AgentNotificationsPlugin.emitConnection(false, null)
                        return@post
                    }
                    handleRouteFailure(code)
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                handler.post {
                    if (requestGeneration != generation) return@post
                    socket = null
                    connected = false
                    handleRouteFailure(null)
                }
            }
        })
    }

    private fun handleRouteFailure(code: Int?) {
        connected = false
        AgentNotificationsPlugin.emitConnection(false, null)
        if (!running || unauthorized) return
        if (code != null) AgentNotificationService.lastError = "Connection failed"
        if (routeIndex + 1 < routes.size) {
            routeIndex++
            tryConnect()
            return
        }
        routeIndex = 0
        updateOngoing("Waiting for Arc")
        scheduleReconnect()
    }

    private fun scheduleReconnect() {
        if (!running || unauthorized) return
        val base = min(60_000L, 1_000L shl min(attempt, 6))
        attempt++
        val delay = base + Random.nextLong(0, 1_000)
        handler.postDelayed({
            if (running && !unauthorized && socket == null) tryConnect()
        }, delay)
    }

    private fun handleEvent(text: String) {
        val event = RunEventFilter.shouldNotify(text, appForeground, activeThreadId, seen) ?: return
        postAgentNotification(event)
    }

    private fun postAgentNotification(event: TerminalEvent) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(AgentNotificationsPlugin.EXTRA_THREAD_ID, event.threadId)
        }
        val pending = PendingIntent.getActivity(
            this,
            event.threadId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val body = if (event.status == "failed") "Chat failed" else "Chat finished"
        val notification = NotificationCompat.Builder(this, CHANNEL_AGENTS)
            .setSmallIcon(R.drawable.ic_stat_arc)
            .setContentTitle("Arc")
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        getSystemService(NotificationManager::class.java)
            .notify(event.threadId.hashCode(), notification)
    }

    private fun registerNetworkCallback() {
        val manager = getSystemService(ConnectivityManager::class.java) ?: return
        connectivity = manager
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                handler.post {
                    if (!running || unauthorized || socket != null) return@post
                    handler.removeCallbacksAndMessages(null)
                    attempt = 0
                    tryConnect()
                }
            }
        }
        networkCallback = callback
        runCatching { manager.registerDefaultNetworkCallback(callback) }
    }

    private fun webSocketUrl(route: String): String? {
        val http = httpBase(route) ?: return null
        val defaultPort = if (http.isHttps) 443 else 80
        val port = if (http.port == defaultPort) "" else ":${http.port}"
        return "${if (http.isHttps) "wss" else "ws"}://${http.host}$port/api/ws"
    }

    private fun originOf(route: String): String? {
        val http = httpBase(route) ?: return null
        val defaultPort = if (http.isHttps) 443 else 80
        val port = if (http.port == defaultPort) "" else ":${http.port}"
        return "${http.scheme}://${http.host}$port"
    }

    private fun httpBase(route: String) = when {
        route.startsWith("ws://") -> "http://${route.removePrefix("ws://")}"
        route.startsWith("wss://") -> "https://${route.removePrefix("wss://")}"
        else -> route
    }.trimEnd('/').toHttpUrlOrNull()

    private fun hostOf(route: String): String =
        httpBase(route)?.host ?: environmentLabel

    companion object {
        const val ACTION_STOP = "dev.arc.mobile.action.STOP_AGENT_NOTIFICATIONS"
        const val EXTRA_THREAD_ID = AgentNotificationsPlugin.EXTRA_THREAD_ID
        private const val CHANNEL_BACKGROUND = "arc_background"
        private const val CHANNEL_AGENTS = "arc_agents"
        private const val ID_ONGOING = 1

        @Volatile
        var appForeground = false

        @Volatile
        var activeThreadId: String? = null

        @Volatile
        var connected = false

        @Volatile
        var currentRoute: String? = null

        @Volatile
        var lastError: String? = null

        fun start(context: Context) {
            lastError = null
            val intent = Intent(context, AgentNotificationService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, AgentNotificationService::class.java))
        }
    }
}
