/**
 * a full Errand opened through the CLI and set up to land end to end, and the session that lands it.
 *
 * the Errand's lifecycle runs through `arc errand open` in its own checkout, and its landing through the review and
 * landing verbs a session runs: the lane and act requests of `arc review resolve`, the reads, `arc review
 * change-request open` and `arc errand merge`. The change gate, the Owner's approval of the change before its commit,
 * is the workflow's own ask and no result prints it, so the session keeps it in a ledger of its own.
 *
 * @module
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { listAdversarialPasses } from "../../src/scripts/review-gate/runtime/adversarial-record-command.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcAnchored } from "../e2e/helpers.js";
import { CALL_LIMIT } from "./call-limit.js";
import { makeGitExec } from "./integration.js";
import { landingDriver, type LandingInterlocks, type Printed } from "./landing-driver.js";
import { follow, installPassReviewer, suppliedValues } from "./landing-reads.js";
import { installReviewScenarioHost } from "./review-closure-e2e.js";
import { installOpeningHost } from "./review-continuation-walk.js";
import { localPrepareRequest } from "./review-protocol.js";
import { withoutProjectionNotices } from "./review-result-reading.js";
import { readStoreRecord, seedProjectIdentity } from "./store/seed-store.js";

export const errandSlug = "landed-fix";
export const errandRepository = "owner/repo";
export const errandPull = 42;
export const errandPath = "src/landed.ts";
/** the routed obligation a sensitive change carries, as the session composes it for the lane */
export const errandStandardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1,
  retrigger: "full-final", rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };
export const errandRoutingFacts = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };

/**
 * how long one command of the session may take. a merge makes every read of its own and of its close, most of them in
 * processes, which Windows starts many times slower.
 */
const commandLimit = process.platform === "win32" ? 4 * CALL_LIMIT : CALL_LIMIT;

/** the lane's progress the session carries: the complete passes and the last concluded read */
export interface LaneProgress { completedPasses: number; attempts: { sourceId: string; outcome: string; reviewOperationId: string }[] }
const NO_PROGRESS: LaneProgress = { completedPasses: 0, attempts: [] };

/** open an Errand from the base, in the project's own checkout unless an option says otherwise */
async function openErrand(cwd: string, slug: string, ...options: string[]) {
  const opened = await runArcAnchored(["errand", "open", slug, ...options, "--intent", "Land the fix", "--json"], cwd);
  expect(opened.exitCode, opened.stdout + opened.stderr).toBe(0);
  return JSON.parse(withoutProjectionNotices(opened.stdout)) as { identity: { branch: string }; allocation: { checkoutPath: string } };
}

/**
 * a full-protection project with an Errand opened from its base, whose change is written and not yet committed.
 *
 * @param options - The review sources, one local source unless the case names others; the project's ceiling; the
 *   release interlocks, `manual` for both unless the case sets them; lines the project's settings hold beside these;
 *   whether the scenario host answers for reviews itself, with no pull-request reviewer in front of it; and a second
 *   Errand in flight, opened first since a checkout that holds one opens no other.
 */
export async function fullErrand(options: { sources?: readonly string[]; ceiling?: number; interlocks?: LandingInterlocks;
  settings?: string; withoutReviewer?: true; beside?: string; registerCleanup?(cleanup: () => Promise<void>): void } = {}) {
  const cwd = await createTempRepo("arc-landing-errand-");
  const registerCleanup = options.registerCleanup ?? onTestFinished;
  registerCleanup(() => cleanupTempDir(cwd));
  const run = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  const url = `https://github.com/${errandRepository}.git`;
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\nbranch.protection: full\n"
    + `review.standard_sources: [${(options.sources ?? ["delegated-agent"]).join(", ")}]\n`
    + `review.standard_max_passes: ${String(options.ceiling ?? 8)}\n${options.settings ?? ""}`);
  await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/user/*\n!.arc/user/.npmignore\n.arc/system/.internal/\n");
  await run("add", "-A");
  await run("commit", "-m", "Configure review and checks");
  await run("init", "--bare", "--initial-branch=main", origin);
  await run("remote", "add", "origin", url);
  await run("config", `url.${origin}.insteadOf`, url);
  await run("push", "origin", "main");
  if (options.interlocks !== undefined) {
    await run("config", "arc.commitInterlock", options.interlocks.commit);
    await run("config", "arc.pushInterlock", options.interlocks.push);
  }
  const identity = SlugSchema.parse("test-user");
  await seedProjectIdentity(cwd, identity);
  expect((await runArc(["store", "remote", "origin", "push"], cwd)).exitCode).toBe(0);
  const other = options.beside === undefined ? undefined : (await openErrand(cwd, options.beside, "--isolate")).allocation.checkoutPath;
  if (other !== undefined) registerCleanup(() => cleanupTempDir(other));
  const { identity: { branch } } = await openErrand(cwd, errandSlug);
  const saved = await readStoreRecord(cwd, identity,
    recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: errandSlug })));
  const owner = saved.reference.owner;

  const scenario = join(cwd, ".git", "scenario-host");
  const host = await installReviewScenarioHost({ directory: scenario, origin, branch, repository: errandRepository, pull: errandPull });
  const opening = await installOpeningHost(join(cwd, ".git", "opening-host"),
    { directory: scenario, pullUrl: `https://github.com/${errandRepository}/pull/${String(errandPull)}`, env: host.env });
  const reviewer = await installPassReviewer(join(cwd, ".git", "pass-reviewer"),
    { directory: join(cwd, ".git", "opening-host"), env: opening }, { repository: errandRepository, pull: errandPull });
  const files = { title: join(cwd, ".git", "title.txt"), body: join(cwd, ".git", "body.txt") };
  await writeFile(files.title, "Land the fix\n");
  await writeFile(files.body, "Lands the fix.\n");
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, errandPath), "export const landed = true;\n");
  await run("add", "-A");
  const { store } = createReviewCompositionContext({ cwd, exec: makeGitExec(cwd), workItem: owner });
  const env = { ...host.env, ...(options.withoutReviewer === true ? opening : reviewer.env) };
  return {
    cwd, origin, branch, other, host, reviewer, owner, env, git: run, head: () => run("rev-parse", "HEAD"),
    launches: async () => (await listReviewLaunches(store, owner)).map(({ value }) => value),
    criteriaPasses: () => listAdversarialPasses(store, owner, "criteria"),
    /** the Owner's stored review decisions, each with the key a stop or a launch names it by */
    decisions: async () => {
      const listed = await createReviewDecisionPort(store, owner).list();
      if (listed.status !== "complete") throw new Error(JSON.stringify(listed));
      return listed.records.map(({ value, reference }) => ({ ...value, key: reference.key }));
    },
    /** the head the host merged, read from the origin, since the merge closes the Errand's checkout */
    mergedHead: async () => {
      const [merge] = await host.merges();
      return git(cwd, ["--git-dir", origin, "rev-parse", `${merge ?? ""}^2`]);
    },
    session: (extra: NodeJS.ProcessEnv = {}) => errandSession({ cwd, env: { ...env, ...extra }, files, git: args => git(cwd, args), interlocks: options.interlocks }),
  };
}

