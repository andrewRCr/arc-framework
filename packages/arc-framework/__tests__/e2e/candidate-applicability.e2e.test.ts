/** Real-CLI coverage for exact-bound Candidate applicability selection and replay. */

import { mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createRawGitExec, gitExec } from "../../src/lib/io-context.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { writeWorktreeOwnershipMarker } from "../../src/lib/git/worktree-marker.js";
import { createCandidateAttestation, reduceCandidateDurableBaseline, serializeCandidateManagedRecord } from "../../src/lib/work-unit/candidate-attestation.js";
import { readCandidateRecordVersioned } from "../../src/lib/work-unit/candidate-record-store.js";
import { projectGitCandidateApplicability } from "../../src/lib/work-unit/git-candidate-applicability.js";
import { collectCandidateSubjectTarget } from "../helpers/candidate-subject.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { readStoreRecord } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import {
  cleanupTempDir,
  createTempRepo,
  git,
  runArc,
  runArcWithStdin,
} from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const META = makeMetaFixture("example", {
  owner: "test-user",
  branch: "feat/example",
  workClass: "Light",
  priority: "P2",
  taskList: "tasks-example.md",
  lastCompleted: "verification",
  nextAction: "verification complete",
});

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async (root) => cleanupTempDir(root)));
});

