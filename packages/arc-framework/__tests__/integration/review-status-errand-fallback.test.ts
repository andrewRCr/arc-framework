/** Hosted Errand fallback through public driver actions and durable attempt admission. */
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { writeFakeProgram } from "../helpers/fake-program.js";

import { describe, expect, it } from "vitest";

import { handleReviewHostedRequest, handleReviewResolve } from "../../src/handlers/review.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from
  "../../src/lib/errand/identity-record.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { resolveRepositoryIdentity } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { HostedRequestEnvelopeSchema } from "../../src/scripts/review-gate/hosted/request.js";
import { readLaneProgressOwner, recordHostedAwaitAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { seedHostedReviewLaunch } from "../helpers/store/review-launch.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { reviewInFlight } from "../fixtures/review-response-policy.js";
import { makeGitExec } from "../helpers/integration.js";
import { seedProjectIdentity, seedStore } from "../helpers/store/seed-store.js";
import { createTempRepoCore, trackTestDirs } from "../helpers/temp-repo.js";
import { runInProcessAt } from "../helpers/handler.js";
import { timeLimit } from "../helpers/time-limit.js";
import { HostedRequestCommandResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { ReviewResolvePrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-resolve-continuations.js";

const execFileAsync = promisify(execFile);
const basePath = process.env.PATH ?? "";
const baseCwd = process.cwd();

async function git(cwd: string, args: readonly string[]): Promise<string> {
  return (await execFileAsync("git", [...args], { cwd })).stdout.trim();
}

async function fallbackErrand(backend: "in-repo" | "ref", env: Readonly<Record<string, string>>,
  trackDir: ReturnType<typeof trackTestDirs>) {
  const primary = trackDir(await createTempRepoCore({ prefix: "arc-errand-fallback-", identity: "andrew" }));
  await writeFile(join(primary, ".git/info/exclude"), ".arc/\n.arc-fixture/\n");
  const branch = "fix/fallback";
  const identity = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", slug: "fallback", claimId: "0123456789abcdef0123456789abcdef",
    purpose: "errand", origin: "description", originEntry: null, intent: "Review a change",
    branch, state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-27T00:00:00.000Z", updatedAt: "2026-10-27T00:00:00.000Z",
  });
  if (backend === "in-repo") {
    await writeFile(join(primary, identity.slug), serializeTransientIdentityRecord(identity));
    await git(primary, ["add", identity.slug]);
    await git(primary, ["commit", "-m", "identity"]);
    await git(primary, ["update-ref", "refs/arc/user/andrew/errands", "HEAD"]);
  } else {
    await git(primary, ["commit", "--allow-empty", "-m", "base"]);
  }
  const root = `${primary}-errand`;
  await git(primary, ["worktree", "add", "-b", branch, root, "HEAD"]);
  trackDir(root);
  await writeWorktreeMarker(root, { spawnedByArc: true,
    createdFor: { kind: "errand", slug: identity.slug, claimId: identity.claimId },
    spawningIdentity: "andrew", createdAt: identity.createdAt, provisioning: "ready" });
  await mkdir(join(root, ".arc/system"), { recursive: true });
  await writeFile(join(root, ".arc/system/arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [coderabbit-pr, codex-pr, delegated-agent]\n");
  await writeFile(join(root, "change.txt"), "review me\n");
  await git(root, ["add", "change.txt"]);
  await git(root, ["commit", "-m", "change"]);
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  const remote = join(primary, ".arc-fixture/origin.git");
  const bin = join(root, ".arc-fixture/bin");
  await mkdir(bin, { recursive: true });
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
  await git(root, ["remote", "add", "origin", "git@github.com:owner/repo.git"]);
  await git(root, ["config", `url.${remote}.insteadOf`, "git@github.com:owner/repo.git"]);
  await git(root, ["push", "origin", "main", branch]);
  const commentsPath = join(root, ".arc-fixture/comments.json");
  await writeFile(commentsPath, "[]");
  const body = `const fs = require("node:fs");
const args = process.argv.slice(2);
const commentsPath = ${JSON.stringify(commentsPath)};
let response;
switch (args[0] + ":" + args[1]) {
  case "repo:view": response = { nameWithOwner: "owner/repo" }; break;
  case "pr:list": response = [{ number: 42, url: "https://github.com/owner/repo/pull/42", state: "OPEN",
    baseRefName: "main", headRefName: ${JSON.stringify(branch)}, headRefOid: ${JSON.stringify(headSha)} }]; break;
  case "api:user": response = { id: 1 }; break;
  case "api:repos/owner/repo/pulls/42": response = { head: { sha: ${JSON.stringify(headSha)} } }; break;
  case "api:repos/owner/repo/issues/42/comments": {
    if (!args.includes("POST")) throw new Error("only comment creation is supported");
    const comments = JSON.parse(fs.readFileSync(commentsPath, "utf8"));
    const now = new Date().toISOString();
    response = { node_id: "request-" + (comments.length + 1),
      html_url: "https://example.test/request-" + (comments.length + 1), user: { id: 1 },
      body: args.find(arg => arg.startsWith("body=")).slice(5), created_at: now, updated_at: now };
    comments.push(response);
    fs.writeFileSync(commentsPath, JSON.stringify(comments));
    break;
  }
  default: throw new Error("unexpected host invocation: " + JSON.stringify(args));
}
process.stdout.write(JSON.stringify(response));
`;
  const hostPath = await writeFakeProgram(bin, "gh", { runtime: "node", basePath, body });
  const exec = makeGitExec(root);
  const publisher = new RepositoryGitCommonStatePublisher(exec, root);
  const fixture = { root, hostPath, commentsPath, identity, publisher, headSha,
    target: { repository: "owner/repo", pullRequest: 42, headSha } };
  if (backend === "in-repo") return { ...fixture, repositoryId: await resolveRepositoryIdentity(publisher),
    workItem: undefined, store: reviewInFlight(root) };
  const owner = SlugSchema.parse("andrew");
  const repositoryId = await seedProjectIdentity(root, owner);
  const [seeded] = await seedStore(root, owner, [{
    reference: recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: identity.slug })),
    content: serializeTransientIdentityRecord(TransientIdentityRecordV3Schema.parse({ ...identity, owner })),
    placement: { kind: "active" },
    links: { branches: [{ repository: repositoryId, ref: branch, linkedAs: "created", excluded: [] }] },
  }]);
  if (seeded === undefined) throw new Error("Missing stored Errand");
  const workItem = seeded.reference.owner;
  const store = selectStore(createDefaultStorePorts({ checkoutRoot: root, exec }), env);
  const { family } = createReviewCompositionContext({ cwd: root, exec, workItem, store });
  return { ...fixture, repositoryId, workItem, store: family.ports.inFlight };
}

