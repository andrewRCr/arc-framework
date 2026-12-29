import { parseArgs } from "node:util";
import { expect, it, vi } from "vitest";
import { handleReviewStatus, ReviewStatusCliInputSchema } from "../../../../src/handlers/review.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { createReviewDecisionPort } from "../../../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../../../src/lib/store/kinds/review/decision/key.js";
import { createReviewOutcomePort } from "../../../../src/lib/store/kinds/review/outcome/access.js";
import { ReviewOutcomeSchema } from "../../../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewStatusPort } from "../../../../src/scripts/review-gate/status-composition.js";
import { resolveReviewStatus, ReviewStatusCommandResultSchema } from "../../../../src/scripts/review-gate/status.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { seedLocalReviewLaunch } from "../../../helpers/store/review-launch.js";
import { createLocalReviewPreparationFixture } from "../../../fixtures/local-review-preparation.js";
import { localOutcome } from "../../../fixtures/review-outcome.js";

const headSha = "b".repeat(40), ancestor = "a".repeat(40);
const target = { repository: "owner/repo", headRef: "feat/example", headSha };
const pullRequest = 42;
const precedingProducerId = "previous-result";
const authorization = { target: { repository: target.repository, pullRequest, headSha }, lane: "standard" as const,
  precedingProducerId, completedPasses: 1, nextPass: 2 };
const candidate = { number: pullRequest, url: "https://github.com/owner/repo/pull/42", state: "OPEN" as const,
  baseRefName: "main", headRefName: target.headRef, headRefOid: ancestor };
const projectId = "123e4567-e89b-42d3-a456-426614174099";
const doubles = vi.hoisted(() => ({ list: vi.fn(), subject: vi.fn() }));
vi.mock("../../../../src/scripts/review-gate/hosts/github/change-request.js", () => ({
  createGhChangeRequestResolutionPort: () => ({ resolveRepository: async () => target.repository,
    readHeadRef: async () => ({ local: headSha, remote: headSha }), listByHead: doubles.list,
    searchByHeadSha: async () => [], isAncestor: async () => true, confirmLocalCandidate: async () => true }),
}));
vi.mock("../../../../src/scripts/review-gate/core/delivery-member-lookup.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../src/scripts/review-gate/core/delivery-member-lookup.js")>(),
  resolveAcceptableDeliveryBaseRefs: async () => [],
}));
vi.mock("../../../../src/scripts/review-gate/hosts/github/published-check-observation.js", () => ({
  observePublishedHead: async () => ({ checks: { state: "green" }, hostReview: { state: "clear" } }),
}));
vi.mock("../../../../src/scripts/review-gate/core/review-subject.js", () => ({ resolveReviewSubject: doubles.subject }));
vi.mock("../../../../src/scripts/review-gate/status-local-read.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../src/scripts/review-gate/status-local-read.js")>(),
  readAheadReviewStatus: async () => ({
  actualHeadSha: ancestor, localRead: { headSha, required: false }, requiredChecks: "unavailable",
  routedObligation: { state: "settled", detail: "Standing review carries." }, currentBaseOid: ancestor, baseContained: true,
}) }));

it.each([true, false])("reports an unsaved additional pass with an open pull request: %s", async hasPullRequest => {
  const h = createReviewHarness();
  await h.seedProject(projectId);
  const { reference: { owner } } = await h.seedMeta("example", { branch: target.headRef }, { kind: "active" });
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a stored work item");
  doubles.subject.mockResolvedValue({ status: "resolved", workUnitId: owner.name, workItem: owner, member: null });
  doubles.list.mockResolvedValue(hasPullRequest ? [candidate] : []);
  const port = createReviewStatusPort({ cwd: process.cwd(), store: h.store, projectId: async () => projectId,
    exec: async () => ({ stdout: target.headRef }) });
  const retry = () => resolveReviewStatus({ target, additionalPassAuthorization: authorization }, port);
  await expect(resolveReviewStatus({ target }, port)).resolves.toMatchObject({ state: "local-review-current" });
  await expect(retry()).resolves.toMatchObject({ state: "blocked", detail: expect.stringContaining("was not saved"),
    remedy: hasPullRequest ? { argv: expect.arrayContaining(["--additional-pass", JSON.stringify(authorization)]) }
      : { text: expect.stringContaining("publication question") } });

  const saved = await createReviewDecisionPort(h.store, owner).create({ schemaVersion: 1, lane: "standard",
    subject: { lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha },
      headSha, subjectDigest: null },
    choice: { kind: "extra-pass", passCount: authorization.completedPasses,
      precondition: { kind: "additional", precedingProducerId, targetBinding: { kind: "call-target" } } },
    decidedBy: "test-user", decidedAt: "2026-11-01T18:00:00Z", basis: null });
  await expect(retry()).resolves.toMatchObject({ state: "local-review-current" });
  await expect(resolveReviewStatus({ target, additionalPassAuthorization: { ...authorization, decisionKey: reviewDecisionKey(saved.value) } }, port))
    .resolves.toMatchObject({ state: "local-review-current" });

  const reviewed = createLocalReviewPreparationFixture({ repositoryId: projectId }).changeSetTarget;
  const lineage = { kind: "head-bound" as const, vehicleKind: "singleton" as const, vehicleIdentity: owner.uid, headSha: reviewed.headSha };
  const { value: outcome } = await createReviewOutcomePort(h.store, owner).create(ReviewOutcomeSchema.parse(localOutcome({
    target: reviewed, lineage, vehicle: { kind: "work-unit", identity: owner.name },
  })));
  await seedLocalReviewLaunch(h.store, owner, outcome);
  const basis = { kind: "producer" as const, producerId: outcome.attemptId };
  const held = await createReviewDecisionPort(h.store, owner).create({ schemaVersion: 1, lane: "standard",
    subject: { lineage, headSha: reviewed.headSha, subjectDigest: null },
    choice: { kind: "held-additional-pass", owner, repositoryId: projectId, vehicle: "singleton", generation: 1, completedPasses: 1, basis },
    decidedBy: "test-user", decidedAt: "2026-11-01T18:00:00Z", basis: null });
  await expect(resolveReviewStatus({ target, additionalPassAuthorization: { ...authorization, precedingProducerId: undefined,
    basis, decisionKey: reviewDecisionKey(held.value) } }, port)).resolves.toMatchObject({ state: "local-review-current" });
});

