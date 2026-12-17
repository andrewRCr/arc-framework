/** Review context corruption refuses with repair guidance and resumes after the fixture is repaired. */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { handleReviewLocalPrepare } from "../../src/handlers/review.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { readLiveErrandClaimId, readLocalReviewLiveContext } from "../../src/scripts/review-gate/hosts/local/live-context.js";
import { writeCandidateRecord } from "../../src/lib/store/kinds/review/candidate/access.js";
import { writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { projectCandidateReviewBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { collectCandidateSubjectTarget } from "../helpers/candidate-subject.js";
import { execFileAsync, makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

// The refusals over committed metas and in-repo identity refs are the in-repo implementation's own reads.
useInRepoStoreForEach();

const roots: string[] = [];
const branch = "chore/context-refusal";
const claimId = "0123456789abcdef0123456789abcdef";
const identityRef = "refs/arc/user/andrew/errands";
const projectRoot = resolve(import.meta.dirname, "../../../..");
afterEach(async () => { await Promise.all(roots.splice(0).map(root => removeGitBackedDir(root))); });

async function git(root: string, args: string[]): Promise<string> {
  return (await execFileAsync("git", args, { cwd: root })).stdout.trim();
}

async function fixture(): Promise<string> {
  const root = await createTempRepoCore({ prefix: "arc-live-context-refusal-", identity: "andrew" });
  roots.push(root);
  await mkdir(join(root, ".arc", "system"), { recursive: true });
  await mkdir(join(root, ".arc", "active"), { recursive: true });
  const config = (await readFile(join(projectRoot, ".arc", "system", "arc-config.yml"), "utf8"))
    .replace(/^review\.standard_sources: .*$/mu, "review.standard_sources: [delegated-agent]");
  await writeFile(join(root, ".arc", "system", "arc-config.yml"), config);
  await git(root, ["add", "."]);
  await git(root, ["commit", "-qm", "fixture base"]);
  await git(root, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  await git(root, ["switch", "-c", branch]);
  await writeFile(join(root, "example.ts"), "export const example = true;\n");
  await git(root, ["add", "example.ts"]);
  await git(root, ["commit", "-qm", "reviewable change"]);
  return root;
}

async function identity(root: string, malformed = false): Promise<void> {
  const content = malformed ? "{}\n" : serializeTransientIdentityRecord(TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", slug: "context-refusal", claimId, purpose: "errand", origin: "description", originEntry: null,
    intent: "Review context", branch, state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-11-10T00:00:00Z", updatedAt: "2026-11-10T00:00:00Z",
  }));
  const file = join(root, "identity-record.json");
  await writeFile(file, content);
  const oid = await git(root, ["hash-object", "-w", file]);
  const index = join(root, "identity-index");
  const run = async (args: string[]) => (await execFileAsync("git", args,
    { cwd: root, env: { ...process.env, GIT_INDEX_FILE: index } })).stdout.trim();
  await run(["read-tree", "--empty"]);
  await run(["update-index", "--add", "--cacheinfo", "100644", oid, "context-refusal"]);
  const tree = await run(["write-tree"]);
  const tip = await git(root, ["commit-tree", tree, "-m", "identity snapshot"]);
  await git(root, ["update-ref", identityRef, tip]);
  await Promise.all([rm(index), rm(file)]);
}

async function prepare(root: string): Promise<{ exitCode: number; output: unknown }> {
  const output: string[] = [];
  let exitCode = 0;
  const request = { schemaVersion: 1, evaluatorIdentity: "reviewer",
    routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" },
    policyJudgment: { scopeMode: "whole-target" } };
  const boundary = {
    resolveRoot: () => root, readText: async () => JSON.stringify(request),
    write: (text: string) => { output.push(text); }, setExitCode: (code: number) => { exitCode = code; },
  };
  await handleReviewLocalPrepare("-", boundary, undefined, { exec: makeGitExec(root) });
  expect(output).toHaveLength(1);
  return { exitCode, output: JSON.parse(output[0] ?? "null") as unknown };
}

async function seedVerifiedCandidate(root: string): Promise<void> {
  const name = "example";
  const exec = makeGitExec(root);
  const { revision, subject } = await collectCandidateSubjectTarget({ cwd: root, name, baseBranch: "main", exec });
  const attestation = createCandidateAttestation({ workUnit: name, subject, baseRevision: revision,
    attestedBy: "andrew", attestedAt: "2026-11-10T00:00:00Z", verificationEvidenceRef: "verification://context-fixture" });
  await writeCandidateRecord(root, name, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    attestation, subject, transitions: [], lineageAttestations: [] }, null);
  await writeSubmissionBoundary(root, projectCandidateReviewBoundary({ workUnit: name,
    candidateId: attestation.candidateId, candidateSubjectDigest: subject.subjectDigest }), null);
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-qm", "record verified Candidate"]);
}

it.each([
  { kind: "ambiguous-meta", condition: /multiple active design units/u, repair: /Branch fields/u },
  { kind: "incomplete-meta", condition: /metadata is incomplete/u, repair: /Complete the required fields/u },
  { kind: "incomplete-identity", condition: /Transient identity dropped/u, repair: /transient identity ref for andrew/u },
] as const)(
  "reports $kind through the shared read and local preparation, then continues after repair", async ({ kind, condition, repair }) => {
    const root = await fixture();
    const metaPath = join(root, ".arc", "active", "meta-example.md");
    const validMeta = makeMetaFixture("example", { branch, owner: "andrew", workClass: "Light" });
    if (kind === "ambiguous-meta") {
      await writeFile(metaPath, validMeta);
      await writeFile(join(root, ".arc", "active", "meta-other.md"),
        makeMetaFixture("other", { branch, owner: "andrew", workClass: "Light" }));
    } else if (kind === "incomplete-meta") {
      await writeFile(metaPath, validMeta.replace(/`andrew`/u, "—"));
    } else {
      await identity(root, true);
    }
    const input = { cwd: root, exec: makeGitExec(root) };
    const failure: unknown = await readLocalReviewLiveContext(input).catch((error: unknown) => error);
    expect.soft(failure).toMatchObject({ code: "corrupt-state", condition: expect.stringMatching(condition), remedy: { text: expect.stringMatching(repair) } });
    await expect.soft(readLiveErrandClaimId(input, claimId)).rejects.toMatchObject({ code: "corrupt-state" });
    const refused = await prepare(root);
    expect.soft(refused).toMatchObject({ exitCode: 1, output: { mode: "review-local-prepare", error: { code: "corrupt-state" },
      remedy: { argv: ["arc", "review", "local", "prepare", "-"], stdin: { evaluatorIdentity: "reviewer" } } } });

    if (kind === "ambiguous-meta") await rm(join(root, ".arc", "active", "meta-other.md"));
    else if (kind === "incomplete-meta") await writeFile(metaPath, validMeta);
    else await identity(root);
    expect(await readLocalReviewLiveContext(input)).toMatchObject({ context: { activeIdentity: "andrew" } });
    if (kind !== "incomplete-identity") await seedVerifiedCandidate(root);
    const repaired = await prepare(root);
    expect(repaired).toMatchObject({ exitCode: 0, output: { state: "ready", nextAction: "launch-review" } });
  },
);
