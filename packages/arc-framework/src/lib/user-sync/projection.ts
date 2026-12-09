/** Strip in-band deletion tombstones from cross-work-unit files. */

/** A `## Removed:` tombstone-section heading at line start. */
const TOMBSTONE_HEADING = /^## Removed:/mu;

/**
 * Strip every `## Removed:` section from `content` — heading through the line
 * before the next top-level boundary (`## ` heading or `---` rule). Tombstone-free
 * content round-trips byte-for-byte (the early-out skips the whitespace
 * normalization applied after a strip). Reused by `mergeCrossWuFile` to strip the
 * base before reconstruction.
 */
export function stripTombstoneSections(content: string): string {
  if (!TOMBSTONE_HEADING.test(content)) return content;

  const out: string[] = [];
  let skipping = false;
  for (const line of content.split("\n")) {
    if (TOMBSTONE_HEADING.test(line)) {
      skipping = true;
      continue;
    }
    const trimmed = line.trimEnd();
    if (skipping && (trimmed.startsWith("## ") || trimmed === "---")) skipping = false;
    if (!skipping) out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/gu, "\n\n").replace(/\n+$/u, "\n");
}
