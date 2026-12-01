package dev.arc.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RunEventFilterTest {
    private fun event(
        status: String,
        id: String = "run-1",
        threadId: String = "thread-1",
        name: String = "agent://run-updated",
        subagentId: String? = null,
    ): String {
        val subagent = subagentId?.let { "\"subagentId\":\"$it\"," } ?: ""
        return """{"event":"$name","payload":{"id":"$id","threadId":"$threadId",$subagent"status":"$status"}}"""
    }

    @Test
    fun notifiesOnCompletedAndFailed() {
        val completed = RunEventFilter.shouldNotify(event("completed"), false, linkedSetOf())
        assertNotNull(completed)
        assertEquals("run-1:completed", completed?.key)
        assertEquals("thread-1", completed?.threadId)

        val failed = RunEventFilter.shouldNotify(event("failed"), false, linkedSetOf())
        assertNotNull(failed)
        assertEquals("run-1:failed", failed?.key)
    }

    @Test
    fun ignoresNonTerminalAndOtherEvents() {
        val seen = linkedSetOf<String>()
        assertNull(RunEventFilter.shouldNotify(event("stopped"), false, seen))
        assertNull(RunEventFilter.shouldNotify(event("running"), false, seen))
        assertNull(RunEventFilter.shouldNotify(event("starting"), false, seen))
        assertNull(RunEventFilter.shouldNotify(event("waiting"), false, seen))
        assertNull(
            RunEventFilter.shouldNotify(
                event("completed", name = "agent://subagent-updated"),
                false,
                seen,
            ),
        )
        assertNull(
            RunEventFilter.shouldNotify(
                event("completed", subagentId = "sub-1"),
                false,
                seen,
            ),
        )
        assertNull(RunEventFilter.shouldNotify("not json", false, seen))
        assertTrue(seen.isEmpty())
    }

    @Test
    fun suppressesWhileForeground() {
        assertNull(RunEventFilter.shouldNotify(event("completed"), true, linkedSetOf()))
    }

    @Test
    fun deduplicatesTerminalEvents() {
        val seen = linkedSetOf<String>()
        assertNotNull(RunEventFilter.shouldNotify(event("completed"), false, seen))
        assertNull(RunEventFilter.shouldNotify(event("completed"), false, seen))
    }

    @Test
    fun boundsSeenSet() {
        val seen = linkedSetOf<String>()
        for (index in 0..(RunEventFilter.MAX_SEEN + 5)) {
            RunEventFilter.shouldNotify(
                event("completed", id = "run-$index"),
                false,
                seen,
            )
        }
        assertEquals(RunEventFilter.MAX_SEEN, seen.size)
    }
}
