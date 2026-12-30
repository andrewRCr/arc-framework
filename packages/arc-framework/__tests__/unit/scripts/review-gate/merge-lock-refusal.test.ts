/** what a refused merge lock shows, and what a merge says where the lock may still be off */
import { describe, expect, it } from "vitest";
import { MergeLockBlockedReasonSchema } from "../../../../src/scripts/review-gate/merge-lock-command-envelope.js";
import {
  describeLockLeftOff, describeLockRefusal, lockAgainRemedy, lockIsOutOfReach, lockRefusalChange,
} from "../../../../src/scripts/review-gate/merge-lock-refusal.js";
import { MergeLockTransitionRequestSchema } from "../../../../src/scripts/review-gate/merge-lock.js";

const refused = (...codes: string[]) => codes.map(code => ({ code, message: `It answered ${code}.` }));

describe("what a refused lock shows has changed", () => {
  const changes: Record<string, "head" | "target"> = { "stale-head": "head", "repository-mismatch": "target", "pull-request-mismatch": "target" };

  it.each(MergeLockBlockedReasonSchema.options)("reads %s as a change or a failure", reason => {
    expect(lockRefusalChange(refused(reason))).toBe(changes[reason] ?? null);
  });

  it.each([
    { codes: ["readiness-failed", "vehicle-branch-mismatch"], change: "target" },
    { codes: ["readiness-failed", "stale-head"], change: "head" },
    { codes: ["transition-failed", "release-not-reverted"], change: "head" },
    { codes: ["readiness-failed", "missing-completion-notes"], change: null },
    { codes: ["readiness-failed", "errand-branch-mismatch"], change: null },
    { codes: [], change: null },
  ])("reads $codes, wherever the change is named", ({ codes, change }) => {
    expect(lockRefusalChange(refused(...codes))).toBe(change);
  });
});

it.each(MergeLockBlockedReasonSchema.options)("tells whether %s leaves a lock no retry can put back", reason => {
  expect(lockIsOutOfReach(refused(reason))).toBe(["pull-request-closed", "repository-mismatch", "pull-request-mismatch"].includes(reason));
});

describe("what a lock left off says", () => {
  it("repeats the lock's own words", () => {
    expect(describeLockRefusal(refused("readiness-failed", "missing-completion-notes")))
      .toBe("It answered readiness-failed. It answered missing-completion-notes.");
    expect(describeLockRefusal()).toBe("The merge lock was refused.");
  });

  it("opens with the pull request, then says why and what came before", () => {
    expect(describeLockLeftOff({ failure: "The host timed out.", followed: "A review is required." })).toBe(
      "The pull request may still be unlocked. Locking it again failed: The host timed out. What stopped the merge before that: A review is required.");
  });

  it("runs the lock's command on the exact request, and names the merge to run after it", () => {
    const request = MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
      target: { repository: "owner/repo", pullRequest: 42, headSha: "a".repeat(40) },
      vehicle: { kind: "work-unit", slug: "example", archiveCadence: "manual" } });
    expect(lockAgainRemedy(request, ["arc", "integrate", "merge", "example"])).toEqual({
      invariant: "The pull request may still be unlocked.", argv: ["arc", "merge", "lock", "hold", "-"], stdin: request,
      text: "The pull request may still be unlocked. Lock it again with the carried stdin request: `arc merge lock hold -`. "
        + "Then run `arc integrate merge example`, even if the lock is refused." });
  });

  it("names a merge that reads its request with that request piped in, quoted for a shell", () => {
    const request = MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
      target: { repository: "owner/repo", pullRequest: 42, headSha: "a".repeat(40) }, vehicle: { kind: "errand", slug: "example" } });
    expect(lockAgainRemedy(request, ["arc", "errand", "merge", "example", "-", "--json"], { note: "It's $HOME", count: 1 })).toEqual({
      invariant: "The pull request may still be unlocked.", argv: ["arc", "merge", "lock", "hold", "-"], stdin: request,
      text: "The pull request may still be unlocked. Lock it again with the carried stdin request: `arc merge lock hold -`. "
        + `Then run \`printf '%s\\n' '{"note":"It'"'"'s $HOME","count":1}' | arc errand merge example - --json\`, even if the lock is refused.` });
  });
});
