/** recovery for admitted local reviews after the standard source list reads empty */
import { mkdir, readFile, rename, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  handleReviewLocalAttest, handleReviewLocalCancel, handleReviewLocalResume, handleReviewStatus,
} from "../../src/handlers/review.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import * as frameworkVersion from "../../src/lib/version.js";
import { readConfigSettings } from "../../src/lib/config/status-reader.js";
import { hostedGhRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import { resolveReviewStatus } from "../../src/scripts/review-gate/status.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { reviewInFlight } from "../fixtures/review-response-policy.js";
import { fakeReviewStatusHost } from "../fixtures/review-status-host.js";
import {
  approveLocalFix, candidate, config, errand, name, ready, recordLocalFinding, repository, verifyConfigChange,
} from "../fixtures/standard-review-sources.js";
import { runHandlerAt } from "../helpers/handler.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { timeLimit } from "../helpers/time-limit.js";

useInRepoStoreForEach();
afterEach(() => {
  vi.restoreAllMocks();
});

type Candidate = Awaited<ReturnType<typeof candidate>>;
type Errand = Awaited<ReturnType<typeof errand>>;
type Prepared = ReturnType<typeof ready>["payload"];
const local = ["delegated-agent"];
const pullRequest = 42;
const readWarning = "Unable to read arc-config.yml:";
const cases = ["an unreadable configuration", "a different CLI version"] as const;
type Admission = typeof cases[number];

async function localCommand(
  fixture: Candidate | Errand,
  handler: typeof handleReviewLocalAttest | typeof handleReviewLocalCancel | typeof handleReviewLocalResume,
  request: unknown,
) {
  const result = await runHandlerAt(fixture.root, () =>
    handler("-", { readText: async () => JSON.stringify(request) }, undefined, { exec: fixture.exec }));
  return { ...result, envelope: JSON.parse(result.stdout) as unknown };
}

function operation({ operationId }: Prepared) {
  return { schemaVersion: 1, operationId };
}

async function cancel(fixture: Candidate | Errand, prepared: Prepared) {
  expect(await localCommand(fixture, handleReviewLocalCancel, operation(prepared))).toMatchObject({
    exitCode: 0, envelope: { state: "cancelled", nextAction: "rerun-review", payload: { operationId: prepared.operationId } },
  });
  expect(await localCommand(fixture, handleReviewLocalResume, operation(prepared))).toMatchObject({
    exitCode: 0, envelope: { state: "terminal-operation", payload: { operationId: prepared.operationId } },
  });
}

async function expectPendingReview(fixture: Candidate, prepared: Prepared) {
  expect(await fixture.prePublication()).toMatchObject({
    exitCode: 1,
    envelope: {
      error: { code: "review-in-progress", message: expect.stringContaining(prepared.operationId) },
      remedy: { argv: ["arc", "review", "local", "resume", "-"], stdin: operation(prepared) },
    },
  });
}

async function withUnreadableConfig<T>(fixture: Candidate | Errand, action: () => Promise<T>): Promise<T> {
  const { root, git } = fixture;
  const path = join(root, config);
  const saved = join(await git("rev-parse", "--absolute-git-dir"), "unreadable-config.yml");
  expect(await readFile(path, "utf8")).toContain("review.standard_sources: []");
  // use a directory to force a read error even when the runner has elevated permissions
  await rename(path, saved);
  await mkdir(path);
  try {
    expect((await readConfigSettings(root)).warnings).toEqual([expect.stringContaining(readWarning)]);
    return await action();
  } finally {
    await rmdir(path);
    await rename(saved, path);
  }
}

async function admitAtSameHead(fixture: Candidate | Errand, admission: Admission) {
  const head = await fixture.git("rev-parse", "HEAD");
  let prepared: Prepared;
  if (admission === "an unreadable configuration") {
    prepared = await withUnreadableConfig(fixture, async () => ready(await fixture.prepare()).payload);
  } else {
    const currentVersion = frameworkVersion.getFrameworkVersion();
    const version = vi.spyOn(frameworkVersion, "getFrameworkVersion").mockReturnValue("0.0.1");
    prepared = ready(await fixture.prepare()).payload;
    await expectRuntime(fixture.root, prepared.operationId, "0.0.1");
    await fixture.setSources([]);
    version.mockReturnValue(currentVersion);
  }
  expect(await fixture.git("rev-parse", "HEAD")).toBe(head);
  expect(prepared.target.headSha).toBe(head);
  expect(await readFile(join(fixture.root, config), "utf8")).toContain("review.standard_sources: []");
  return prepared;
}

async function expectRuntime(root: string, operationId: string, version: string) {
  const { state } = await reviewInFlight(root).readOperation(operationId);
  expect(state).toMatchObject({ kind: "local-review", attestation: { runtimeIdentity: `arc-cli/${version}` } });
}

async function errandStatus(fixture: Errand, headSha: string) {
  const target = { repository, headRef: fixture.branch, headSha };
  await fixture.git("push", "origin", "main", fixture.branch);
  const baseSha = await fixture.git("rev-parse", "main");
  const host = fakeReviewStatusHost({ ...target, pullRequest, baseSha, open: true });
  const spy = vi.spyOn(hostedGhRunner, "run").mockImplementation(host);
  try {
    const exec: Errand["exec"] = (command, args, options) =>
      command === "gh" ? host(args) : fixture.exec(command, args, options);
    const result = await runHandlerAt(fixture.root, () => handleReviewStatus({ target: JSON.stringify(target) }, undefined, {
      resolve: (root, request) => resolveReviewStatus(request, createReviewStatusPort({ cwd: root, exec })),
    }));
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    return JSON.parse(result.stdout) as unknown;
  } finally {
    spy.mockRestore();
  }
}

it("asks resolve for a local pass on a failed configuration read without reporting the warning", async () => {
  const fixture = await errand([], false);
  await withUnreadableConfig(fixture, async () => {
    const resolved = await fixture.resolve();
    expect(resolved).toMatchObject({ exitCode: 0, envelope: { state: "ready", nextAction: "local-prepare",
      payload: { sourceId: "delegated-agent" },
    } });
    expect(resolved.stdout + resolved.stderr).not.toContain(readWarning);
  });
});

it("prepares a local pass on a failed configuration read without reporting the warning", async () => {
  const fixture = await errand([], false);
  await withUnreadableConfig(fixture, async () => {
    const prepared = await fixture.prepare();
    ready(prepared);
    expect(prepared.stdout + prepared.stderr).not.toContain(readWarning);
  });
});

it("readies the reverified Candidate without a reservation after cancelling the pending pass", async () => {
  const fixture = await candidate(local);
  const prepared = ready(await fixture.prepare()).payload;
  await fixture.setSources([]);
  await fixture.git("commit", "-am", "Turn off standard review");
  await cancel(fixture, prepared);

  const refused = await fixture.prePublication();
  expect(refused).toMatchObject({ exitCode: 1, envelope: {
    error: { code: "candidate-unexplained-delta" },
    remedy: { argv: ["arc", "candidate", "applicability", "resolve", name, "-"] },
  } });
  await verifyConfigChange(fixture, refused.envelope);
  expect(await fixture.prePublication()).toMatchObject({
    exitCode: 0, envelope: { locus: "candidate-publish-ready", reservation: null },
  });
}, timeLimit("derived65685ms"));

it("refuses attestation at a head moved by the config commit and resolves the Errand after cancellation", async () => {
  const fixture = await errand(local);
  const prepared = ready(await fixture.prepare()).payload;
  await fixture.setSources([]);
  await fixture.git("commit", "-am", "Turn off standard review");
  const head = await fixture.git("rev-parse", "HEAD");
  expect(head).not.toBe(prepared.target.headSha);
  expect(await localCommand(fixture, handleReviewLocalAttest, localReviewResult(prepared, "moved-head", []))).toMatchObject({
    exitCode: 0, envelope: { state: "stale-target", nextAction: "prepare-current-target", payload: {
      operationId: prepared.operationId, receiptRecorded: false, attemptedTarget: prepared.target, currentTarget: { headSha: head },
    } },
  });
  await cancel(fixture, prepared);
  expect(await fixture.resolve()).toMatchObject({ exitCode: 0, envelope: { state: "no-op" } });
});

it.each(cases)("keeps pre-publication closed over a pass admitted with %s until it can be attested", async admission => {
  const fixture = await candidate(admission === "an unreadable configuration" ? [] : local, false);
  const prepared = await admitAtSameHead(fixture, admission);
  await expectPendingReview(fixture, prepared);
  const result = localReviewResult(prepared, "same-head", []);

  if (admission === "a different CLI version") {
    expect(await localCommand(fixture, handleReviewLocalAttest, result)).toMatchObject({
      exitCode: 1, envelope: { error: { code: "invalid-input", message: "local review attestation authority mismatch" } },
    });
    const replay = ready(await fixture.prepare()).payload;
    expect(replay).toMatchObject({ operationId: prepared.operationId, target: prepared.target,
      request: prepared.request, sourceDigest: prepared.sourceDigest,
    });
    await expectRuntime(fixture.root, replay.operationId, frameworkVersion.getFrameworkVersion());
    expect(replay.persistedVersion).not.toBe(prepared.persistedVersion);
    expect(await fixture.git("rev-parse", "HEAD")).toBe(prepared.target.headSha);
  } else {
    expect(await localCommand(fixture, handleReviewLocalResume, operation(prepared))).toMatchObject({
      exitCode: 0, envelope: { state: "suspended", payload: {
        operationId: prepared.operationId, currentTarget: prepared.target,
      } },
    });
  }
  expect(await localCommand(fixture, handleReviewLocalAttest, result)).toMatchObject({
    exitCode: 0, envelope: { state: "attested-current", nextAction: "reduce", payload: {
      operationId: prepared.operationId, target: prepared.target, receiptRecorded: true,
    } },
  });
});

it.each(cases)("settles an Errand while a pass admitted with %s still awaits cancellation", async admission => {
  const fixture = await errand(admission === "an unreadable configuration" ? [] : local, false);
  const prepared = await admitAtSameHead(fixture, admission);
  expect(await localCommand(fixture, handleReviewLocalResume, operation(prepared))).toMatchObject({
    exitCode: 0, envelope: { state: "suspended", payload: { operationId: prepared.operationId, currentTarget: prepared.target } },
  });
  expect(await fixture.resolve()).toMatchObject({ exitCode: 0, envelope: { state: "no-op" } });
  expect(await errandStatus(fixture, prepared.target.headSha)).toMatchObject({
    routedObligation: { state: "settled", detail: "Standard review is off because review.standard_sources is empty." },
  });
  await cancel(fixture, prepared);
});

it("keeps pre-publication closed through approval of a findings response until the response is performed", async () => {
  const fixture = await candidate(local, false);
  const { root, git } = fixture;
  const prepared = ready(await fixture.prepare());
  const source = await recordLocalFinding(root, prepared);
  await fixture.setSources([]);
  const pending = {
    exitCode: 0, envelope: { locus: "candidate-fix-pending", nextAction: {
      kind: "continue-pre-publication-review", command: "arc review respond -",
      responseOperationId: prepared.payload.operationId, responseSource: source,
    } },
  };
  expect(await fixture.prePublication()).toMatchObject(pending);
  const approved = await approveLocalFix(root, source);
  expect(await inProcessReview.respond(root, approved)).toMatchObject({ state: "ready-to-fix" });
  expect(await fixture.prePublication()).toMatchObject(pending);

  await writeFile(join(root, "source.ts"), "export const value = 2;\n");
  await git("commit", "-am", "Apply approved fix");
  expect(await inProcessReview.respond(root, { ...approved, verifiedFix: {
    applicability: "focused", verificationEvidenceRefs: ["test://fixed"],
  } })).toMatchObject({ state: "candidate-advanced" });
  await git("commit", "-m", "Record verified response");
  expect(await readFile(join(root, config), "utf8")).toContain("review.standard_sources: []");
  expect(await fixture.prePublication()).toMatchObject({
    exitCode: 0, envelope: { locus: "candidate-convergence-verification-pending", policy: null, reservation: null,
      nextAction: { kind: "run-convergence-verification" },
    },
  });
  const converged = await runHandlerAt(root, () => handleAttest(name, {
    scope: "focused", verificationEvidenceRef: "test://convergence-verified", json: true,
  }));
  expect(converged.exitCode, converged.stdout + converged.stderr).toBe(0);
  expect(await fixture.prePublication()).toMatchObject({
    exitCode: 0, envelope: { locus: "candidate-publish-ready", reservation: null },
  });
}, timeLimit("derived65685ms"));
