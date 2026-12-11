/** Load-set sizes: each entry's whole file, summed apart for entries read whole and entries read in part. */
import { describe, expect, it } from "vitest";

import { measureLoadSetEntries, summarizeLoadSetSize } from "../../../src/lib/load-set/size.js";
import type { LoadSetEntry } from "../../../src/lib/load-set/types.js";

const entries: LoadSetEntry[] = [
  { path: ".arc/reference/agent-briefs/AGENT-BRIEF.ARC.md", readMode: { kind: "full" } },
  { path: ".arc/reference/QUICK-REFERENCE.md", readMode: { kind: "partial-section", heading: "Environment" } },
  { path: ".arc/active/tasks-demo.md", readMode: { kind: "partial-strategic" } },
  { path: "/home/user/.arc/user/me/WORKING-MEMORY.md", readMode: { kind: "full" } },
];

describe("load-set size", () => {
  it("sums entries read whole apart from the whole files of entries read in part", () => {
    expect(summarizeLoadSetSize([
      { readMode: { kind: "full" }, bytes: 7_400 },
      { readMode: { kind: "partial-section", heading: "Environment" }, bytes: 12_000 },
      { readMode: { kind: "partial-strategic" }, bytes: 30_000 },
      { readMode: { kind: "full" }, bytes: 15_300 },
    ])).toEqual({ wholeReadBytes: 22_700, partReadFileBytes: 42_000, bytesPerToken: 3.9, estimatedTokens: 16_590 });
  });

  it("leaves an entry with no measured size out of both sums", () => {
    expect(summarizeLoadSetSize([
      { readMode: { kind: "full" }, bytes: 390 },
      { readMode: { kind: "full" }, bytes: null },
    ])).toEqual({ wholeReadBytes: 390, partReadFileBytes: 0, bytesPerToken: 3.9, estimatedTokens: 100 });
  });

  it("measures every entry in order, reporting a size it cannot read as null", async () => {
    const sizes = new Map([[entries[0]!.path, 7_400], [entries[2]!.path, 30_000], [entries[3]!.path, 0]]);
    const measured = await measureLoadSetEntries(entries, async (path) => {
      const size = sizes.get(path);
      if (size === undefined) throw new Error(`ENOENT: ${path}`);
      return size;
    });

    expect(measured).toEqual([
      { path: entries[0]!.path, readMode: { kind: "full" }, bytes: 7_400 },
      { path: entries[1]!.path, readMode: { kind: "partial-section", heading: "Environment" }, bytes: null },
      { path: entries[2]!.path, readMode: { kind: "partial-strategic" }, bytes: 30_000 },
      { path: entries[3]!.path, readMode: { kind: "full" }, bytes: 0 },
    ]);
  });
});