/** answer for a head that already holds the base, so that nothing before the publication read stops status */
const readGit = (args: readonly string[]) => args.at(-1) === `${headSha}^{commit}` ? headSha
  : args[0] === "rev-parse" || args[0] === "merge-base" ? ancestor : args[0] === "diff" ? "" : target.headRef;

it.each(["pull request", "decision listing", "host answer", "publication record"])("retries an additional pass after restoring the %s", async missing => {
  const h = createReviewHarness();
  await h.seedProject(projectId);
  const { reference: { owner } } = await h.seedMeta("example", { branch: target.headRef }, { kind: "active" });
  const missingPullRequest = missing === "pull request";
  doubles.subject.mockResolvedValue(missingPullRequest ? { status: "unbound" }
    : { status: "resolved", workUnitId: owner.name, workItem: owner, member: null });
  doubles.list.mockResolvedValue(missingPullRequest ? [] : [candidate]);
  if (missing === "host answer") doubles.list.mockRejectedValue(new Error("The host did not answer."));
  // the pull request shows this head, so status reads the unit's publication, which this store does not hold
  if (missing === "publication record") doubles.list.mockResolvedValue([{ ...candidate, headRefOid: headSha }]);
  let incomplete = missing === "decision listing";
  const store = new Proxy(h.store, { get: (original, key, receiver) => key === "list"
    ? async (query: Parameters<Store["list"]>[0]) => incomplete && query.kind === "review/decision"
      ? { status: "ok", result: { status: "complete", records: [], diagnostics: [], missed: true } }
      : original.list(query)
    : Reflect.get(original, key, receiver) });
  const projectIdentity = async () => projectId;
  const port = createReviewStatusPort({ cwd: process.cwd(), store, projectId: projectIdentity,
    exec: async (_command, args) => ({ stdout: missing === "publication record" ? readGit(args) : target.headRef }) });
  const run = async (argv: string[]) => {
    expect(argv.slice(0, 3)).toEqual(["arc", "review", "status"]);
    const { values } = parseArgs({ args: argv.slice(3), options: {
      target: { type: "string" }, "additional-pass": { type: "string" }, "ceiling-override": { type: "string" },
      coverage: { type: "string" }, source: { type: "string" }, "local-code-reader-unavailable": { type: "boolean" },
    } });
    let output = "";
    const options = ReviewStatusCliInputSchema.parse({ target: values.target, additionalPass: values["additional-pass"],
      ceilingOverride: values["ceiling-override"], coverage: values.coverage, source: values.source,
      localCodeReaderUnavailable: values["local-code-reader-unavailable"] });
    await handleReviewStatus(options, undefined,
    { resolveRoot: () => process.cwd(), resolve: (_, input) => resolveReviewStatus(input, port),
      write: text => { output += text; }, setExitCode: () => {} }, { store, projectId: projectIdentity });
    return ReviewStatusCommandResultSchema.parse(JSON.parse(output));
  };
  const ceiling = { target: authorization.target, lane: "standard", exhaustedPassCount: 1, nextPass: 2 };
  const argv = ["arc", "review", "status", "--target", JSON.stringify(target), "--additional-pass", JSON.stringify(authorization),
    "--ceiling-override", JSON.stringify(ceiling), "--coverage", "complete", "--source", "codex-pr", "--local-code-reader-unavailable"];
  const blocked = await run(argv);
  expect(blocked.state).toBe("blocked");
  if (blocked.state !== "blocked" || !("argv" in blocked.remedy)) throw new Error("Expected a status retry");
  incomplete = false;
  doubles.list.mockResolvedValue([candidate]);
  expect(await run(blocked.remedy.argv)).toMatchObject({ state: "blocked", detail: expect.stringContaining("was not saved") });
  const decode = (args: string[]) => args.map(arg => arg.startsWith("{") ? JSON.parse(arg) as unknown : arg);
  expect(decode(blocked.remedy.argv)).toEqual(decode(argv));
  if (missingPullRequest) expect(blocked.remedy.text).toContain("pull request");
  else if (missing === "publication record") expect(blocked.detail).toBe("The publication boundary is unavailable.");
  else if (missing === "decision listing") expect(blocked.detail).toMatch(/could not be confirmed as saved.*incomplete/u);
});
