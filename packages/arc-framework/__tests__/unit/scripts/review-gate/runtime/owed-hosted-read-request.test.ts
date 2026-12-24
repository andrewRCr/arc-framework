/** the hosted request that runs a singleton's read owed on its pull request, as a follow-up of the launch that owes it */
import { describe, expect, it } from "vitest";
import { composeOwedHostedReadRequest } from "../../../../../src/scripts/review-gate/runtime/owed-hosted-read-request.js";

const headSha = "c".repeat(40);
const target = { repository: "owner/repo", pullRequest: 42, headSha };
const owed = { launchId: "5f0c2b8e-3c55-4f43-9a52-2c8f5a0b7d11", headSha, sources: ["codex-pr", "coderabbit-pr"] };
const launch = { schemaVersion: 1, purpose: "follow-up", marks: [] };

describe("the request for a read owed on the pull request", () => {
  it("requests the first listed source at the owing launch's head, recording the read as its follow-up", () => {
    expect(composeOwedHostedReadRequest(owed, { target }))
      .toEqual({ schemaVersion: 1, target, provider: "codex-pr", coverage: "complete", launch });
  });

  it("keeps what the caller's own request carries", () => {
    const invocation = { mode: "force" as const, sourceId: "coderabbit-pr" };
    expect(composeOwedHostedReadRequest(owed, { schemaVersion: 1, target, provider: "coderabbit-pr", coverage: "complete",
      invocation })).toEqual({ schemaVersion: 1, target, provider: "coderabbit-pr", coverage: "complete", invocation, launch });
  });

  it("composes nothing where the follow-up would not record the owed read", () => {
    expect(composeOwedHostedReadRequest(undefined, { target })).toBeUndefined();
    expect(composeOwedHostedReadRequest(owed, { target: { ...target, headSha: "d".repeat(40) } })).toBeUndefined();
    expect(composeOwedHostedReadRequest({ ...owed, sources: ["codex-pr"] }, { target, provider: "coderabbit-pr" }))
      .toBeUndefined();
    expect(composeOwedHostedReadRequest(owed, { target, coverage: "incremental" })).toBeUndefined();
    expect(composeOwedHostedReadRequest({ ...owed, sources: ["delegated-agent"] }, { target })).toBeUndefined();
    expect(composeOwedHostedReadRequest({ decisionKey: `sha256:${"e".repeat(64)}`, headSha, sources: ["codex-pr"] },
      { target })).toBeUndefined();
  });
});
