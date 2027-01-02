/** how what the host shows for a branch is told from the request its run publishes to */
import { describe, expect, it } from "vitest";
import { describeOther } from "../../../../../src/scripts/review-gate/runtime/publish-act.js";
import type { ChangeRequestCandidate, ChangeRequestResolveResult } from "../../../../../src/scripts/review-gate/change-request.js";

const HEAD = "a".repeat(40), target = { repository: "owner/repo", base: "main", head: HEAD };
const pull = (number: number, changes: Partial<ChangeRequestCandidate> = {}): ChangeRequestCandidate =>
  ({ number, url: `https://github.com/owner/repo/pull/${number}`, state: "OPEN", baseRefName: "main", headRefName: "fix/it", headRefOid: HEAD, ...changes });
const lookup = (changes: object) => ({ schemaVersion: 1, mode: "review-change-request-resolve", targetRef: { repository: "owner/repo", headRef: "fix/it", headSha: HEAD }, ...changes }) as ChangeRequestResolveResult;
const open = lookup({ state: "open", nextAction: "reuse-change-request", candidate: pull(42) }), none = lookup({ state: "none", nextAction: "create-change-request" });
const lagging = lookup({ state: "ambiguous", nextAction: "stop", candidates: [pull(42, { headRefOid: "b".repeat(40) })], headAhead: true });

describe("what the host shows for a run's branch", () => {
  it("is the run's own where its grant names that number, or none yet", () => {
    for (const [resolution, named] of [[open, 42], [open, null], [none, null], [lagging, 42], [lagging, null]] as const) expect(describeOther({ resolution, others: [] }, named, target)).toBeNull();
  });

  it("is another one under any other number, also while the host lags behind the head, and where it shows none any more", () => {
    for (const resolution of [open, lagging]) expect(describeOther({ resolution, others: [] }, 41, target)).toBe("The grant names pull request #41, and the host shows #42 (https://github.com/owner/repo/pull/42) for fix/it.");
    expect(describeOther({ resolution: none, others: [] }, 41, target)).toBe("The grant names pull request #41, and the host shows none for fix/it into main.");
  });

  it("says nothing of a number where the host gave no answer about one", () => {
    expect(describeOther({ resolution: lookup({ state: "blocked", nextAction: "stop", reason: "host-failure", detail: "HTTP 503" }), others: [] }, 41, target)).toBeNull();
  });

  it.each([["OPEN", "can publish once it goes into another branch"], ["CLOSED", "needs a branch of another name"], ["MERGED", "needs a branch of another name"]] as const)(
    "is never another repository's %s one, and names the way on that one leaves", (state, wayOn) => {
      const said = describeOther({ resolution: open, others: [pull(7, { state })] }, 42, target);
      expect(said).toContain("Pull request #7 (https://github.com/owner/repo/pull/7) is from a branch of another repository");
      expect(said).toContain(wayOn);
    });
});
