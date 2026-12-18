/** the measured handoff check refuses an envelope whose probes are not all present and successful */
import { expect, it } from "vitest";
import { requireBranchEvidence } from "../../helpers/store/cli-run-evidence.js";

const probed = { ok: true, value: {} };
const probes = {
  derivedLocusState: probed, handoffLocus: probed, dirty: probed,
  worktree: { ok: true, value: { state: "clean", remoteEvidence: "exact" } },
  user: probed, syncInterlock: probed, active: probed, head: probed, pushability: probed, restateCandidates: probed,
  releaseRouting: probed, inboxState: probed, pathSet: probed,
};
const handoff = {
  mode: "session-handoff", identity: {}, locusGuidance: {}, branch: "main", ...probes, recommendedSummaryLine: null,
};

function run(envelope: Record<string, unknown>) {
  return { stdout: JSON.stringify(envelope), stderr: "", wallMs: 0, gitStarts: [], events: [] };
}

it("accepts a handoff envelope with every probe successful", () => {
  expect(() => { requireBranchEvidence(run(handoff), "session-handoff"); }).not.toThrow();
});

const unusable = { "no": undefined, "a null": null, "an unmarked": { value: {} }, "a failed": { ok: false, error: {} } };
const cases = Object.keys(probes).flatMap(probe =>
  Object.entries(unusable).map(([form, slot]) => [form, probe, slot] as const));

it.each(cases)("refuses a handoff envelope with %s %s probe", (_form, probe, slot) => {
  expect(() => { requireBranchEvidence(run({ ...handoff, [probe]: slot }), "session-handoff"); })
    .toThrow(new RegExp(`session-handoff branch comparison .*\\b${probe}\\b`, "u"));
});
