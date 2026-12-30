/**
 * Integration tests for the errand-ref reconcile-push across two clones of a
 * shared remote — the real fetch / merge / retry path. A second clone stands in
 * for the other machine: it writes an errand without the first clone's ref, so
 * its push is a genuine non-fast-forward that the reconcile must resolve.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createTempRepo,
  cleanupTempDir,
  makeCommit,
  addBareRemote,
  makeGitExec,
  makeGitExecInput,
  execFileAsync,
} from "../helpers/integration.js";
import { reconcileErrandPush, type ErrandRecordIO } from "../../src/lib/errand/index.js";
import { errandsRef, readTreeEntries, writeTreeCommit } from "../../src/lib/errand/ref-tree.js";
import { readTransientIdentitySnapshot } from "../../src/lib/errand/identity-snapshot.js";
import { transactTransientIdentities } from "../../src/lib/errand/identity-transaction.js";
import {
  TransientIdentityRecordV3Schema,
  type TransientIdentityRecord,
} from "../../src/lib/errand/identity-record.js";
import type { OrdinaryErrandRecord } from "../../src/lib/errand/identity-transitions.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { timeLimit } from "../helpers/time-limit.js";

const IDENTITY = "andrew";
const REF = errandsRef(IDENTITY);

function recordFor(slug: string, overrides: Partial<OrdinaryErrandRecord> = {}): OrdinaryErrandRecord {
  return TransientIdentityRecordV3Schema.parse({
    version: 3,
    kind: "errand",
    slug,
    claimId: "a".repeat(32),
    purpose: "errand",
    origin: "description",
    originEntry: null,
    intent: `do ${slug}`,
    branch: `chore/${slug}`,
    state: "open",
    savedHead: null,
    changeRequest: null,
    createdAt: "2026-06-19T12:00:00.000Z",
    updatedAt: "2026-06-19T12:00:00.000Z",
    ...overrides,
  }) as OrdinaryErrandRecord;
}

async function writeIdentity(io: ErrandRecordIO, record: TransientIdentityRecord): Promise<void> {
  const outcome = await transactTransientIdentities(io, {
    remote: null,
    message: `write ${record.slug}`,
    transform: (basis) => ({
      kind: "applied",
      records: new Map([...basis, [record.slug, record]]),
      value: null,
    }),
  });
  if (outcome.kind !== "applied" && outcome.kind !== "idempotent") {
    throw new Error(`identity write failed: ${outcome.kind}`);
  }
}

async function listRecords(io: ErrandRecordIO): Promise<TransientIdentityRecord[]> {
  const snapshot = await readTransientIdentitySnapshot(io);
  if (snapshot.kind === "absent") return [];
  if (snapshot.kind === "error" || snapshot.diagnostics.length > 0) {
    throw new Error("identity snapshot is incomplete");
  }
  return [...snapshot.records.values()];
}

function ioFor(dir: string): ErrandRecordIO {
  return { exec: makeGitExec(dir), execInput: makeGitExecInput(dir), identity: IDENTITY };
}

async function cloneOf(remoteDir: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "arc-errand-clone-"));
  await execFileAsync("git", ["clone", remoteDir, dir]);
  await execFileAsync("git", ["config", "user.email", "test@test.com"], { cwd: dir });
  await execFileAsync("git", ["config", "user.name", "Test User"], { cwd: dir });
  return dir;
}

/** Slugs present on the remote errand ref, read from a clone. */
async function remoteSlugs(dir: string): Promise<string[]> {
  const { stdout } = await execFileAsync("git", ["ls-remote", "origin", REF], { cwd: dir });
  if (stdout.trim() === "") return [];
  const { stdout: ls } = await execFileAsync(
    "git",
    ["ls-tree", "--name-only", `${stdout.trim().split(/\s+/u)[0]}^{tree}`],
    { cwd: dir },
  );
  return ls.split("\n").map((s) => s.trim()).filter(Boolean).sort();
}

