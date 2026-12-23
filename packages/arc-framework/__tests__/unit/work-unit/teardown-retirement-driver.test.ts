import { makeHuskStamp } from "../../helpers/worktree-husk-fixture.js";
import { describe, expect, it } from "vitest";

import { renderMetaProjectionFile } from "../../../src/lib/active/meta-reader.js";
import type { ManagedPath } from "../../../src/lib/kernel/canonical/managed-path.js";
import type { GitExec } from "../../../src/lib/git/exec.js";
import type { WorktreeHuskStamp } from "../../../src/lib/git/worktree-marker.js";
import {
  createGitRetirementAuthorizationContext,
  readCompletedProjectionDigest,
} from "../../../src/lib/work-unit/git-retirement-authorization-context.js";
import {
  revalidateHuskRetirementEvidence,
  revalidateHuskRetirementEvidenceStrict,
  type TeardownBlobReader,
} from "../../../src/lib/work-unit/teardown-retirement-driver.js";
import type { TeardownAuthorizationDecision } from "../../../src/lib/work-unit/retirement-authority.js";

const baseOid = "b".repeat(40);
const branch = "feat/sample";
const metaPath = ".arc/completed/2026-q3/01_sample/meta-sample.md";
const specPath = ".arc/completed/2026-q3/01_sample/spec-sample.md";
const meta = renderMetaProjectionFile("sample", { State: "Shipped", Branch: "[none]" });
const blobs = new Map<string, Uint8Array>([
  [metaPath, new TextEncoder().encode(meta)],
  [specPath, new TextEncoder().encode("# Sample\n")],
]);

function execWithCompletedProjection(options: { ancestry?: boolean; includeProjection?: boolean } = {}): GitExec {
  const ancestry = options.ancestry ?? true;
  const includeProjection = options.includeProjection ?? true;
  return async (_cmd, args) => {
    if (args[0] === "merge-base") {
      if (!ancestry) throw new Error("not ancestor");
      return { stdout: "" };
    }
    if (args[0] === "ls-tree") {
      return { stdout: includeProjection ? `${metaPath}\0${specPath}\0` : "" };
    }
    if (args[0] === "show" && (args[1] === `main:${metaPath}` || args[1] === `${baseOid}:${metaPath}`)) {
      return { stdout: meta };
    }
    if (args[0] === "rev-parse") return { stdout: `${baseOid}\n` };
    if (args[0] === "cherry" || args[0] === "rev-list") return { stdout: "" };
    throw new Error(`unexpected git command: ${args.join(" ")}`);
  };
}

const readBlob: TeardownBlobReader = async (_ref, path: ManagedPath) => blobs.get(path) ?? null;

const stamp: WorktreeHuskStamp = makeHuskStamp({
  sha: "a".repeat(40),
  at: "2026-07-16T00:00:00.000Z",
  subject: { kind: "work-unit", name: "sample" },
  branch,
});

function proof(resultDigest: `sha256:${string}`): Extract<TeardownAuthorizationDecision, { status: "authorized" }> {
  return {
    status: "authorized",
    authorization: "merged-preserved",
    authorityVersion: "version",
    evidence: {
      kind: "shipped",
      expectedLifecycle: "completed",
      resultDigest,
      baseProofOid: baseOid,
    },
    refs: { localOid: stamp.sha, remote: null },
  };
}

