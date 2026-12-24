/** Unit coverage for Candidate record persistence. */

import { describe, expect, it } from "vitest";

import { canonicalDigest } from "../../../src/lib/kernel/canonical/canonical-json.js";
import {
  CandidateManagedRecordV1Schema,
  CandidateSupersessionResolutionError,
  createCandidateAttestation,
  createCandidateLineageAttestation,
  createCandidateReviewResponseEvidence,
  createCandidateSubjectSnapshot,
  type CandidateManagedRecordV1,
} from "../../../src/lib/work-unit/candidate-attestation.js";
import {
  readCandidateRecord,
  readRepositoryCandidateSupersessionChain,
  readRepositoryCandidateRecordRevision,
  readCandidateRecordVersion,
  readCandidateRecordVersioned,
  writeCandidateRecord,
  CandidateRecordVersionConflictError,
  type CandidateRecordStoreFs,
} from "../../../src/lib/work-unit/candidate-record-store.js";
import { serializeCandidateManagedRecord } from
  "../../../src/lib/work-unit/candidate-attestation.js";
import { fixturePath } from "../../helpers/fixture-path.js";

function record(): CandidateManagedRecordV1 {
  const subject = createCandidateSubjectSnapshot([
    { path: "src/example.ts", mode: "100644", digest: canonicalDigest({ source: 1 }), treatment: "reviewable" },
  ]);
  return {
    schemaVersion: 1,
    semanticsVersion: "candidate-attestation/v1",
    attestation: createCandidateAttestation({
      workUnit: "example",
      subject,
      baseRevision: "a".repeat(40),
      attestedBy: "andrew",
      attestedAt: "2026-08-12T14:00:00.000Z",
      verificationEvidenceRef: "tasks-example.md#verification",
    }),
    subject,
    transitions: [],
    lineageAttestations: [],
  };
}

describe("Candidate supersession history", () => {
  it("reads predecessors at the revision that supplied a composed work unit", async () => {
    const predecessor = record();
    const current = CandidateManagedRecordV1Schema.parse({ ...predecessor,
      attestation: createCandidateAttestation({ workUnit: "example", subject: predecessor.subject,
        baseRevision: "b".repeat(40), attestedBy: "andrew", attestedAt: "2026-08-13T14:00:00.000Z",
        verificationEvidenceRef: "verification://branch", supersedes: predecessor.attestation.candidateId }),
    });
    const revision = "c".repeat(40);
    const ancestor = "d".repeat(40);
    const result = await readRepositoryCandidateSupersessionChain({ cwd: "/repo", workUnit: "example", record: current, revision,
      exec: async (_command, args) => ({ stdout: args[0] === "log"
        ? args.includes(revision) ? `${ancestor}\n` : ""
        : serializeCandidateManagedRecord(predecessor) }),
    });
    expect(result).toMatchObject([{ candidateId: predecessor.attestation.candidateId, recordRevision: ancestor }]);
  });
  it("pins recovery to the commit containing the exact predecessor Candidate", async () => {
    const predecessor = record();
    const revision = "b".repeat(40);
    const reviewHeadSha = "c".repeat(40);
    expect(await readRepositoryCandidateRecordRevision({
      cwd: "/repo", workUnit: "example", candidateId: predecessor.attestation.candidateId,
      reviewHeadSha,
      exec: async (_command, args) => args[0] === "log"
        ? { stdout: args[1] === reviewHeadSha ? `${revision}\n` : "" }
        : { stdout: serializeCandidateManagedRecord(predecessor) },
    })).toBe(revision);
  });
  it("does not choose a later same-Candidate record revision for an older live review head", async () => {
    const predecessor = record();
    const reviewHeadSha = "c".repeat(40);
    const reviewRecordRevision = "b".repeat(40);
    const laterRecordRevision = "d".repeat(40);
    const seen: string[] = [];
    const revision = await readRepositoryCandidateRecordRevision({
      cwd: "/repo", workUnit: "example", candidateId: predecessor.attestation.candidateId,
      reviewHeadSha,
      exec: async (_command, args) => {
        seen.push(args.join(" "));
        if (args[0] === "log") {
          return { stdout: args[1] === reviewHeadSha
            ? `${reviewRecordRevision}\n`
            : `${laterRecordRevision}\n${reviewRecordRevision}\n` };
        }
        return { stdout: serializeCandidateManagedRecord(predecessor) };
      },
    });
    expect(revision).toBe(reviewRecordRevision);
    expect(seen[0]).toContain(`log ${reviewHeadSha} --format=%H`);
    expect(seen).not.toContain(`show ${laterRecordRevision}:.arc/system/.internal/candidates/example.json`);
  });
  it.each([
    { failure: "missing review head", failAt: "log", message: /history at review head.*cannot be read/u },
    { failure: "missing Candidate record", failAt: "none", message: /no committed record at review head/u },
    { failure: "unreadable historical record", failAt: "show", message: /record at.*cannot be read/u },
    { failure: "malformed historical record", failAt: "malformed", message: /record at.*is malformed/u },
  ])("reports $failure through the recovery domain", async ({ failAt, message }) => {
    const reviewHeadSha = "c".repeat(40);
    const revision = "b".repeat(40);
    const failure = await readRepositoryCandidateRecordRevision({
      cwd: "/repo", workUnit: "example", candidateId: record().attestation.candidateId,
      reviewHeadSha,
      exec: async (_command, args) => {
        if (args[0] === "log") {
          if (failAt === "log") throw new Error("missing Git object");
          return { stdout: failAt === "none" ? "" : `${revision}\n` };
        }
        if (failAt === "show") throw new Error("unreadable Git object");
        return { stdout: failAt === "malformed" ? "{" : serializeCandidateManagedRecord(record()) };
      },
    }).then(() => null, (error: unknown) => error);
    expect(failure).toBeInstanceOf(CandidateSupersessionResolutionError);
    expect((failure as Error).message).toMatch(message);
  });
  it("reads only the linked predecessor and stops before unrelated older records", async () => {
    const predecessor = record();
    const current = CandidateManagedRecordV1Schema.parse({
      ...predecessor,
      attestation: createCandidateAttestation({
        workUnit: "example", subject: predecessor.subject, baseRevision: "b".repeat(40),
        attestedBy: "andrew", attestedAt: "2026-08-13T14:00:00.000Z",
        verificationEvidenceRef: "tasks-example.md#re-root",
        supersedes: predecessor.attestation.candidateId,
      }),
    });
    const seen: string[] = [];
    const ancestors = await readRepositoryCandidateSupersessionChain({
      cwd: "/repo", workUnit: "example", record: current,
      exec: async (_command, args) => {
        seen.push(args.join(" "));
        if (args[0] === "log") return { stdout: `${"a".repeat(40)}\n${"b".repeat(40)}\n${"c".repeat(40)}\n` };
        return { stdout: serializeCandidateManagedRecord(predecessor) };
      },
    });
    expect(ancestors).toEqual([{
      candidateId: predecessor.attestation.candidateId,
      baseRevision: predecessor.attestation.baseRevision,
      recordRevision: "a".repeat(40),
      reviewResponseCount: 0,
    }]);
    expect(seen).toHaveLength(2);
  });
});

