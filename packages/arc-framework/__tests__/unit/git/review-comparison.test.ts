import { expect, it } from "vitest";

import {
  compareReviewToHead,
  type ReviewComparisonOptions,
} from "../../../src/lib/git/review-comparison.js";
import { resolveArcPath } from "../../../src/lib/layout/index.js";
import {
  type GitExecScriptEntry,
  type RawGitExecScriptEntry,
  scriptGitExec,
  scriptRawGitExec,
} from "../../helpers/git-exec-fake.js";

const diffBaseSha = "1".repeat(40);
const headSha = "2".repeat(40);
const baseTipSha = "3".repeat(40);
const currentHeadSha = "4".repeat(40);
const tree = "5".repeat(40);
const commitRows = [diffBaseSha, headSha, baseTipSha, currentHeadSha].map((sha) => `${sha} commit 200`);
const verified = { stdout: commitRows.join("\n") };
const missing = (index: number) => ({
  stdout: commitRows.map((row, rowIndex) => index === rowIndex ? `${row.slice(0, 40)} missing` : row).join("\n"),
});
const writeTree = ["merge-tree", "--write-tree", baseTipSha, baseTipSha];
const explicitBase = ["merge-tree", "--write-tree", "--merge-base", baseTipSha, baseTipSha, baseTipSha];
const supportedCanary = { stdout: tree };

function comparison(
  plain: GitExecScriptEntry[] = [],
  raw: RawGitExecScriptEntry[] = [],
): ReviewComparisonOptions {
  const { exec } = scriptGitExec([
    ...plain,
    { match: ["rev-parse", "--is-shallow-repository"], responses: [{ stdout: "false" }] },
    { match: ["cat-file", "--batch-check"], responses: [verified] },
    { match: { prefix: ["merge-base", "--all"] }, responses: [{ stdout: diffBaseSha }] },
    { match: writeTree, responses: [supportedCanary] },
    { match: explicitBase, responses: [supportedCanary] },
  ]);
  const rawExec = scriptRawGitExec([
    ...raw,
    { match: { prefix: ["merge-tree", "--write-tree"] }, responses: [{ stdout: Buffer.from(`${tree}\n`) }] },
  ]).exec;
  return { cwd: "/fixture", startingPoint: { diffBaseSha, headSha }, baseTipSha, currentHeadSha, exec, rawExec };
}

function baseRepair(mergeBaseResult: GitExecScriptEntry["responses"][number]) {
  const reconciledHeadSha = "6".repeat(40);
  const options = comparison([
    { match: ["cat-file", "--batch-check"], responses: [
      verified, { stdout: [...commitRows.slice(0, -1), `${reconciledHeadSha} commit 241`].join("\n") },
    ] },
    { match: ["merge-base", "--all", baseTipSha, currentHeadSha], responses: [mergeBaseResult] },
    { match: ["merge-base", "--all", baseTipSha, reconciledHeadSha], responses: [{ stdout: baseTipSha }] },
  ]);
  return { options, repaired: { ...options, currentHeadSha: reconciledHeadSha } };
}