describe("shipped teardown retirement evidence", () => {
  it("pins the base commit before deriving shipped evidence", async () => {
    const observedBaseRefs: string[] = [];
    const exec: GitExec = async (_cmd, args) => {
      if (args[0] === "rev-parse") return { stdout: `${baseOid}\n` };
      if (args[0] === "rev-list") return { stdout: "" };
      if (args[0] === "cherry") {
        observedBaseRefs.push(args[1] ?? "");
        return { stdout: "" };
      }
      if (args[0] === "ls-tree") {
        observedBaseRefs.push(args[5] ?? "");
        return { stdout: `${metaPath}\0${specPath}\0` };
      }
      if (args[0] === "show") {
        observedBaseRefs.push((args[1] ?? "").split(":", 1)[0] ?? "");
        return { stdout: meta };
      }
      throw new Error(`unexpected git command: ${args.join(" ")}`);
    };
    const context = createGitRetirementAuthorizationContext(
      exec,
      "main",
      async (ref, path) => {
        observedBaseRefs.push(ref);
        return blobs.get(path) ?? null;
      },
    );

    await expect(context.readShippedEvidence({
      subject: stamp.subject,
      branch,
      head: stamp.sha,
      remote: "origin",
      requestedMode: "shipped",
    })).resolves.toMatchObject({ status: "proved", evidence: { kind: "shipped", baseProofOid: baseOid } });
    expect(new Set(observedBaseRefs)).toEqual(new Set([baseOid]));
  });

  it("does not authorize when the completed projection is missing", async () => {
    const context = createGitRetirementAuthorizationContext(
      execWithCompletedProjection({ includeProjection: false }),
      "main",
      readBlob,
    );
    await expect(context.readShippedEvidence({
      subject: stamp.subject,
      branch,
      head: stamp.sha,
      remote: "origin",
      requestedMode: "shipped",
    })).resolves.toEqual({ status: "refused", reason: "evidence-missing" });
  });

  it("revalidates the same exact completed artifact-group digest", async () => {
    const exec = execWithCompletedProjection();
    const digest = await readCompletedProjectionDigest(exec, "main", stamp.subject, readBlob);
    expect(digest).not.toBeNull();
    if (digest === null) return;

    await expect(revalidateHuskRetirementEvidence(exec, stamp, proof(digest), "main", readBlob)).resolves.toBe(true);
    await expect(revalidateHuskRetirementEvidence(
      execWithCompletedProjection({ ancestry: false }),
      stamp,
      proof(digest),
      "main",
      readBlob,
    )).resolves.toBe(true);
  });

  it("fails closed when the completed projection cannot be read", async () => {
    const exec = execWithCompletedProjection();
    const unreadable: TeardownBlobReader = async () => { throw new Error("blob unavailable"); };
    await expect(revalidateHuskRetirementEvidence(
      exec,
      stamp,
      proof(`sha256:${"c".repeat(64)}`),
      "main",
      unreadable,
    )).resolves.toBe(false);
  });

  it("propagates an unexpected exact-base blob failure in strict revalidation", async () => {
    const unreadable: TeardownBlobReader = async () => { throw new Error("blob unavailable"); };
    await expect(revalidateHuskRetirementEvidenceStrict(
      execWithCompletedProjection(),
      stamp,
      proof(`sha256:${"c".repeat(64)}`),
      baseOid,
      unreadable,
    )).rejects.toThrow("blob unavailable");
  });

  it("propagates malformed exact-base graph output in strict revalidation", async () => {
    const malformed: GitExec = async (command, args, options) => {
      if (args[0] === "cherry") return { stdout: "+ malformed\n", stderr: "" };
      return await execWithCompletedProjection()(command, args, options);
    };
    await expect(revalidateHuskRetirementEvidenceStrict(
      malformed,
      stamp,
      proof(`sha256:${"c".repeat(64)}`),
      baseOid,
      readBlob,
    )).rejects.toThrow("Malformed git cherry output");
  });

  it("propagates an unexpected exact-base transition-proof failure in strict revalidation", async () => {
    const transitionProof: Extract<TeardownAuthorizationDecision, { status: "authorized" }> = {
      status: "authorized",
      authorization: "discard-confirmed",
      authorityVersion: "version",
      evidence: {
        kind: "git-transition",
        transition: "abandon",
        resultDigest: `sha256:${"2".repeat(64)}`,
      },
      refs: { localOid: stamp.sha, remote: null },
    };
    const unreadableGraph: GitExec = async (_command, _args, options) => {
      if (options?.objectAccess !== "local-only") throw new Error("graph access was not local-only");
      throw new Error("transition graph unavailable");
    };
    await expect(revalidateHuskRetirementEvidenceStrict(
      unreadableGraph,
      stamp,
      transitionProof,
      baseOid,
      readBlob,
    )).rejects.toThrow("transition graph unavailable");
  });

  it.each([null, { remote: "origin", oid: stamp.sha, disposition: "retain" as const }])(
    "rejects shipped evidence for a head that has not landed, whatever the host holds (%o)", async (remote) => {
    const exec = execWithCompletedProjection();
    const digest = await readCompletedProjectionDigest(exec, "main", stamp.subject, readBlob);
    expect(digest).not.toBeNull();
    if (digest === null) return;
    const unpreserved: GitExec = async (cmd, args, options) => {
      if (args[0] === "cherry" && args[2] === stamp.sha) return { stdout: `+ ${stamp.sha}\n` };
      return await exec(cmd, args, options);
    };

    const evidence = { ...proof(digest), refs: { localOid: stamp.sha, remote } };
    await expect(revalidateHuskRetirementEvidence(unpreserved, stamp, evidence, "main", readBlob)).resolves.toBe(false);
    await expect(revalidateHuskRetirementEvidenceStrict(unpreserved, stamp, evidence, baseOid, readBlob)).resolves.toBe(false);
  });

  it("does not authorize deleting a branch that has not landed, though the host still has it", async () => {
    const exec = execWithCompletedProjection();
    const pushed: GitExec = async (cmd, args, options) => args[0] === "cherry" ? { stdout: `+ ${stamp.sha}\n` }
      : args[0] === "ls-remote" ? { stdout: `${stamp.sha}\trefs/heads/${branch}\n` } : await exec(cmd, args, options);
    const context = createGitRetirementAuthorizationContext(pushed, "main", readBlob);
    await expect(context.readShippedEvidence({ subject: stamp.subject, branch, head: stamp.sha, remote: "origin", requestedMode: "shipped" }))
      .resolves.toEqual({ status: "refused", reason: "landing-unconfirmed" });
  });

  it("detects trailing-byte changes in the committed projection", async () => {
    const exec = execWithCompletedProjection();
    const digest = await readCompletedProjectionDigest(exec, "main", stamp.subject, readBlob);
    expect(digest).not.toBeNull();
    if (digest === null) return;
    const original = blobs.get(specPath);
    expect(original).toBeDefined();
    if (original === undefined) return;
    blobs.set(specPath, new Uint8Array([...original, 0x00]));
    try {
      await expect(revalidateHuskRetirementEvidence(
        exec,
        stamp,
        proof(digest),
        "main",
        readBlob,
      )).resolves.toBe(false);
    } finally {
      blobs.set(specPath, original);
    }
  });
});
