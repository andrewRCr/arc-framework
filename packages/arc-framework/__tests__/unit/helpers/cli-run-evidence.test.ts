/** the measured handoff check refuses an envelope missing a probe the seeded identity produces */
import { expect, it } from "vitest";
import { requireBranchEvidence } from "../../helpers/store/cli-run-evidence.js";

const exact = { state: "clean", remoteEvidence: "exact" };
const handoff = {
  mode: "session-handoff",
  worktree: { ok: true, value: exact },
  head: { ok: true, value: { sha: "0".repeat(40) } },
  pushability: { ok: true, value: { pushable: true } },
  inboxState: { ok: true, value: { entries: 0 } },
};

function run(envelope: Record<string, unknown>) {
  return { stdout: JSON.stringify(envelope), stderr: "", wallMs: 0, gitStarts: [], events: [] };
}

it("accepts a handoff envelope with every seeded probe", () => {
  expect(() => { requireBranchEvidence(run(handoff), "session-handoff"); }).not.toThrow();
});

it.each(["head", "pushability", "inboxState", "worktree"])("refuses a handoff envelope without its %s probe", probe => {
  const envelope = Object.fromEntries(Object.entries(handoff).filter(([name]) => name !== probe));
  expect(() => { requireBranchEvidence(run(envelope), "session-handoff"); })
    .toThrow(`session-handoff branch comparison must publish a successful ${probe} slot`);
});
