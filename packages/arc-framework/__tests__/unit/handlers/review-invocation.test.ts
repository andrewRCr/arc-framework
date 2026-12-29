/** Public review handlers retain the caller's operational authority. */
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { createLifecycleHarness } from "../../helpers/store/lifecycle-harness.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";
import { handleReviewPrePublication } from "../../../src/handlers/review.js";
import { ReviewCommandErrorEnvelopeSchema } from "../../../src/scripts/review-gate/core/review-command-envelope.js";

// windows takes only a native absolute path as a checkout root
const unavailableRoot = resolve(tmpdir(), "arc-review-invocation-unavailable");

it("preserves the supplied Store's refusal and checks delivery intent after repair", async () => {
  const harness = createLifecycleHarness();
  const meta = await harness.seedMeta("example");
  const { exec } = scriptGitExec([{ match: ["replace", "--list", "--format=short"], responses: [{ stdout: "" }] }]);
  const read = async () => {
    const output: string[] = [];
    await handleReviewPrePublication("example", {}, {
      resolveRoot: () => unavailableRoot, readRootGitHead: async () => "a".repeat(40),
      write: text => { output.push(text); }, setExitCode: () => {},
    }, undefined, { exec, store: harness.store, workItem: meta.reference.owner });
    return ReviewCommandErrorEnvelopeSchema.parse(JSON.parse(output.join("")));
  };
  harness.store.state.corrupt = true;
  expect((await read()).error.message).toMatch(/structurally corrupt.*Rebuild the namespace index/u);
  harness.store.state.corrupt = false;
  expect((await read()).error.message).toContain("delivery intent is unavailable");
});
