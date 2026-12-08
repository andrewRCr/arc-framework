/** Check the reconfiguration text independent of the terminal prompt library. */

import { describe, expect, it } from "vitest";
import type { InstallConfig } from "../../../src/lib/types.js";
import { hashContent } from "../../../src/lib/manifest/hash.js";
import type { DryRunResult, ReconfigureResult } from "../../../src/commands/reconfigure.js";
import { formatDryRunReport, formatReconfigurationReport } from "../../../src/handlers/reconfigure-report.js";

const previousConfig: InstallConfig = { project_name: "Example", tools: [], pm_mode: "none" };
const newConfig = { ...previousConfig, project_name: "Renamed" };
const ownership: Pick<DryRunResult, "reclassified" | "held"> = {
  reclassified: ["reference/notes.md: Configurable → Scaffolded"],
  held: [{
    outputPath: "reference/example.md",
    recordedClass: "Scaffolded",
    claimedClass: "Framework",
    condition: "copy-differs",
  }],
};
const ownershipLines = [
  "File classification changed:",
  "  reference/notes.md: Configurable → Scaffolded",
  "Kept under their recorded class (the package now claims them with more ownership):",
  "  .arc/reference/example.md: Scaffolded, claimed Framework — its copy differs from its recorded hash",
  "An update takes a held file over once its copy matches its recorded hash; otherwise taking it over needs a migration.",
];

describe("reconfigure reports", () => {
  const preview: DryRunResult = {
    dryRun: true,
    wouldAdd: [],
    wouldRemove: [],
    wouldMerge: [],
    wouldSkip: [
      {
        outputPath: "reference/example.md",
        existingEntry: { classification: "Scaffolded", pristine_hash: hashContent("Original render\n") },
      },
      { outputPath: "reference/notes.md", existingEntry: { classification: "Configurable" } },
    ],
    ...ownership,
    previousConfig,
    newConfig,
  };

  it("prints class changes and holds when reconfiguration completes", () => {
    const result: ReconfigureResult = {
      checkBootstrap: null, updated: 0, conflicts: [], pristineRebuilt: [], added: [], removed: [],
      keptForReview: [], keptByUser: [], unchanged: 0, skipped: 2,
      ...ownership, previousConfig: preview.previousConfig, newConfig: preview.newConfig,
    };

    expect(formatReconfigurationReport(result)).toEqual(
      ["2 skipped", ...ownershipLines].map((text) => ({ level: "info", text })),
    );
  });

  it("prints class changes and holds in a dry run with no planned writes", () => {
    expect(formatDryRunReport(preview)).toEqual(ownershipLines);
  });

  it("keeps the no-change message when the dry run has no planned writes or ownership changes", () => {
    expect(formatDryRunReport({ ...preview, reclassified: [], held: [] })).toEqual(["Nothing would change."]);
  });
});