// The case commits its meta, task list, and Candidate record as tracked files and stages the selection it writes, which
// only the in-repo store keeps; the store holds them as records, and its case follows.
describe("arc candidate applicability resolve", () => {
  useInRepoStoreForEach();
  it("binds and replays one owned selection, then refuses a foreign active owner", async () => {
    const root = await createTempRepo("arc-candidate-applicability-");
    roots.push(root);
    const initialized = await runArc(["init", "--yes", "--name", "example"], root);
    expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
    await writeFile(join(root, "reviewed.txt"), "base\n", "utf8");
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "install ARC"]);
    const localBase = await git(root, ["rev-parse", "main^{commit}"]);

    await git(root, ["switch", "-c", "feat/example"]);
    await mkdir(join(root, ".arc", "active"), { recursive: true });
    await writeFile(join(root, ".arc", "active", "meta-example.md"), META, "utf8");
    await writeFile(
      join(root, ".arc", "active", "tasks-example.md"),
      "# Task List: Example\n\n- [x] Verification complete\n",
      "utf8",
    );
    await writeFile(join(root, "reviewed.txt"), "feature\n", "utf8");
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "feature implementation"]);
    const attested = await runArc(["attest", "example", "--json"], root);
    expect(attested.exitCode, attested.stderr || attested.stdout).toBe(0);
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "record candidate"]);

    await git(root, ["switch", "main"]);
    await writeFile(join(root, "reviewed.txt"), "base moved\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "move base"]);
    const currentBase = await git(root, ["rev-parse", "HEAD^{commit}"]);
    await git(root, ["switch", "feat/example"]);
    await git(root, ["update-ref", "refs/remotes/origin/main", currentBase]);
    await git(root, ["branch", "-f", "main", localBase]);
    await expect(git(root, ["merge", "--no-ff", currentBase, "-m", "merge base"])).rejects.toThrow();
    await writeFile(join(root, "reviewed.txt"), "base moved and feature\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "--no-edit"]);

    const versioned = await readCandidateRecordVersioned(root, "example");
    if (versioned.record === null || versioned.version === null) throw new Error("missing Candidate record");
    const baseline = reduceCandidateDurableBaseline(versioned.record);
    const currentTarget = await collectCandidateSubjectTarget({
      cwd: root,
      name: "example",
      baseBranch: "main",
      exec: gitExec,
    });
    expect(await git(root, ["rev-parse", "main^{commit}"])).toBe(localBase);
    expect(await git(root, ["rev-parse", "refs/remotes/origin/main^{commit}"])).toBe(currentBase);
    const decision = await projectGitCandidateApplicability({
      request: {
        candidateId: baseline.candidateId,
        baselineTarget: baseline.target,
        currentTarget,
        currentBase,
      },
      exec: createRawGitExec(root),
      observeEndpoints: async () => ({
        candidateHead: await git(root, ["rev-parse", "HEAD^{commit}"]),
        baseHead: await git(root, ["rev-parse", "refs/remotes/origin/main^{commit}"]),
      }),
    });
    expect(decision.state).toBe("decision-required");
    if (decision.state !== "decision-required") throw new Error("expected a bounded applicability decision");
    const request = {
      schemaVersion: 1,
      expectedRecordVersion: versioned.version,
      candidateId: baseline.candidateId,
      priorTarget: baseline.target,
      currentTarget,
      currentBase,
      projectionDigest: decision.projectionDigest,
      residualDigest: decision.residualDigest,
      selectedBy: "test-user",
      choice: "covered",
    };

    const carrierParent = await mkdtemp(join(tmpdir(), "arc-candidate-carrier-"));
    const original = join(carrierParent, "original");
    const carrier = join(carrierParent, "replacement");
    await git(root, ["switch", "main"]);
    await git(root, ["worktree", "add", original, "feat/example"]);
    await writeWorktreeOwnershipMarker(original, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "example" },
      spawningIdentity: "test-user",
      now: Date.parse("2026-08-29T00:00:00.000Z"),
    });
    await git(original, ["switch", "--detach"]);
    await git(root, ["worktree", "add", carrier, "feat/example"]);
    try {
      const locus = await runArc(["locus", "--json"], carrier);
      expect(locus.exitCode, locus.stderr || locus.stdout).toBe(0);
      expect(JSON.parse(locus.stdout)).toMatchObject({
        entering: {
          kind: "selected",
          row: {
            kind: "unresolved-checkout",
            checkout: { path: carrier },
          },
        },
        active: null,
      });

      const candidatePath = join(carrier, ".arc", "system", ".internal", "candidates", "example.json");
      const candidateBefore = await readFile(candidatePath, "utf8");
      const refusedCarrier = await runArcWithStdin(
        ["candidate", "applicability", "resolve", "example", "-"],
        carrier,
        `${JSON.stringify(request)}\n`,
      );
      expect(refusedCarrier.exitCode).toBe(1);
      expect(JSON.parse(refusedCarrier.stdout)).toMatchObject({
        state: "execution-unavailable",
        nextAction: "stop",
        reason: "active-work-unit-unavailable",
      });
      expect(await readFile(candidatePath, "utf8")).toBe(candidateBefore);
      expect(await git(carrier, ["diff", "--cached", "--name-only", "--", candidatePath])).toBe("");
    } finally {
      await git(root, ["worktree", "remove", "--force", carrier]).catch(() => undefined);
      await git(root, ["worktree", "remove", "--force", original]).catch(() => undefined);
      await cleanupTempDir(carrierParent);
      await git(root, ["switch", "feat/example"]);
    }

    const first = await runArcWithStdin(
      ["candidate", "applicability", "resolve", "example", "-"],
      root,
      `${JSON.stringify(request)}\n`,
    );
    expect(first.exitCode, first.stderr || first.stdout).toBe(0);
    expect(JSON.parse(first.stdout)).toMatchObject({ state: "resolved", nextAction: "commit-selection" });
    expect(await git(root, ["diff", "--cached", "--name-only"])).toBe(
      ".arc/system/.internal/candidates/example.json",
    );

    const replay = await runArcWithStdin(
      ["candidate", "applicability", "resolve", "example", "-"],
      root,
      `${JSON.stringify(request)}\n`,
    );
    expect(replay.exitCode, replay.stderr || replay.stdout).toBe(0);
    expect(JSON.parse(replay.stdout)).toMatchObject({ state: "exact-replay", nextAction: "commit-selection" });
    expect((await readCandidateRecordVersioned(root, "example")).record?.transitions).toHaveLength(1);
    expect(await git(root, ["diff", "--cached", "--name-only"])).toBe(
      ".arc/system/.internal/candidates/example.json",
    );

    await git(root, ["commit", "-m", "record applicability selection"]);
    const committedReplay = await runArcWithStdin(
      ["candidate", "applicability", "resolve", "example", "-"],
      root,
      `${JSON.stringify(request)}\n`,
    );
    expect(committedReplay.exitCode, committedReplay.stderr || committedReplay.stdout).toBe(0);
    expect(JSON.parse(committedReplay.stdout)).toMatchObject({ state: "exact-replay", nextAction: "continue" });
    expect(await git(root, ["diff", "--cached", "--name-only"])).toBe("");

    await rename(
      join(root, ".arc", "active", "meta-example.md"),
      join(root, ".arc", "active", "meta-active-owner.md"),
    );
    const currentVersion = await readCandidateRecordVersioned(root, "example");
    if (currentVersion.version === null) throw new Error("missing current Candidate version");
    const foreignRequest = {
      ...request,
      expectedRecordVersion: currentVersion.version,
      selectedBy: "another-reviewer",
    };
    const candidatePath = join(root, ".arc", "system", ".internal", "candidates", "example.json");
    const candidateBefore = await readFile(candidatePath, "utf8");
    const foreign = await runArcWithStdin(
      ["candidate", "applicability", "resolve", "example", "-"],
      root,
      `${JSON.stringify(foreignRequest)}\n`,
    );
    expect(foreign.exitCode).toBe(1);
    expect(JSON.parse(foreign.stdout)).toMatchObject({
      state: "execution-unavailable",
      nextAction: "stop",
      reason: "active-work-unit-mismatch",
    });
    expect(await readFile(candidatePath, "utf8")).toBe(candidateBefore);
    expect(await git(root, ["diff", "--cached", "--name-only", "--", candidatePath])).toBe("");
  }, timeLimit("derived65685ms"));
});

