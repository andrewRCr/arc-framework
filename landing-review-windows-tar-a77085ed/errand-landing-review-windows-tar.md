## Description

### **landing-review-windows-tar**

- _Created:_ `2026-12-29`
- _Id:_ `ca220d4f`

<pre><code>Repair the path the landing-review tests hand to tar, so all eight files run on Windows. snapshot() in landing-review-matrix-steps.ts passes an archive path starting with a drive letter, which GNU tar reads as a remote host. Use a relative path. Test-only, one file.</code></pre>
