/** how the merge act reads the merge command's plan from one checkout, and what its result adds to the text */
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readCommandResult } from "../../../src/handlers/command-result-reading.js";
import { createErrandMergeActReads, errandMergeActFacts } from "../../../src/handlers/errand-merge-act.js";
import type { GitExec } from "../../../src/lib/git/exec.js";
import { SlugSchema } from "../../../src/lib/kernel/schema/slug.js";
import type { ErrandMergeDraft } from "../../../src/scripts/review-gate/runtime/errand-merge-act.js";
import { makeGitProcessError } from "../../helpers/git-exec-fake.js";
import { createReviewHarness } from "../../helpers/store/review-harness.js";

const headSha = "c".repeat(40);
const claimId = "1234567890abcdef1234567890abcdef";
const draft: ErrandMergeDraft = {
  schemaVersion: 1, lane: "reviewed",
  identity: { slug: SlugSchema.parse("example"), claimId, branch: "chore/example", generation: `errand-v1/example/${claimId}` },
  approvedTarget: { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "chore/example", headSha },
};

/** a checkout whose Git answers only what a case gives, and whose base cannot be fetched */
function checkout(answers: Record<string, string>): GitExec {
  return async (command, args) => {
    const answer = Object.entries(answers).find(([start]) => [command, ...args].join(" ").startsWith(start));
    if (answer === undefined) throw makeGitProcessError({ command, args, exitCode: 1 });
    return { stdout: answer[1], stderr: "" };
  };
}

const identified = { "git config --null --get arc.identity": "test-user\0" };
const remote = (repository: string) => ({ "git config --get remote.origin.url": `https://github.com/${repository}.git\n` });

async function readPlan(answers: Record<string, string>) {
  const { store } = createReviewHarness();
  const reads = createErrandMergeActReads({ cwd: resolve("/unavailable"), exec: checkout(answers), store, projectId: async () => "project" },
    { run: async args => { throw new Error(`Unexpected GitHub request: ${args.join(" ")}`); } });
  return reads.readPlan(draft);
}

describe("reading the merge command's plan", () => {
  it("reports a moved target where the pull request is no longer the one the request names", async () => {
    expect(await readPlan({ ...identified, ...remote("owner/other") })).toEqual({ state: "target-moved", headSha,
      detail: expect.stringContaining("repository no longer matches") });
  });

  it("retries where a read behind the plan fails", async () => {
    expect(await readPlan({ ...identified, ...remote("owner/repo") })).toEqual({ state: "retry", reason: "drift-observation-failed",
      baseTipSha: null, detail: expect.stringContaining("exit 1") });
  });

  it("retries where no identity is configured, which the merge command needs", async () => {
    expect(await readPlan(remote("owner/repo"))).toEqual({ state: "retry", reason: "drift-observation-failed", baseTipSha: null,
      detail: "No ARC identity is configured." });
  });
});

describe("the act's text", () => {
  const ask = { state: "act-ready", nextAction: "request-approval" };

  it("shows the host's verdict, and a note only where there is one", () => {
    expect(readCommandResult({ ...ask, verdict: "allowed" }, errandMergeActFacts).text.split("\n")).toEqual(
      ["act-ready", "Host verdict: allowed", "Next: request-approval"]);
    expect(readCommandResult({ ...ask, verdict: "allowed", note: "This head's checks have not reported." }, errandMergeActFacts).text)
      .toContain("Host verdict: allowed\nNote: This head's checks have not reported.\n");
  });

  it("offers the release as a choice with its whole command", () => {
    const release = { argv: ["arc", "merge", "lock", "release", "-"], stdin: { schemaVersion: 1 }, choiceCondition: "If the approver directs it." };
    expect(readCommandResult({ state: "merge-not-ready", nextAction: "stop", detail: "A review is required.", verdict: "held", release },
      errandMergeActFacts)).toEqual({ stream: "stderr", text: ["merge-not-ready: A review is required.", "Host verdict: held",
      "Choice: If the approver directs it.", "Release: printf '%s\\n' '{\"schemaVersion\":1}' | arc merge lock release -", "Next: stop"].join("\n") });
  });

  it("adds nothing to a result that carries none of them", () => {
    expect(errandMergeActFacts({ state: "ready" })).toEqual([]);
  });
});
