import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");

describe("delivery lifecycle composition ownership", () => {
  it("keeps planning, private review, and terminal checkpoint composition in their lifecycle phases", async () => {
    const [generate, prepare, integrate] = await Promise.all([
      readFile(join(ROOT, "packages/arc-framework/arc/system/workflows/arc/generate-tasks.template.md"), "utf8"),
      readFile(join(
        ROOT,
        "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
      ), "utf8"),
      readFile(join(
        ROOT,
        "packages/arc-framework/arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
      ), "utf8"),
    ]);

    expect(generate.match(/unmarked provisional `## Delivery Plan`/gu)).toHaveLength(1);
    const chunkGate = "run [code-review's chunk gate][code-chunk-gate]";
    expect(prepare.match(/run \[code-review's chunk gate\]\[code-chunk-gate\]/gu)).toHaveLength(1);
    expect(prepare.indexOf(chunkGate)).toBeLessThan(prepare.indexOf("arc publish {name}"));
    expect(prepare).toContain("../../../methods/code-review.md#chunk-gate");
    expect(integrate.match(/arc review changeset resolve -/gu)).toHaveLength(1);
    const phaseTwo = integrate.indexOf("## Phase 2");
    expect(phaseTwo).toBeGreaterThan(0);
    for (const match of integrate.matchAll(/arc review changeset resolve -/gu)) {
      expect(match.index).toBeGreaterThan(phaseTwo);
    }

    expect(integrate).not.toContain("arc delivery terminal attach");
    const checkpoint = integrate.indexOf("arc integrate checkpoint {name}");
    expect(checkpoint).toBeGreaterThan(phaseTwo);
    expect(checkpoint).toBeLessThan(integrate.indexOf("arc delivery closeout -", checkpoint));
    expect(integrate).not.toContain("arc user close");
  });
});
