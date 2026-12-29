/** a review or landing result reads first as a short text, built once from its state and continuation */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readCommandResult, writeCommandResult } from "../../../src/handlers/command-result-reading.js";
import { runWithResultOutput } from "../../../src/lib/result-output-scope.js";
import { spineRemedy } from "../../../src/scripts/integration/spine-refusal.js";
import { reviewContinuation } from "../../../src/scripts/review-gate/core/review-continuation.js";
import { stopAcceptance } from "../../../src/scripts/review-gate/core/review-stop-continuation.js";

const handle = `checkpoint-v1:${"a".repeat(40)}:sha256:${"b".repeat(64)}`;

describe("a result's reading", () => {
  it("states a continued result and runs its continuation with the carried input inline", () => {
    const continuation = reviewContinuation({ invariant: "The local read by delegated-agent is next.",
      correction: "Prepare the local read", argv: ["arc", "review", "local", "prepare", "-"], stdin: { schemaVersion: 1 },
      supply: [{ path: ["evaluatorIdentity"], detail: "The identity of the evaluator the caller launches for the read." }] });

    expect(readCommandResult({ schemaVersion: 1, mode: "review-resolve", state: "ready", nextAction: "local-prepare",
      continuation })).toEqual({ stream: "stdout", text: [
      "ready: The local read by delegated-agent is next.",
      "Next: local-prepare",
      "Add before running:",
      "  evaluatorIdentity: The identity of the evaluator the caller launches for the read.",
      `Run: printf '%s\\n' '{"schemaVersion":1}' | arc review local prepare -`,
    ].join("\n") });
  });

  it("says a continuation waits on the Owner, names what the Owner decides, and carries the ask's reference", () => {
    const continuation = stopAcceptance("arc-review-stop-offer:v1:offered");
    const { text, stream } = readCommandResult({ schemaVersion: 1, mode: "review-stop", state: "offered",
      nextAction: "obtain-owner-acceptance", continuation });

    expect(stream).toBe("stdout");
    expect(text.split("\n")).toEqual([
      "offered: The stop is offered for the Owner's acceptance.",
      "Next: obtain-owner-acceptance",
      "Waits on the Owner, who decides:",
      "  judgment.covers: What the Owner accepts the stop as covering, in the Owner's words.",
      "  judgment.reason: Why the Owner accepts it, in the Owner's words.",
      `Run: printf '%s\\n' '${JSON.stringify(continuation.stdin)}' | arc review stop -`,
      `Reference arc-review-stop-offer:v1:offered: ${continuation.reference?.lifetime ?? ""}`,
    ]);
  });

  it("puts a reference the command line carries in its argv", () => {
    const continuation = reviewContinuation({ invariant: "The head is ready to merge.", correction: "With the Owner's approval, merge it",
      argv: ["arc", "integrate", "merge", "unit", "--checkpoint", handle],
      reference: { value: handle, lifetime: "It binds the checkpoint's base, head and review facts." } });

    expect(readCommandResult({ schemaVersion: 1, mode: "integrate-checkpoint", state: "ready", nextAction: "request-approval",
      continuation }).text.split("\n")).toEqual([
      "ready: The head is ready to merge.",
      "Next: request-approval",
      "Remedy: With the Owner's approval, merge it.",
      `Run: arc integrate merge unit --checkpoint ${handle}`,
      `Reference ${handle}: It binds the checkpoint's base, head and review facts.`,
    ]);
  });

  it("prints a refusal's message, code and remedy on stderr", () => {
    const remedy = spineRemedy("The request must parse.", "Correct the request and retry", ["arc", "review", "reduce", "-"], {});

    expect(readCommandResult({ schemaVersion: 1, mode: "review-reduce", diagnostics: [],
      error: { code: "invalid-input", message: "Expected an object." }, remedy })).toEqual({ stream: "stderr", text: [
      "refused invalid-input: Expected an object.",
      "Remedy: Correct the request and retry.",
      `Run: printf '%s\\n' '{}' | arc review reduce -`,
    ].join("\n") });
  });

  it("names the review owed before retrying the opening command", () => {
    const detail = "Review closure remains open.";
    const argv = ["arc", "review", "change-request", "open", "--head-ref", "topic"];
    const remedy = spineRemedy(detail, "Run arc review local prepare before retrying.", argv);

    expect(readCommandResult({ state: "closure-open", nextAction: "finish-review", remedy })).toEqual({
      stream: "stderr", text: [
        "closure-open: Review closure remains open.",
        "Next: finish-review",
        "Remedy: Run arc review local prepare before retrying.",
        "Run: arc review change-request open --head-ref topic",
      ].join("\n"),
    });
  });

  it("keeps the steps a continuation needs before its command", () => {
    const continuation = reviewContinuation({ invariant: "The fix must be verified.",
      correction: "Commit the fix, check it, then submit the verified fix", argv: ["arc", "review", "respond", "-"], stdin: {} });

    expect(readCommandResult({ state: "fix-approved", continuation }).text.split("\n")).toEqual([
      "fix-approved: The fix must be verified.",
      "Remedy: Commit the fix, check it, then submit the verified fix.",
      `Run: printf '%s\\n' '{}' | arc review respond -`,
    ]);
  });

  it("prints a stop with its detail and remedy on stderr", () => {
    const remedy = spineRemedy("The reserved hosted review is still owed.", "Request it", ["arc", "review", "hosted", "request", "-"],
      { schemaVersion: 1 });

    expect(readCommandResult({ schemaVersion: 1, mode: "integrate-checkpoint", workUnit: "unit", state: "blocked", nextAction: "stop",
      reason: "hosted-reservation-pending", detail: "The hosted review by codex is pending.", remedy })).toEqual({
      stream: "stderr", text: [
        "blocked: The hosted review by codex is pending.",
        "Next: stop",
        `Run: printf '%s\\n' '{"schemaVersion":1}' | arc review hosted request -`,
      ].join("\n") });
  });

  it("reads a remedy or a terminal explanation carried as the continuation's kind", () => {
    const remedy = spineRemedy("The exact request remains retryable.", "Retry the exact request", ["arc", "errand", "merge", "x", "-"]);
    const retried = readCommandResult({ state: "operation-failed", nextAction: "retry", detail: "The provider was unavailable.",
      diagnostics: [{ code: "provider-unavailable", message: "The provider timed out." }],
      continuation: { kind: "remedy", remedy } });
    const stopped = readCommandResult({ state: "operation-failed", nextAction: "stop", detail: "The lock moved.",
      continuation: { kind: "terminal-explanation", terminalExplanation: "Recompose the request and obtain fresh approval." } });

    expect(retried).toEqual({ stream: "stderr", text: ["operation-failed: The provider was unavailable.",
      "provider-unavailable: The provider timed out.", "Next: retry", "Run: arc errand merge x -"].join("\n") });
    expect(stopped).toEqual({ stream: "stderr", text: ["operation-failed: The lock moved.", "Next: stop",
      "Explanation: Recompose the request and obtain fresh approval."].join("\n") });
  });

  it("names the retry a result carries after its continuation", () => {
    const push = reviewContinuation({ invariant: "The head is not on the remote.", correction: "Push it",
      argv: ["git", "push", "origin", "HEAD:refs/heads/x"] });
    const retry = spineRemedy("Once it is pushed, the verb opens its request.", "Run the verb again",
      ["arc", "review", "change-request", "open", "--head-ref", "x"]);

    expect(readCommandResult({ state: "push-required", nextAction: "push", continuation: push, retry }).text.split("\n")).toEqual([
      "push-required: The head is not on the remote.", "Next: push", "Run: git push origin HEAD:refs/heads/x",
      "Then run: arc review change-request open --head-ref x",
    ]);
  });

  it("ends a terminal result in one line and keeps an ordinary one that names no command to its next action", () => {
    expect(readCommandResult({ state: "settled", nextAction: "none" })).toEqual({ stream: "stdout",
      text: "settled: Nothing is left to run.\nNext: none" });
    expect(readCommandResult({ state: "settled", nextAction: "continue-review" })).toEqual({ stream: "stdout",
      text: "settled\nNext: continue-review" });
  });

  it("names the read handed off by a recorded launch", () => {
    const launch = { mode: "review-launch", state: "recorded",
      payload: { launch: { criteriaRead: { baseTipSha: "a".repeat(40), diffBaseSha: "b".repeat(40) } } } };
    const reading = readCommandResult({ ...launch, nextAction: "none" });
    expect.soft(reading).toMatchObject({ stream: "stdout", text: expect.stringContaining("criteria read") });
    expect(reading.text).not.toMatch(/Nothing is left to run|Next: none/u);
  });

  it("adds the facts only the command's own result carries", () => {
    expect(readCommandResult({ state: "merged", nextAction: "complete" }, result => [`Merged as ${String(result.state)}.`]))
      .toEqual({ stream: "stdout", text: "merged: Nothing is left to run.\nMerged as merged.\nNext: complete" });
  });
});

