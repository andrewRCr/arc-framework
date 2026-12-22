import { describe, expect, it } from "vitest";
import { findStalePristineHashes, recordPristineHashes } from "../../../src/lib/install-check/pristine-hashes.js";
import { hashContent } from "../../../src/lib/manifest/hash.js";
import type { Classification, Manifest } from "../../../src/lib/types.js";
import { literalClaims } from "../../helpers/claims-table.js";

const STALE = "0".repeat(64);

function manifestOf(files: Manifest["files"]): Manifest {
  return { schema_version: 1, framework_version: "test", installed_at: "2026-07-20",
    install_config: { project_name: "Demo", pm_mode: "arc-in-git", tools: [], team_mode: false }, files };
}

async function staleFor(classification: Classification, pristine_hash: string | undefined, copy?: string) {
  return findStalePristineHashes(manifestOf({ "guide.md": { classification, ...(pristine_hash === undefined ? {} : { pristine_hash }) } }), {
    listing: ["guide.template.md"], table: literalClaims(["guide.template.md"], classification),
    readSource: () => Promise.resolve("# {{PROJECT_NAME}}\n"), readCopy: () => Promise.resolve(copy),
  });
}

describe("findStalePristineHashes", () => {
  const current = { outputPath: "guide.md", pristineHash: hashContent("# Demo\n") };

  it.each([
    { file: "a Framework file with an old hash", classification: "Framework", hash: STALE, copy: "# Demo\n", stale: [current] },
    { file: "a Framework file with no hash", classification: "Framework", hash: undefined, copy: "# Demo\n", stale: [current] },
    { file: "a Framework file whose hash is current", classification: "Framework", hash: current.pristineHash, copy: "# Demo\n", stale: [] },
    { file: "an unedited Configurable copy with an old hash", classification: "Configurable", hash: STALE, copy: "# Demo\n", stale: [current] },
    { file: "an edited Configurable copy", classification: "Configurable", hash: STALE, copy: "# Ours\n", stale: [] },
    { file: "a missing Configurable copy", classification: "Configurable", hash: STALE, copy: undefined, stale: [] },
    { file: "a Scaffolded file", classification: "Scaffolded", hash: STALE, copy: "# Demo\n", stale: [] },
  ] as const)("reports $stale.length for $file", async ({ classification, hash, copy, stale }) => {
    expect(await staleFor(classification, hash, copy)).toEqual(stale);
  });
});

describe("recordPristineHashes", () => {
  it("changes only entries that differ, and never adds one", () => {
    const manifest = manifestOf({ "a.md": { classification: "Framework", pristine_hash: STALE }, "b.md": { classification: "Framework", pristine_hash: STALE } });
    const hash = hashContent("a\n");

    const recorded = recordPristineHashes(manifest, [{ outputPath: "a.md", pristineHash: hash }, { outputPath: "absent.md", pristineHash: hash }]);

    expect(recorded?.files).toEqual({ ...manifest.files, "a.md": { classification: "Framework", pristine_hash: hash } });
    expect(manifest.files["a.md"]?.pristine_hash).toBe(STALE);
  });

  it("returns nothing when every entry already holds its hash", () => {
    const manifest = manifestOf({ "a.md": { classification: "Framework", pristine_hash: STALE } });
    expect(recordPristineHashes(manifest, [{ outputPath: "a.md", pristineHash: STALE }])).toBeUndefined();
  });
});
