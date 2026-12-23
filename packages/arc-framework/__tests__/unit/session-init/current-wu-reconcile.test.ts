/**
 * Read-only current-WU reconcile facts for session entry.
 */

import { describe, expect, it } from "vitest";

import { LineageRecordSchema } from "../../../src/lib/store/kinds/lineage/index.js";
import { runCurrentWuReconcileSessionProbe } from "../../../src/lib/session-init/current-wu-reconcile.js";
import { buildLifecycleIndexFromMetas } from "../../../src/lib/work-unit/lifecycle-index.js";

const META_PATH = ".arc/active/meta-dependent.md";

function meta(dependsOn: string): string {
  return [
    "# Metadata: dependent",
    "",
    "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
    "| --------- | --------- | ---------- | --------- | ------------ |",
    "| Active | — | — | — | — |",
    "",
    `- **Depends On:** ${dependsOn}`,
    "",
    "---",
    "",
  ].join("\n");
}

describe("runCurrentWuReconcileSessionProbe", () => {
  it("surfaces pending tracked edits without exposing a write boundary", async () => {
    let reads = 0;
    const result = await runCurrentWuReconcileSessionProbe({
      index: buildLifecycleIndexFromMetas([
        { path: META_PATH, content: meta("`retired`") },
        { path: ".arc/active/meta-successor.md", content: [
          "# Metadata: successor",
          "",
          "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
          "| --------- | --------- | ---------- | --------- | ------------ |",
          "| Active | — | — | — | — |",
          "",
          "",
          "---",
          "",
        ].join("\n") },
      ]),
      queryDisposition: () => Promise.resolve({
        status: "unique",
        disposition: { kind: "retarget", targetSlug: "successor" },
      }),
      readFile: () => {
        reads += 1;
        return Promise.resolve(meta("`retired`"));
      },
    }, { slug: "dependent", metaPath: META_PATH, checkoutPath: "/repo" });

    expect(result).toMatchObject({
      status: "pending",
      slug: "dependent",
      dependency: { before: ["retired"], after: ["successor"] },
      recommendedAction: "surface",
      recommendedCommand: ["arc", "design-unit", "reconcile", "dependent", "--apply", "--json"],
    });
    expect(result).toMatchObject({ actions: [
      { text: "arc design-unit reconcile dependent --json", argv: ["arc", "design-unit", "reconcile", "dependent", "--json"] },
      { text: "arc design-unit reconcile dependent --apply --json",
        argv: ["arc", "design-unit", "reconcile", "dependent", "--apply", "--json"], checkout: "/repo" },
    ] });
    expect(result.recommendedPromptText).toContain("arc design-unit reconcile dependent --apply --json");
    expect(reads).toBe(1);
  });

  it("surfaces a typed conflict without mutation", async () => {
    const result = await runCurrentWuReconcileSessionProbe({
      index: buildLifecycleIndexFromMetas([{ path: META_PATH, content: meta("`retired`") }]),
      queryDisposition: () => Promise.resolve({ status: "ambiguous" }),
      readFile: () => Promise.resolve(meta("`retired`")),
    }, { slug: "dependent", metaPath: META_PATH, checkoutPath: "/repo" });

    expect(result).toMatchObject({
      status: "conflict",
      reason: "ambiguous-evidence",
      recommendedAction: "surface",
      recommendedCommand: ["arc", "design-unit", "reconcile", "dependent", "--json"],
    });
    expect(result).toMatchObject({ actions: [
      { text: "arc design-unit reconcile dependent --json", argv: ["arc", "design-unit", "reconcile", "dependent", "--json"] },
    ] });
    expect(result.recommendedPromptText).toMatch(/blocked.*ambiguous-evidence/iu);
  });

  it("stays quiet for read-only findings and keeps them in the result", async () => {
    const content = meta("[none]");
    const notesPath = ".arc/active/notes-dependent.md";
    const result = await runCurrentWuReconcileSessionProbe({
      index: buildLifecycleIndexFromMetas([{ path: META_PATH, content }]),
      queryDisposition: async () => ({ status: "absent" }),
      enumerateTransitionRecords: async () => ({ status: "valid", groups: [{
        origin: "retired", records: [LineageRecordSchema.parse({
          schemaVersion: 2, origin: { name: "retired" }, kind: "rename",
          successors: [{ name: "successor" }], incoming: [],
        })],
      }] }),
      listArtifactPaths: async () => [META_PATH, notesPath],
      readFile: async (path) => path === META_PATH ? content : "The retired remains relevant context.\n",
    }, { slug: "dependent", metaPath: META_PATH, checkoutPath: "/repo" });
    expect(result).toMatchObject({ status: "clean", recommendedAction: "skip", recommendedCommand: null, recommendedPromptText: "",
      advisories: [expect.objectContaining({ path: notesPath, subject: "retired" })] });
    expect(result).not.toHaveProperty("actions");
  });

  it("keeps a clean reconcile silent", async () => {
    const result = await runCurrentWuReconcileSessionProbe({
      index: buildLifecycleIndexFromMetas([{ path: META_PATH, content: meta("[none]") }]),
      queryDisposition: () => Promise.resolve({ status: "absent" }),
      readFile: () => Promise.resolve(meta("[none]")),
    }, { slug: "dependent", metaPath: META_PATH, checkoutPath: "/repo" });

    expect(result).toMatchObject({
      status: "clean",
      recommendedAction: "skip",
      recommendedCommand: null,
      recommendedPromptText: "",
    });
    expect(result).not.toHaveProperty("actions");
  });
});