it("asks for exact commit IDs when an endpoint is a ref name and carries once it is pinned", async () => {
  const options = comparison();
  await expect(compareReviewToHead({ ...options, baseTipSha: "main" })).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "unverified-endpoints",
    detail: expect.stringMatching(/base tip.*exact commit/iu),
    recovery: { kind: "repair", remedy: expect.stringMatching(/observe.*exact commit/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it("asks to fetch an unverified tip commit and carries once it is available", async () => {
  const options = comparison([
    { match: ["cat-file", "--batch-check"], responses: [missing(2), verified] },
  ]);
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "unverified-endpoints",
    detail: expect.stringContaining(baseTipSha),
    recovery: { kind: "repair", remedy: expect.stringMatching(/fetch/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it("asks to confirm the branch base for unrelated histories and carries after repair", async () => {
  const { options, repaired } = baseRepair({ failure: { exitCode: 1 } });
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "base-unrelated",
    detail: expect.stringMatching(/no common ancestor/iu),
    recovery: { kind: "repair", remedy: expect.stringMatching(/confirm.*base.*common ancestor/iu) },
  });
  await expect(compareReviewToHead(repaired)).resolves.toEqual({ kind: "carries" });
});

it("asks for a base merge when there are multiple merge bases and carries after repair", async () => {
  const { options, repaired } = baseRepair({ stdout: `${diffBaseSha}\n${headSha}` });
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "ambiguous-merge-base",
    detail: expect.stringMatching(/more than one best merge base/iu),
    recovery: { kind: "repair", remedy: expect.stringContaining(`git merge ${baseTipSha}`) },
  });
  await expect(compareReviewToHead(repaired)).resolves.toEqual({ kind: "carries" });
});

it("asks to retry when Git cannot establish a merge base and carries on retry", async () => {
  const options = comparison([
    { match: { prefix: ["merge-base", "--all"] }, responses: [
      { failure: { exitCode: 128, stderr: "fatal: could not read commit" } }, { stdout: diffBaseSha },
    ] },
  ]);
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "git-failure",
    detail: expect.stringMatching(/merge base could not be established/iu),
    recovery: { kind: "retry", remedy: expect.stringMatching(/retry/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it("asks to retry when Git fails to compose the current head and carries on retry", async () => {
  const options = comparison([], [{
    match: ["merge-tree", "--write-tree", "--name-only", "-z", "--no-messages", baseTipSha, currentHeadSha],
    responses: [{ failure: { exitCode: 128, stderr: "fatal: unable to read tree" } }, {
      stdout: Buffer.from(`${tree}\0`),
    }],
  }]);
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "git-failure",
    detail: expect.stringMatching(/current head.*unable to read tree/iu),
    recovery: { kind: "retry", remedy: expect.stringMatching(/retry/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it.each([
  ["write-tree", writeTree],
  ["merge-base", explicitBase],
] as const)("asks to upgrade Git without %s and carries after the upgrade", async (feature, match) => {
  const stderr = `error: unknown option \`${feature}'\nusage: git merge-tree <base-tree> <branch1> <branch2>\n`;
  const options = comparison([
    { match, responses: [{ failure: { exitCode: 129, stderr } }, supportedCanary] },
  ]);
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "merge-tree-write-tree-unsupported",
    detail: expect.stringMatching(/Git.*merge-tree.*unavailable/iu),
    recovery: { kind: "repair", remedy: expect.stringMatching(/upgrade Git.*merge-tree --write-tree/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it.each([
  ["timeout", { timedOut: true }],
  ["unconfirmed option failure", { exitCode: 129, stderr: "" }],
] as const)("asks to retry after a capability probe returns %s and carries on retry", async (_problem, failure) => {
  const options = comparison([
    { match: explicitBase, responses: [{ failure }, supportedCanary] },
  ]);
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "git-failure",
    detail: expect.stringMatching(/could not verify.*merge-tree.*capability/iu),
    recovery: { kind: "retry", remedy: expect.stringMatching(/retry/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it("ends the standing look only when the unavailable reviewed commits are confirmed lost", async () => {
  const options = comparison([
    { match: ["cat-file", "--batch-check"], responses: [missing(1), missing(1)] },
  ]);
  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "unverified-endpoints",
    recovery: { kind: "repair", remedy: expect.stringMatching(/fetch/iu) },
  });
  const confirmed = { ...options, confirmedLostStartingPoint: true as const };
  await expect(compareReviewToHead(confirmed)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "starting-point-lost",
    detail: expect.stringContaining(headSha),
    recovery: { kind: "new-starting-point", remedy: expect.stringMatching(/new look.*accepted stop/iu) },
  });
});

it("leaves the starting point standing when verification fails and carries on retry", async () => {
  const options = comparison([
    { match: ["cat-file", "--batch-check"], responses: [{ failure: { timedOut: true } }, verified] },
  ]);
  const confirmed = { ...options, confirmedLostStartingPoint: true as const };
  await expect(compareReviewToHead(confirmed)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "git-failure",
    recovery: { kind: "retry", remedy: expect.stringMatching(/retry/iu) },
  });
  await expect(compareReviewToHead(confirmed)).resolves.toEqual({ kind: "carries" });
});

const roadmap = resolveArcPath({ kind: "project-document", document: "roadmap" });
const cleanPathListing = { stdout: `${roadmap}\0` };

function comparisonWithPathListing(responses: GitExecScriptEntry["responses"]) {
  return comparison([
    { match: { prefix: ["diff", "--name-only"] }, responses },
  ], [{
    match: { prefix: ["diff", "--name-only"] },
    responses: [{ stdout: Buffer.concat([Buffer.from(roadmap), Buffer.from([0xff, 0])]) }],
  }, {
    match: { prefix: ["merge-tree", "--write-tree", "--merge-base"] },
    responses: [{ stdout: Buffer.from(`${"6".repeat(40)}\0`) }],
  }, {
    match: { prefix: ["merge-tree", "--write-tree", "--name-only"] },
    responses: [{ stdout: Buffer.from(`${tree}\0`) }],
  }]);
}

it("asks to retry when Git fails to list changed paths and carries after a valid listing", async () => {
  const options = comparisonWithPathListing([
    { failure: { exitCode: 128, stderr: "fatal: unable to read tree" } },
    cleanPathListing,
  ]);

  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "git-failure",
    detail: expect.stringMatching(/could not list.*changed paths/iu),
    recovery: { kind: "retry", remedy: expect.stringMatching(/retry/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it.each([
  ["an empty listing", ""],
  ["an unterminated listing", roadmap],
  ["a listing with an empty path", `${roadmap}\0\0`],
  ["a listing with an absolute path", `/${roadmap}\0`],
  ["a listing with invalid UTF-8", `${roadmap}\ufffd\0`],
] as const)("asks to retry when the changed path listing is invalid and Git emits %s", async (_problem, stdout) => {
  const options = comparisonWithPathListing([{ stdout }, cleanPathListing]);

  await expect(compareReviewToHead(options)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "git-failure",
    detail: expect.stringMatching(/malformed path listing/iu),
    recovery: { kind: "retry", remedy: expect.stringMatching(/retry/iu) },
  });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});