describe("errand-ref reconcile-push", () => {
  let remoteDir: string;
  let repoA: string;
  let repoB: string;
  let ioA: ErrandRecordIO;
  let ioB: ErrandRecordIO;

  beforeEach(async () => {
    repoA = await createTempRepo();
    await makeCommit(repoA, "init");
    remoteDir = await addBareRemote(repoA, { callerOwnsCleanup: true });
    repoB = await cloneOf(remoteDir);
    ioA = ioFor(repoA);
    ioB = ioFor(repoB);
  });

  afterEach(async () => {
    await Promise.all([repoA, repoB, remoteDir].map(cleanupTempDir));
  });

  it("creates an absent remote ref on the first push (no merge needed)", async () => {
    await writeIdentity(ioA, recordFor("first"));

    expect(await reconcileErrandPush(ioA)).toEqual({ kind: "pushed" });
    expect(await remoteSlugs(repoA)).toEqual(["first"]);
  });

  it("is a no-op when there is no local ref to push", async () => {
    expect(await reconcileErrandPush(ioA)).toEqual({ kind: "noop" });
  });

  it("unions errands created on two clones over a non-fast-forward push", async () => {
    await writeIdentity(ioA, recordFor("from-a"));
    await reconcileErrandPush(ioA);

    // repoB never fetched the ref, so its write forks a divergent root.
    await writeIdentity(ioB, recordFor("from-b"));
    expect(await reconcileErrandPush(ioB)).toEqual({ kind: "reconciled" });

    expect(await remoteSlugs(repoB)).toEqual(["from-a", "from-b"]);
    expect((await listRecords(ioB)).map((r) => r.slug).sort()).toEqual([
      "from-a",
      "from-b",
    ]);
  });

  it("merges a byte-identical same-slug errand without collision", async () => {
    // Each clone also carries a distinct errand, so the trees genuinely diverge
    // (forcing a real non-fast-forward) while `shared` is byte-identical on both.
    await writeIdentity(ioA, recordFor("a-side"));
    await writeIdentity(ioA, recordFor("shared"));
    await reconcileErrandPush(ioA);

    await writeIdentity(ioB, recordFor("b-side"));
    await writeIdentity(ioB, recordFor("shared"));
    expect(await reconcileErrandPush(ioB)).toEqual({ kind: "reconciled" });

    // `shared` survives once — unioned, not collided.
    expect(await remoteSlugs(repoB)).toEqual(["a-side", "b-side", "shared"]);
  });

  it("rejects a divergent same-slug errand as a collision and pushes nothing", async () => {
    await writeIdentity(ioA, recordFor("clash", { intent: "the A version" }));
    await reconcileErrandPush(ioA);

    await writeIdentity(ioB, recordFor("clash", { intent: "the B version" }));
    expect(await reconcileErrandPush(ioB)).toEqual({ kind: "conflict", slugs: ["clash"] });

    // Remote keeps A's version; B's local ref is left intact.
    expect(await remoteSlugs(repoB)).toEqual(["clash"]);
    expect((await listRecords(ioB))[0]).toMatchObject({ intent: "the B version" });
  });

  it("refuses interrupted or malformed common-basis evidence and retries after repair", async () => {
    await writeIdentity(ioA, recordFor("shared"));
    expect(await reconcileErrandPush(ioA)).toEqual({ kind: "pushed" });
    await execFileAsync("git", ["fetch", "origin", `${REF}:${REF}`], { cwd: repoB });
    await writeIdentity(ioA, recordFor("local-only", { claimId: "b".repeat(32) }));
    const remoteRecord = recordFor("shared", { intent: "updated remotely" });
    await writeIdentity(ioB, remoteRecord);
    expect(await reconcileErrandPush(ioB)).toEqual({ kind: "pushed" });
    const localTip = (await execFileAsync("git", ["rev-parse", REF], { cwd: repoA })).stdout;
    const remoteTip = (await execFileAsync("git", ["rev-parse", REF], { cwd: remoteDir })).stdout;

    for (const fault of ["interrupted", "malformed"] as const) {
      const failingExec: GitExec = async (cmd, args, options) => {
        if (args[0] === "merge-base") {
          if (fault === "malformed") return { stdout: "main\n", stderr: "" };
          throw makeGitProcessError({ command: cmd, args, exitCode: 1,
            signal: "SIGTERM", stderr: "merge-base interrupted" });
        }
        return ioA.exec(cmd, args, options);
      };
      const outcome = await reconcileErrandPush({ ...ioA, exec: failingExec });
      expect(outcome.kind).toBe("failed");
      if (outcome.kind === "failed") {
        expect(outcome.error.message).toContain(fault === "interrupted"
          ? "merge-base interrupted" : "malformed common-ancestor object id");
      }
      expect((await execFileAsync("git", ["rev-parse", REF], { cwd: repoA })).stdout).toBe(localTip);
      expect((await execFileAsync("git", ["rev-parse", REF], { cwd: remoteDir })).stdout).toBe(remoteTip);
    }

    expect(await reconcileErrandPush(ioA)).toEqual({ kind: "reconciled" });
    expect((await listRecords(ioA)).find((record) => record.slug === "shared")).toEqual(remoteRecord);
    expect((await listRecords(ioA)).map((record) => record.slug).sort()).toEqual(["local-only", "shared"]);
    expect((await execFileAsync("git", ["rev-parse", REF], { cwd: remoteDir })).stdout)
      .toBe((await execFileAsync("git", ["rev-parse", REF], { cwd: repoA })).stdout);
  });

  it("refuses criss-cross bases without resurrecting a deletion and retries after history repair", async () => {
    const alpha = recordFor("alpha");
    const beta = recordFor("beta", { claimId: "b".repeat(32) });
    await writeIdentity(ioA, alpha);
    expect(await reconcileErrandPush(ioA)).toEqual({ kind: "pushed" });
    await writeIdentity(ioB, beta);
    const aRoot = (await ioA.exec("git", ["rev-parse", REF])).stdout.trim();
    const bRoot = (await ioB.exec("git", ["rev-parse", REF])).stdout.trim();
    await ioA.exec("git", ["fetch", repoB, `${REF}:refs/test/b-root`]);
    await ioB.exec("git", ["fetch", "origin", `${REF}:refs/test/a-root`]);
    const union = new Map([
      ...await readTreeEntries(ioA.exec, aRoot),
      ...await readTreeEntries(ioA.exec, bRoot),
    ]);
    await writeTreeCommit(ioA, union, "merge alpha and beta", [aRoot, bRoot], aRoot);
    await writeTreeCommit(ioB, union, "independently merge beta and alpha", [bRoot, aRoot], bRoot);
    const deletion = await transactTransientIdentities(ioA, {
      remote: null,
      message: "delete beta",
      transform: (basis) => ({
        kind: "applied",
        records: new Map([...basis].filter(([slug]) => slug !== "beta")),
        value: null,
      }),
    });
    expect(deletion.kind).toBe("applied");
    const updatedAlpha = recordFor("alpha", { intent: "updated remotely" });
    await writeIdentity(ioB, updatedAlpha);
    expect(await reconcileErrandPush(ioB)).toEqual({ kind: "pushed" });
    const localTip = (await ioA.exec("git", ["rev-parse", REF])).stdout.trim();
    const remoteTip = (await ioB.exec("git", ["rev-parse", REF])).stdout.trim();
    await ioA.exec("git", ["fetch", "origin", `${REF}:refs/test/remote-tip`]);
    const bases = (await ioA.exec("git", ["merge-base", "--all", localTip, remoteTip])).stdout.trim().split("\n");
    expect(new Set(bases)).toEqual(new Set([aRoot, bRoot]));

    const outcome = await reconcileErrandPush(ioA);
    expect(outcome.kind).toBe("failed");
    if (outcome.kind === "failed") {
      expect(outcome.error.message).toContain("multiple best common ancestors");
      expect(outcome.error.message).toContain("before retrying arc sync");
    }
    expect((await ioA.exec("git", ["rev-parse", REF])).stdout.trim()).toBe(localTip);
    expect((await execFileAsync("git", ["rev-parse", REF], { cwd: remoteDir })).stdout.trim()).toBe(remoteTip);
    expect(await listRecords(ioA)).toEqual([alpha]);

    // An explicit history repair incorporates the deletion and remote update, making the local tip the sole basis.
    await ioB.exec("git", ["fetch", repoA, `${REF}:refs/test/local-tip`]);
    const repairedTree = await readTreeEntries(ioB.exec, remoteTip);
    repairedTree.delete("beta");
    await writeTreeCommit(ioB, repairedTree, "reconcile both intended changes", [remoteTip, localTip], remoteTip);
    expect(await reconcileErrandPush(ioB)).toEqual({ kind: "pushed" });
    expect(await reconcileErrandPush(ioA)).toEqual({ kind: "reconciled" });
    expect(await listRecords(ioA)).toEqual([updatedAlpha]);
    expect(await remoteSlugs(repoA)).toEqual(["alpha"]);
    expect((await execFileAsync("git", ["rev-parse", REF], { cwd: remoteDir })).stdout.trim())
      .toBe((await ioA.exec("git", ["rev-parse", REF])).stdout.trim());
  }, timeLimit("derived43790ms"));

  it.each(["shallow", "interrupted", "malformed"] as const)(
    "refuses %s history evidence without restoring a remote deletion and recovers after a full fetch",
    async (fault) => {
      await writeIdentity(ioB, recordFor("shared"));
      expect(await reconcileErrandPush(ioB)).toEqual({ kind: "pushed" });
      const basis = (await ioB.exec("git", ["rev-parse", REF])).stdout.trim();
      const entries = await readTreeEntries(ioB.exec, basis);
      const localTip = await writeTreeCommit(ioB, entries, "unchanged local record", [basis], basis);
      await ioB.exec("git", ["push", "origin", `${localTip}:refs/heads/shallow-errand-start`]);
      await ioA.exec("git", ["fetch", "--depth=1", "origin", `refs/heads/shallow-errand-start:${REF}`]);
      const remoteTip = await writeTreeCommit(ioB, new Map(), "delete shared remotely", [basis], localTip);
      expect(await reconcileErrandPush(ioB)).toEqual({ kind: "pushed" });
      expect((await ioA.exec("git", ["rev-parse", "--is-shallow-repository"])).stdout.trim()).toBe("true");

      const exec: GitExec = async (cmd, args, options) => {
        if (args[0] === "rev-parse" && args[1] === "--is-shallow-repository") {
          if (fault === "malformed") return { stdout: "unknown\n", stderr: "" };
          if (fault === "interrupted") throw makeGitProcessError({
            command: cmd, args, exitCode: 1, signal: "SIGTERM", stderr: "shallow-history probe interrupted",
          });
        }
        return ioA.exec(cmd, args, options);
      };
      const outcome = await reconcileErrandPush({ ...ioA, exec });
      expect(outcome.kind).toBe("failed");
      if (outcome.kind === "failed") {
        const expected = fault === "shallow" ? "Fetch complete Errand history before retrying arc sync"
          : fault === "interrupted" ? "shallow-history probe interrupted" : "malformed shallow-history status";
        expect(outcome.error.message).toContain(expected);
      }
      expect((await ioA.exec("git", ["rev-parse", REF])).stdout.trim()).toBe(localTip);
      expect((await execFileAsync("git", ["rev-parse", REF], { cwd: remoteDir })).stdout.trim()).toBe(remoteTip);
      expect((await listRecords(ioA)).map((record) => record.slug)).toEqual(["shared"]);

      await ioA.exec("git", ["fetch", "--unshallow", "origin", REF]);
      expect((await ioA.exec("git", ["rev-parse", "--is-shallow-repository"])).stdout.trim()).toBe("false");
      expect(await reconcileErrandPush(ioA)).toEqual({ kind: "reconciled" });
      expect(await listRecords(ioA)).toEqual([]);
      expect(await remoteSlugs(repoA)).toEqual([]);
      expect((await execFileAsync("git", ["rev-parse", REF], { cwd: remoteDir })).stdout.trim())
        .toBe((await ioA.exec("git", ["rev-parse", REF])).stdout.trim());
    }, timeLimit("derived43790ms"),
  );

  it("folds a CAS rejection in the reconcile local-commit leg into a failed outcome rather than throwing", async () => {
    await writeIdentity(ioA, recordFor("from-a"));
    await reconcileErrandPush(ioA);

    // repoB's divergent write makes its push a genuine non-fast-forward, entering
    // the reconcile path. Instrument so the reconcile's local-commit update-ref
    // hits a CAS rejection (a concurrent same-machine writer moved the ref); it
    // must surface through the outcome union, never escape as a raw rejection.
    await writeIdentity(ioB, recordFor("from-b"));

    const realExec = makeGitExec(repoB);
    let casHits = 0;
    const failingExec: GitExec = async (cmd, args) => {
      if (args[0] === "update-ref" && args[1] === REF) {
        casHits += 1;
        throw makeGitProcessError({ command: cmd, args, exitCode: 128,
          stderr: `fatal: cannot lock ref '${REF}': is at aaa but expected bbb` });
      }
      return realExec(cmd, args);
    };
    const ioFail: ErrandRecordIO = {
      exec: failingExec,
      execInput: makeGitExecInput(repoB),
      identity: IDENTITY,
    };

    const outcome = await reconcileErrandPush(ioFail);
    // Prove the injected CAS rejection actually fired, so a generic push/reconcile
    // failure can't pass this off as the local-commit-leg case under test.
    expect(casHits).toBeGreaterThan(0);
    expect(outcome.kind).toBe("failed");
    if (outcome.kind === "failed") {
      expect(outcome.error.message).toContain("cannot lock ref");
    }
  });
});