describe("a result's output", () => {
  const written = { stdout: [] as string[], stderr: [] as string[] };
  afterEach(() => { vi.restoreAllMocks(); written.stdout = []; written.stderr = []; });
  const capture = () => {
    vi.spyOn(process.stdout, "write").mockImplementation((text) => { written.stdout.push(String(text)); return true; });
    vi.spyOn(process.stderr, "write").mockImplementation((text) => { written.stderr.push(String(text)); return true; });
  };
  const refusal = `${JSON.stringify({ schemaVersion: 1, mode: "review-reduce", diagnostics: [],
    error: { code: "invalid-input", message: "Expected an object." } })}\n`;

  it("prints the JSON result unchanged on stdout in the JSON mode, a refusal included", () => {
    capture();
    runWithResultOutput("json", () => { writeCommandResult(refusal); });

    expect(written).toEqual({ stdout: [refusal], stderr: [] });
  });

  it("prints the reading on the result's own stream in the reading mode", () => {
    capture();
    runWithResultOutput("reading", () => {
      writeCommandResult(refusal);
      writeCommandResult(`${JSON.stringify({ state: "settled", nextAction: "none" })}\n`);
    });

    expect(written).toEqual({ stdout: ["settled: Nothing is left to run.\nNext: none\n"],
      stderr: ["refused invalid-input: Expected an object.\n"] });
  });

  it("prints the JSON result outside a command's output scope", () => {
    capture();
    writeCommandResult(refusal);

    expect(written).toEqual({ stdout: [refusal], stderr: [] });
  });
});
