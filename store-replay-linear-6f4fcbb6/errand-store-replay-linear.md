## Description

### **store-replay-linear**
- _Created:_ `2026-12-04`
- _Id:_ `5d79aa6a`

<pre><code>Make store change replay linear (parse each commit's ref metadata once, not once per record) and keep the projection lease alive through a long replay, so a long-idle checkout's catch-up completes instead of lapsing into a projection-off run. Part 1 of personal capture 7f8cad9b, which holds the diagnosis; its automatic and opt-in rebuilds stay there.</code></pre>
