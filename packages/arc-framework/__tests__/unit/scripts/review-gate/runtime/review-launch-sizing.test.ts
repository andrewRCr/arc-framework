import { expect, it, vi } from "vitest";
import { readConfigSettings, type ReaderResult } from "../../../../../src/lib/config/status-reader.js";
import type { GitExec } from "../../../../../src/lib/git/exec.js";
import type { ReviewDifferenceInput } from "../../../../../src/lib/git/review-read-input.js";
import { OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { createReviewTarget } from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import type { ReviewLaunchRequest } from "../../../../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { readCommittedReviewDifference } from "../../../../../src/scripts/review-gate/runtime/local-ordered-read.js";
import { recordReviewLaunch } from "../../../../../src/scripts/review-gate/runtime/review-launch-command.js";
import { observeReviewLaunchTarget } from "../../../../../src/scripts/review-gate/runtime/review-launch-sizing.js";
import { createReferenceFixture } from "../../../../helpers/store/reference-fixture.js";

vi.mock("../../../../../src/lib/config/status-reader.js", { spy: true });
vi.mock("../../../../../src/scripts/review-gate/runtime/local-ordered-read.js", { spy: true });
vi.mock("../../../../../src/scripts/review-gate/runtime/review-launch-sizing.js", { spy: true });

it("requires renewed sizing and scope when only the conflicted paths change", async () => {
  const { store } = createReferenceFixture();
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: "repo", baseRef: "main", headSha: "1".repeat(40), headTree: "2".repeat(40),
    diffBaseSha: "3".repeat(40), diffBaseTree: "4".repeat(40) });
  const basis = { kind: "errand", branch: "topic",
    owner: OwnerIdentitySchema.parse({ type: "work-item", name: "example", uid: "123e4567-e89b-42d3-a456-426614174099" }) } as const;
  const difference: ReviewDifferenceInput = {
    commits: ["5".repeat(40), target.headSha], trees: ["6".repeat(40), "7".repeat(40)], conflictedPaths: ["report.ts"],
  };
  vi.mocked(observeReviewLaunchTarget).mockResolvedValue({
    source: { basis, observed: [] }, target, baseTipSha: target.diffBaseSha, confirmHead: async () => {},
  });
  vi.mocked(readCommittedReviewDifference).mockResolvedValue(difference);
  vi.mocked(readConfigSettings).mockResolvedValue({
    settings: { "changeset.advisory_threshold_lines": "0", "changeset.advisory_threshold_files": "0",
      "review.standard_sources": "[]" } as ReaderResult["settings"],
    defaultsApplied: [], warnings: [],
  });
  const sizedAt = { basis, repositoryId: target.repositoryId, headSha: target.headSha, reviewDifference: difference };
  const request: ReviewLaunchRequest = { schemaVersion: 1, purpose: "follow-up", marks: [], scope: "chunked", sizedAt };
  const options = { cwd: "/fixture", exec: vi.fn<GitExec>().mockResolvedValue({ stdout: "", stderr: "" }), store };
  await expect(recordReviewLaunch({ ...request, sizedAt: {
    ...sizedAt, reviewDifference: { ...difference, conflictedPaths: [] },
  } }, options)).rejects.toThrow(/changeset resolve again and select its current scope/iu);
  await expect(recordReviewLaunch(request, options)).resolves.toMatchObject({ state: "no-reads" });
});
