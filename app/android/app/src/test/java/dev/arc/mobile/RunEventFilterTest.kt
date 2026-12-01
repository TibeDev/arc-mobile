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
        val completed = RunEventFilter.shouldNotify(event("completed"), false, null, linkedSetOf())
        assertNotNull(completed)
        assertEquals("run-1:completed", completed?.key)
        assertEquals("thread-1", completed?.threadId)

        val failed = RunEventFilter.shouldNotify(event("failed"), false, null, linkedSetOf())
        assertNotNull(failed)
        assertEquals("run-1:failed", failed?.key)
    }

    @Test
    fun ignoresNonTerminalAndOtherEvents() {
        val seen = linkedSetOf<String>()
        assertNull(RunEventFilter.shouldNotify(event("stopped"), false, null, seen))
        assertNull(RunEventFilter.shouldNotify(event("running"), false, null, seen))
        assertNull(RunEventFilter.shouldNotify(event("starting"), false, null, seen))
        assertNull(RunEventFilter.shouldNotify(event("waiting"), false, null, seen))
        assertNull(
            RunEventFilter.shouldNotify(
                event("completed", name = "agent://subagent-updated"),
                false,
                null,
                seen,
            ),
        )
        assertNull(
            RunEventFilter.shouldNotify(
                event("completed", subagentId = "sub-1"),
                false,
                null,
                seen,
            ),
        )
        assertNull(RunEventFilter.shouldNotify("not json", false, null, seen))
        assertTrue(seen.isEmpty())
    }

    @Test
    fun suppressesWhileForeground() {
        assertNull(
            RunEventFilter.shouldNotify(
                event("completed"),
                true,
                "thread-1",
                linkedSetOf(),
            ),
        )
        assertNotNull(
            RunEventFilter.shouldNotify(
                event("completed", threadId = "thread-2"),
                true,
                "thread-1",
                linkedSetOf(),
            ),
        )
    }

    @Test
    fun deduplicatesTerminalEvents() {
        val seen = linkedSetOf<String>()
        assertNotNull(RunEventFilter.shouldNotify(event("completed"), false, null, seen))
        assertNull(RunEventFilter.shouldNotify(event("completed"), false, null, seen))
    }

    @Test
    fun boundsSeenSet() {
        val seen = linkedSetOf<String>()
        for (index in 0..(RunEventFilter.MAX_SEEN + 5)) {
            RunEventFilter.shouldNotify(
                event("completed", id = "run-$index"),
                false,
                null,
                seen,
            )
        }
        assertEquals(RunEventFilter.MAX_SEEN, seen.size)
    }
}
