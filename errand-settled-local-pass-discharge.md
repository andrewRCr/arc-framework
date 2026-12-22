## Description

### **settled-local-pass-discharge**

- _Created:_ `2026-12-22`
- _Id:_ `d9359525`

<pre><code>Keep a settled local review clearing a design unit's saved hosted-first review plan after the head moves. (1) A settled local pass discharges the hosted reservation at a later head wherever that review still applies there, not only at the exact head it reviewed. (2) A head movement that only deletes the unit's own spec review copy never raises the question of whether a review still applies; any other change in the same movement still asks. Settles review-source-authority's inbound 2b342927, read with d07c3a95. Blocks #1577: reviewed at 2b5510c995, head 03fcd8f003, one file deleted. Keep it small and in the direction of review-orchestration-right-sizing's spec.</code></pre>