function recordWithLineage(
  scope: "focused" | "full",
  verificationEvidenceRef: string,
): CandidateManagedRecordV1 {
  const base = record();
  const changedSubject = createCandidateSubjectSnapshot([
    {
      path: "src/example.ts",
      mode: "100644",
      digest: canonicalDigest({ source: 2 }),
      treatment: "reviewable",
    },
  ]);
  const response = createCandidateReviewResponseEvidence({
    candidateId: base.attestation.candidateId,
    oldTarget: { revision: base.attestation.baseRevision, subject: base.subject },
    newTarget: { revision: "b".repeat(40), subject: changedSubject },
    dispositionId: canonicalDigest({ disposition: "focused" }),
    approvedBy: "andrew",
    appliedBy: "codex",
    applicability: "focused",
    approvedVerification: "focused",
    verificationEvidenceRefs: ["review://focused"],
    implementationChanged: true,
  });
  return CandidateManagedRecordV1Schema.parse({
    ...base,
    transitions: [response],
    lineageAttestations: [createCandidateLineageAttestation({
      candidateId: base.attestation.candidateId,
      responseId: response.responseId,
      target: response.newTarget,
      attestedBy: "andrew",
      attestedAt: "2026-08-12T15:00:00.000Z",
      verificationEvidenceRef,
      scope,
    })],
  });
}

function memoryFs(): CandidateRecordStoreFs {
  const files = new Map<string, string>();
  return {
    readFile: async (path) => {
      const content = files.get(fixturePath(path));
      if (content !== undefined) return content;
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    },
    writeFile: async (path, content) => { files.set(fixturePath(path), content); },
    withLock: async (_path, action) => action(),
  };
}

describe("Candidate record store", () => {
  it("distinguishes absence from a canonical persisted record", async () => {
    const fs = memoryFs();
    expect(await readCandidateRecord("/repo", "example", fs)).toBeNull();

    const path = await writeCandidateRecord("/repo", "example", record(), null, fs);

    expect(path).toBe(".arc/system/.internal/candidates/example.json");
    expect(await readCandidateRecord("/repo", "example", fs)).toEqual(record());
  });

  it("refuses a write whose exact read version is stale", async () => {
    const fs = memoryFs();
    await writeCandidateRecord("/repo", "example", record(), null, fs);
    const observed = await readCandidateRecordVersioned("/repo", "example", fs);
    const changed = recordWithLineage("full", "tasks-example.md#verification-2");
    await writeCandidateRecord("/repo", "example", changed, observed.version, fs);

    await expect(writeCandidateRecord("/repo", "example", record(), observed.version, fs))
      .rejects.toBeInstanceOf(CandidateRecordVersionConflictError);
  });

  it("versions lineage-attestation scope and evidence through canonical record bytes", async () => {
    const fs = memoryFs();
    const versions = [];
    let priorVersion: string | null = null;
    for (const next of [
      recordWithLineage("focused", "verification://focused"),
      recordWithLineage("full", "verification://focused"),
      recordWithLineage("full", "verification://full"),
    ]) {
      await writeCandidateRecord("/repo", "example", next, priorVersion, fs);
      priorVersion = await readCandidateRecordVersion("/repo", "example", fs);
      versions.push(priorVersion);
    }

    expect(new Set(versions).size).toBe(3);
  });

  it("reads the record bytes-version without requiring a valid managed record", async () => {
    const fs = memoryFs();
    await fs.writeFile("/repo/.arc/system/.internal/candidates/example.json", "{changed");

    await expect(readCandidateRecordVersion("/repo", "example", fs))
      .resolves.toMatch(/^sha256:[0-9a-f]{64}$/u);
    await expect(readCandidateRecordVersioned("/repo", "example", fs))
      .rejects.toThrow("Candidate record is malformed");
  });
});
