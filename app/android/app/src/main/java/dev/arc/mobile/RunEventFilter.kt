package dev.arc.mobile

import org.json.JSONObject

data class TerminalEvent(
    val key: String,
    val threadId: String,
    val status: String,
)

object RunEventFilter {
    const val MAX_SEEN = 200

    fun shouldNotify(
        eventJson: String,
        appForeground: Boolean,
        activeThreadId: String?,
        seen: MutableSet<String>,
    ): TerminalEvent? {
        val envelope = runCatching { JSONObject(eventJson) }.getOrNull() ?: return null
        if (envelope.optString("event") != "agent://run-updated") return null
        val payload = envelope.optJSONObject("payload") ?: return null
        val status = payload.optString("status")
        if (status != "completed" && status != "failed") return null
        if (payload.has("subagentId") && !payload.isNull("subagentId")) return null
        val runId = payload.optString("id")
        val threadId = payload.optString("threadId")
        if (runId.isEmpty() || threadId.isEmpty()) return null
        if (appForeground && threadId == activeThreadId) return null
        val key = "$runId:$status"
        if (!seen.add(key)) return null
        while (seen.size > MAX_SEEN) {
            val iterator = seen.iterator()
            if (!iterator.hasNext()) break
            iterator.next()
            iterator.remove()
        }
        return TerminalEvent(key, threadId, status)
    }
}