describe("arc candidate applicability resolve on the store", () => {
  it("refuses a singleton selection and leads to pre-publication without changing its retained Candidate", async () => {
    const root = await createTempRepo("arc-candidate-applicability-store-");
    roots.push(root);
    const initialized = await runArc(["init", "--yes", "--name", "example"], root);
    expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "install ARC"]);
    await git(root, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
    await git(root, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
    await git(root, ["switch", "-c", "feat/example"]);
    await writeFile(join(root, "reviewed.txt"), "feature\n", "utf8");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "implement feature"]);

    const priorTarget = await collectCandidateSubjectTarget({ cwd: root, name: "example", baseBranch: "main", exec: gitExec });
    const attestation = createCandidateAttestation({ workUnit: "example", subject: priorTarget.subject,
      baseRevision: priorTarget.revision, attestedBy: "test-user", attestedAt: "2026-10-20T12:00:00Z",
      verificationEvidenceRef: "test://verified" });
    const { meta } = await seedWorkUnit(root, "example", { identity: "test-user", branch: "feat/example", bind: root,
      meta: { owner: "test-user", branch: "feat/example", workClass: "Light", priority: "P2", taskList: "tasks-example.md",
        lastCompleted: "verification", nextAction: "verification complete" }, taskList: verificationTaskList("x"),
      records: [{ kind: "review/candidate", content: serializeCandidateManagedRecord({ schemaVersion: 1,
        semanticsVersion: "candidate-attestation/v1", subject: priorTarget.subject, attestation,
        transitions: [], lineageAttestations: [] }) }],
    });
    const candidate = recordReferences["review/candidate"](meta.reference.owner);
    const readCandidate = () => readStoreRecord(root, SlugSchema.parse("test-user"), candidate);
    const before = await readCandidate();
    await writeFile(join(root, "reviewed.txt"), "edited feature\n", "utf8");
    await git(root, ["commit", "-am", "edit reviewed contribution"]);
    const currentTarget = await collectCandidateSubjectTarget({ cwd: root, name: "example", baseBranch: "main", exec: gitExec });
    const currentBase = await git(root, ["rev-parse", "refs/remotes/origin/main^{commit}"]);
    const candidateId = attestation.candidateId;
    const decision = await projectGitCandidateApplicability({
      request: { candidateId, baselineTarget: priorTarget, currentTarget, currentBase },
      exec: createRawGitExec(root), observeEndpoints: async () => ({ candidateHead: currentTarget.revision, baseHead: currentBase }),
    });
    if (decision.state !== "decision-required") throw new Error("expected a bounded applicability decision");
    const request = { schemaVersion: 1, expectedRecordVersion: before.version, candidateId, priorTarget, currentTarget, currentBase,
      projectionDigest: decision.projectionDigest, residualDigest: decision.residualDigest, selectedBy: "test-user", choice: "covered" };
    const result = await runArcWithStdin(["candidate", "applicability", "resolve", "example", "-"], root, JSON.stringify(request));
    expect(result.exitCode, result.stderr || result.stdout).toBe(1);
    const refused = JSON.parse(result.stdout);
    expect(refused).toMatchObject({ state: "execution-unavailable", detail: expect.stringContaining("takes no coverage choice"),
      remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
    const prepared = await runArc(withResultJson(refused.remedy.argv.slice(1)), root);
    expect(prepared.exitCode, prepared.stderr || prepared.stdout).toBe(0);
    expect(JSON.parse(prepared.stdout)).toMatchObject({ schemaVersion: 3, locus: "review-pending", headSha: currentTarget.revision });
    expect(await readCandidate()).toEqual(before);
    expect(await git(root, ["diff", "--cached", "--name-only"])).toBe("");
  }, timeLimit("derived65685ms"));
});