async function invokeHostedRequest(input: unknown) {
  const output: string[] = []; const exitCodes: number[] = [];
  await handleReviewHostedRequest("-", { readText: async () => JSON.stringify(input),
    write: text => output.push(text), setExitCode: code => exitCodes.push(code) });
  expect(exitCodes, output.join("")).toEqual([]);
  const result = HostedRequestCommandResultSchema.parse(JSON.parse(output.join("")));
  expect(result).toMatchObject({ state: "requested", nextAction: "await" });
  if (result.state !== "requested") throw new Error("expected a requested review");
  return result;
}

describe.each(["in-repo", "ref"] as const)("hosted Errand source fallback (%s)", backend => {
  const env = { [IN_REPO_STORE_OVERRIDE]: backend === "in-repo" ? "1" : "" };

  it.for(["rate-limited", "transient-unavailable"] as const)(
    "submits the unchanged next-source action after %s without losing history or spending another pass",
    { timeout: timeLimit("derived65685ms") },
    async (outcome, context) => {
      const { signal } = context;
      const trackDir = trackTestDirs(context);
      const fixture = await runInProcessAt(baseCwd, () => fallbackErrand(backend, env, trackDir),
        { signal, env: { ...env, PATH: basePath } });
      await runInProcessAt(fixture.root, async () => {
        const standardReview = { obligation: "required", reasons: ["sensitive-change-set"],
          rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version,
          rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest, retrigger: "full-final", count: 1 };
        const resolve = async (attempts: readonly unknown[]) => {
          const output: string[] = []; const exitCodes: number[] = [];
          await handleReviewResolve("-", { resolveRoot: () => fixture.root,
            readText: async () => JSON.stringify({ schemaVersion: 1, target: fixture.target, lane: "standard",
              frontlineActive: false, standardReview, completedPasses: 0, attempts,
              scopeSelection: { mode: "whole-target", target: fixture.target } }),
            write: text => output.push(text), setExitCode: code => exitCodes.push(code) });
          expect(exitCodes, output.join("")).toEqual([]);
          const result = ReviewResolvePrintedEnvelopeSchema.parse(JSON.parse(output.join("")));
          expect(result).toMatchObject({ state: "ready", nextAction: "hosted-request", payload: { pass: 1 } });
          return HostedRequestEnvelopeSchema.parse("action" in result ? result.action : undefined);
        };
        const opening = await resolve([]);
        expect(opening.provider).toBe("coderabbit-pr");
        const first = await invokeHostedRequest(opening);
        if (fixture.workItem !== undefined) {
          const context = createReviewCompositionContext({ cwd: fixture.root, exec: makeGitExec(fixture.root), workItem: fixture.workItem });
          await seedHostedReviewLaunch(context.store, fixture.workItem, first.handle.admission, first.handle.artifact.createdAt);
        }
        const recorded = await recordHostedAwaitAttempt(fixture.store, { repositoryId: fixture.repositoryId,
          result: { schemaVersion: 1, mode: "review-hosted-await", handle: first.handle,
            state: outcome, nextAction: "try-next-source" }, now: new Date().toISOString() });
        expect(recorded).toMatchObject({ completedPasses: 0 });
        const fallback = await resolve([{ sourceId: "coderabbit-pr", outcome }]);
        expect(fallback.provider).toBe("codex-pr");
        const second = await invokeHostedRequest(fallback);
        if (fixture.workItem !== undefined) {
          const index = new HostedRequestOwnerIndex(fixture.publisher);
          expect(await index.read(fixture.repositoryId, fallback)).toMatchObject({ workItem: fixture.workItem });
        }
        const replay = await invokeHostedRequest(fallback);
        expect(replay.handle).toEqual(second.handle);
        expect(second.handle.admission.logicalPass).toBe(1);
        expect(second.handle.target).toEqual(fixture.target);
        expect(second.handle.vehicle).toMatchObject({ kind: "errand", claimId: fixture.identity.claimId,
          sources: ["codex-pr", "delegated-agent"], standardReview });
        const progress = await readLaneProgressOwner(fixture.store, { lane: "standard",
          repositoryId: fixture.repositoryId, headSha: fixture.headSha,
          lineage: first.handle.admission.lineage });
        expect(progress).toMatchObject({ completedPasses: 0, attempts: [
          { sourceId: "coderabbit-pr", outcome, logicalPass: 1 },
          { sourceId: "codex-pr", outcome: "pending", logicalPass: 1 },
        ] });
        const comments = JSON.parse(await readFile(fixture.commentsPath, "utf8")) as { body: string }[];
        expect(comments.map(comment => comment.body)).toEqual(["@coderabbitai full review", "@codex review"]);
      }, { signal, env: { ...env, PATH: fixture.hostPath } });
    },
  );
});