export type ErrandFixture = Awaited<ReturnType<typeof fullErrand>>;

function errandSession(input: { cwd: string; env: NodeJS.ProcessEnv; files: { title: string; body: string };
  git(args: string[]): Promise<string>; interlocks: LandingInterlocks | undefined }) {
  const d = landingDriver({ cwd: input.cwd, env: input.env, files: input.files, git: input.git, anchored: true, timeout: commandLimit,
    ...(input.interlocks === undefined ? {} : { interlocks: input.interlocks }) });
  const gate: { kind: "change-gate" }[] = [];
  /** the lane request at the checkout's head, as the session composes it with the progress it holds */
  const request = async (errandAct: "push" | "merge" | undefined, progress: LaneProgress, extra: object = {},
    pullRequest = errandAct === "merge" ? errandPull : null) => ({
    schemaVersion: 1, ...(errandAct === undefined ? {} : { errandAct }), lane: "standard", frontlineActive: false,
    standardReview: errandStandardReview, ...progress, ...extra,
    target: { repository: errandRepository, pullRequest,
      headSha: await input.git(["rev-parse", "HEAD"]) } });
  return Object.assign(d, {
    /** the change gate's asks, which the workflow raises and no result prints */
    gate,
    /** the Owner approves the change at its gate, and the session commits it under the commit interlock */
    async approveChange(message: string): Promise<string> {
      gate.push({ kind: "change-gate" });
      return d.commit(message);
    },
    /** resolve the lane at the head, the review's entry before the push */
    lane: async (progress = NO_PROGRESS, extra: object = {}, exit: number | null = 0, pullRequest?: number): Promise<Printed> =>
      d.enter(["review", "resolve", "-"], await request(undefined, progress, extra, pullRequest), exit),
    /** resolve the push or the merge at the head, which reads the closure that act owes */
    act: async (errandAct: "push" | "merge", progress = NO_PROGRESS, extra: object = {}, exit: number | null = 0,
      pullRequest?: number): Promise<Printed> =>
      d.enter(["review", "resolve", "-"], await request(errandAct, progress, extra, pullRequest), exit),
  });
}

export type ErrandSession = ReturnType<typeof errandSession>;

/** review the head with one clean local pass, publish it, and keep the progress the session carries to its merge */
export async function reviewAndPublish(d: ErrandSession): Promise<LaneProgress> {
  const values = suppliedValues(d, { local: [], path: errandPath, routingFacts: errandRoutingFacts, launch: () => d.launch([], { purpose: "follow-up" }) });
  expect(await follow(d, await d.lane(), { values })).toMatchObject({ state: "advisory-complete", nextAction: "none" });
  const progress = { completedPasses: values.reads.length, attempts: values.reads.slice(-1).map(({ operationId, outcome }) =>
    ({ sourceId: "delegated-agent", outcome, reviewOperationId: operationId })) };
  expect(await follow(d, await d.act("push", progress), { values }), JSON.stringify(d.arms)).toMatchObject({ state: "pass-complete", nextAction: "none" });
  return progress;
}

/** the session commits the approved fix where the response authorizes it */
export function commitsErrandFix(f: ErrandFixture, d: ErrandSession) {
  return async (result: Printed): Promise<undefined> => {
    if (result.state === "ready-to-fix" && (await f.git("status", "--porcelain")) === "") {
      await writeFile(join(f.cwd, errandPath), "export const landed = false;\n");
      await f.git("add", errandPath);
      await d.commit("fix: correct the default");
    }
    return undefined;
  };
}
