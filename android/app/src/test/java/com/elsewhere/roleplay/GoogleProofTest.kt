package com.elsewhere.roleplay

import org.junit.Assert.*
import org.junit.Test

class GoogleProofTest {
    @Test fun proofIsRandomAndChallengeUsesS256() {
        val a = GoogleProof.verifier()
        val b = GoogleProof.verifier()
        assertEquals(43, a.length)
        assertNotEquals(a, b)
        assertEquals(43, GoogleProof.challenge(a).length)
        assertNotEquals(a, GoogleProof.challenge(a))
        assertEquals(GoogleProof.challenge(a), GoogleProof.challenge(a))
    }
    @Test fun acceptsOnlyExpectedAppReturnAndValidProofState() {
        val state = GoogleProof.challenge(GoogleProof.verifier())
        val ticket = "a".repeat(16) + "." + "b".repeat(40)
        val route = "com.elsewhere.roleplay://auth/google"
        assertEquals(GoogleProof.Return(state,ticket), GoogleProof.parse("$route?state=$state&ticket=$ticket"))
        assertEquals(GoogleProof.Return(state,null), GoogleProof.parse("$route?state=$state&error=1"))
        assertNull(GoogleProof.parse("https://example.com/auth/google?state=$state&ticket=$ticket"))
        assertNull(GoogleProof.parse("$route?state=bad&ticket=$ticket"))
        assertNull(GoogleProof.parse("$route?state=$state&ticket=$ticket&state=$state"))
        assertNull(GoogleProof.parse("$route?state=$state&ticket=not-a-ticket"))
        assertNull(GoogleProof.parse("$route?state=$state&ticket=$ticket#anything"))
    }
}
