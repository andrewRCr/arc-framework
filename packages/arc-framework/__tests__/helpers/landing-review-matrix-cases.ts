/** the review histories a singleton and a full Errand can reach on either side of publication */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { readHeldAdditionalPass } from "../../src/lib/store/kinds/review/decision/held-additional-pass.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { makeGitExec } from "./integration.js";
import { cleanCriteriaValues, namedCommand, type LandingDriver, type Printed } from "./landing-driver.js";
import { commitsErrandFix, errandPath, errandPull, errandRepository, errandRoutingFacts, fullErrand, type LaneProgress } from "./landing-errand.js";
import { follow, ownerApproval, suppliedValues } from "./landing-reads.js";
import { branch, changedPath, commitsFix, marks, passReviewed, publish, publishApproved, reads, singleton, slug } from "./landing-singleton.js";
import { statusAction } from "./landing-review-matrix-steps.js";

export type Work = "a design unit" | "a full Errand";
export type Place = "before publication" | "with an open pull request";
const local = "delegated-agent";
const hosted = "codex-pr";
const reviewers = [
  { name: "no reviewers", sources: [], unavailable: false },
  { name: "a local reviewer", sources: [local], unavailable: false },
  { name: "one pull-request reviewer", sources: [hosted], unavailable: false },
  { name: "a local and a pull-request reviewer", sources: [local, hosted], unavailable: false },
  { name: "two pull-request reviewers", sources: [hosted, "coderabbit-pr"], unavailable: false },
  { name: "an unavailable local reviewer and a pull-request reviewer", sources: [local, hosted], unavailable: true },
] as const;
/** each decision's group picks the test file that walks it, so the runners share the cases */
const decisions = [
  ["unread", "no read or decision", "reads"],
  ["another", "a clean complete review and another chosen", "reads"],
  ["stop", "a stop before the first review", "limits"],
  ["fixed-stop", "a stop on findings with the approved fix made", "reads"],
  ["ceiling", "a major finding fixed at the complete review limit", "limits"],
] as const;
export type DecisionGroup = typeof decisions[number][2];
type Decision = typeof decisions[number][0];

/** a file too long to run whole takes only the cases with this many configured reviewers */
export type ReviewerCount = "at most one reviewer" | "two reviewers";
export const reviewerCount = (row: { reviewer: { sources: readonly string[] } }): ReviewerCount =>
  row.reviewer.sources.length > 1 ? "two reviewers" : "at most one reviewer";

export const reviewCases = (work: Work, place: Place) => reviewers.flatMap(reviewer => decisions.map(([decision, history, group]) => ({
  work, place, reviewer, decision, group, name: `${work} ${place}, ${reviewer.name}, ${history}`,
})));
export type ReviewCase = ReturnType<typeof reviewCases>[number];

export type OpenReview = "local review" | "pull-request review" | "criteria read" | "new criteria marks" |
  "additional review" | "ceiling approval" | "approved fix" | "fix review" | "pending review" | "findings";

export interface Rest {
  open: readonly OpenReview[];
  /** all open review work can wait for the pull request or the later marks step */
  canPublish: boolean;
  /** what only the merge waits for, open once there is a pull request */
  atMerge?: readonly OpenReview[];
  acceptedStop?: boolean;
  /** the session's local reader is gone and no launch has said so yet */
  readerLost?: true;
  reader?: "local" | "hosted" | "none";
}

const willRead = (decision: Decision) => decision === "another" || decision === "fixed-stop" || decision === "ceiling";
export const hasLocal = (row: ReviewCase) => !row.reviewer.unavailable && row.reviewer.sources.some(source => source === local);
const hasHosted = (row: ReviewCase) => row.reviewer.sources.some(source => source === hosted);
const unavailable = (value: boolean) => value ? { localCodeReaderUnavailable: true } as const : {};

interface SessionState {
  open: boolean;
  readerUnavailable: boolean;
  progress: LaneProgress;
  fixes?: object[];
  choice?: { result: Printed; key?: string; alternate?: Printed };
  reviewPastCeilingChosen?: boolean;
  /** the pull-request reviewer chosen where status offers more than one */
  source?: string;
}

/** set the project's review settings without adding a change under review */
async function configure(f: { cwd: string; git(...args: string[]): Promise<string> }, sources: readonly string[], ceiling: number) {
  const file = join(f.cwd, ".arc", "system", "arc-config.yml");
  await f.git("update-index", "--assume-unchanged", ".arc/system/arc-config.yml");
  const config = (await readFile(file, "utf8")).replace(/^review\.standard_sources:.*$/mu, `review.standard_sources: [${sources.join(", ")}]`)
    .replace(/^review\.standard_max_passes:.*$/mu, `review.standard_max_passes: ${String(ceiling)}`)
    .replace(/^review\.hosted_await_(?:timeout|initial_poll_interval)_seconds:.*\n/gmu, "");
  await writeFile(file, config + "review.hosted_await_timeout_seconds: 2\nreview.hosted_await_initial_poll_interval_seconds: 1\n");
}

export async function matrixWork(work: Work, registerCleanup: (cleanup: () => Promise<void>) => void) {
  if (work === "a full Errand") {
    const f = await fullErrand({ registerCleanup });
    await f.session().approveChange("fix: land the fix");
    return {
      ...f, d: f.session(), unit: false as const, mark: [] as typeof marks, path: errandPath, slug: undefined,
      configure: (sources: readonly string[], max: number) => configure(f, sources, max),
    };
  }
  const f = await singleton({ maxPasses: 8, registerCleanup });
  const { d, reviewer } = await passReviewed(f);
  return { ...f, d, reviewer, unit: true as const, branch, mark: marks, path: changedPath, slug,
    configure: (sources: readonly string[], max: number) => configure(f, sources, max) };
}
export type MatrixWork = Awaited<ReturnType<typeof matrixWork>>;

/** the current workflow inputs, including judgments only the session can make */
export function matrixSession(f: MatrixWork, state: SessionState) {
  const reader = unavailable(state.readerUnavailable);
  const target = async () => ({ repository: errandRepository, headRef: f.branch, headSha: await f.head() });
  const statusArgs = async () => ["review", "status", "--target", JSON.stringify(await target()),
    ...(!state.readerUnavailable ? [] : ["--local-code-reader-unavailable"]), ...(state.source === undefined ? [] : ["--source", state.source])];
  return {
    async status(ceilingOverride?: unknown) {
      return f.d.enter([...await statusArgs(),
        ...(ceilingOverride === undefined ? [] : ["--ceiling-override", JSON.stringify(ceilingOverride)])], undefined, null);
    },
    async publication() {
      if (!f.unit) return f.d.act("push", state.progress, reader, null, state.open ? errandPull : undefined);
      return f.d.enter(state.open ? ["review", "pre-publication", slug] : f.prePublication, undefined, null);
    },
    async merge() {
      return f.unit ? f.d.enter(["integrate", "checkpoint", slug], undefined, null) : f.d.act("merge", state.progress, reader, null);
    },
    async lane() { return f.unit ? this.publication() : f.d.lane(state.progress, reader, null, state.open ? errandPull : undefined); },
    async choose(producerId: string, viaStatus = false) {
      const { headSha } = await target();
      if (f.unit && !viaStatus) return chooseAtPublication(f, { headSha, producerId });
      const auth = { target: { repository: errandRepository, pullRequest: state.open ? errandPull : null, headSha },
        lane: "standard", completedPasses: 1, nextPass: 2, basis: { kind: "producer", producerId } };
      if (!f.unit && !state.open) return f.d.lane(state.progress, { ...reader, additionalPassAuthorization: auth }, null);
      return f.d.enter([...await statusArgs(), "--additional-pass", JSON.stringify(auth)], undefined, null);
    },
    values(findings = false) {
      const script = { severity: "major" as const, ...reader };
      const results = findings ? ["findings" as const] : [];
      if (f.unit) return reads(f, f.d, results, script);
      return suppliedValues(f.d, { ...script, local: results, path: f.path, routingFacts: errandRoutingFacts,
        launch: () => f.d.launch([], { purpose: "follow-up", ...reader }) });
    },
    async launch(purpose: "marks-only" | "criteria-walk" | "follow-up") {
      return f.d.enter(["review", "launch", "-"], await f.d.launch(f.mark, { purpose, ...(purpose === "marks-only" ? {} : reader) }), null);
    },
  };
}
export type MatrixSession = ReturnType<typeof matrixSession>;

/** earlier local history can be made once before the project changes its available readers */
export function earlierHistory(row: ReviewCase): ReviewCase {
  if (row.place !== "before publication" || row.decision === "unread") return row;
  return { ...row, reviewer: reviewers[1] };
}

export async function applyReviewers(f: MatrixWork, row: ReviewCase, state: SessionState) {
  const hostFirst = state.open && hasLocal(row) && hasHosted(row) && (row.decision === "unread" || row.decision === "ceiling");
  await f.configure(hostFirst ? [hosted, local] : row.reviewer.sources, row.decision === "ceiling" ? 1 : 8);
  state.readerUnavailable = row.reviewer.unavailable;
}

async function chooseAtPublication(f: Pick<Extract<MatrixWork, { unit: true }>, "cwd" | "d" | "prePublication" | "routingFacts">,
  basis: { headSha: string; producerId: string }) {
  const lanes = join(f.cwd, ".git", "extra-review.json");
  const additionalPassAuthorization = { headSha: basis.headSha, precedingProducerId: basis.producerId, completedPasses: 1, nextPass: 2 };
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target", additionalPassAuthorization } }));
  const index = f.prePublication.indexOf("--lanes") + 1;
  const chosen = await f.d.enter(f.prePublication.map((arg, i) => i === index ? lanes : arg), undefined, null);
  const returned = namedCommand(chosen);
  if (!returned?.supply?.some(({ path }) => path.join(".") === "rubric")) return chosen;
  return await f.d.next(chosen, await reads(f, f.d, [])(chosen), null) ?? {};
}

/** accept the exact offer for this head, including the approved fix or held pass the Owner decides to take */
export async function acceptStop(d: LandingDriver, values: ReturnType<MatrixSession["values"]>, terms?: object) {
  const offer = await d.enter(["review", "stop", "-"], { schemaVersion: 1, action: "offer", terms });
  expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered" });
  const accepted = await d.next(offer, await values(offer));
  expect(accepted, JSON.stringify(accepted)).toMatchObject({ state: "owner-accepted" });
}

/** run the publication and opening steps the workflow names, stopping before the next read */
export async function openPull(f: MatrixWork, session: MatrixSession, ask: Printed) {
  const values = session.values();
  const start = await publicationCommand(f, ask);
  const opened = await follow(f.d, start, { values, before: async result => result.state === "open" ? "stop" : undefined });
  expect(opened, JSON.stringify(opened)).toMatchObject({ state: "open" });
  return opened;
}

async function publicationCommand(f: MatrixWork, ask: Printed): Promise<Printed> {
  if (!f.unit || ask.nextAction === "push") return ask;
  return namedCommand(ask)?.argv.includes("--criteria-result") ? publish(f.d, ask) : publishApproved(f.d, ask);
}

/** arrange the publication prerequisites for a history that starts with an open pull request */
async function publishHistory(f: MatrixWork, state: SessionState) {
  const session = matrixSession(f, state);
  let ask = await session.publication();
  if (f.unit && state.readerUnavailable && ask.nextAction === "finish-review"
    && (ask.policy as Printed | undefined)?.state === "ready") {
    await session.launch("criteria-walk");
    ask = await session.publication();
  }
  const values = session.values();
  for (let step = 0; ask.state !== "act-ready" && step < 4; step += 1) {
    if (namedCommand(ask) === undefined) break;
    const next = await f.d.next(ask, await values(ask), null) ?? {};
    ask = next.state === "recorded" ? await session.publication() : next;
  }
  expect(ask.state, JSON.stringify(ask)).toBe("act-ready");
  const opened = await openPull(f, session, ask);
  state.open = true;
  return opened;
}

/** keep the evaluator receipt or the response that approved the sole fix, without taking its successor read */
async function firstRead(f: MatrixWork, state: SessionState, needsFinding: boolean, hostedOpening?: Printed) {
  const session = matrixSession(f, state);
  const values = session.values(needsFinding);
  const commit = f.unit ? commitsFix(f, f.d) : commitsErrandFix(f, f.d);
  let start = await firstReadEntry(f, session, state, hostedOpening);
  const action = statusAction(start);
  if (action !== undefined) start = { ...start, continuation: action };
  let producerId: string | undefined;
  const ended = await follow(f.d, start, { values, before: async result => {
    if (result.state === "requested") await f.reviewer.deliver(await f.head(), needsFinding ? f.path : undefined);
    if (result.state === "ready-to-fix") return "stop";
    const attempt = result.attempt as LaneProgress["attempts"][number] | undefined;
    if (attempt !== undefined) {
      state.progress = { completedPasses: 1, attempts: [attempt] };
      producerId = attempt.reviewOperationId;
    }
    return undefined;
  } });
  const concluded = ended.attempt as LaneProgress["attempts"][number] | undefined;
  if (concluded !== undefined) {
    state.progress = { completedPasses: 1, attempts: [concluded] };
    producerId = concluded.reviewOperationId;
  }
  const read = values.reads[0];
  if (read !== undefined) state.progress = { completedPasses: 1, attempts: [
    { sourceId: local, outcome: read.outcome, reviewOperationId: read.operationId },
  ] };
  if (!needsFinding) expect(ended.state, JSON.stringify(ended)).toMatch(/^(clean|advisory-complete)$/u);
  return { ended, values, commit, producerId: read?.operationId ?? producerId };
}

async function firstReadEntry(f: MatrixWork, session: MatrixSession, state: SessionState, hostedOpening?: Printed) {
  if (hostedOpening !== undefined && !f.unit) return await f.d.next(hostedOpening) ?? {};
  if (!f.unit || !state.open) return session.lane();
  if (hostedOpening !== undefined) return session.status();
  // the project enabled its local review after opening the pull request
  return f.d.enter(["review", "local", "prepare", "-"], { schemaVersion: 1, evaluatorIdentity: "reviewer-1",
    routingFacts: f.routingFacts, launch: await f.d.launch(f.mark, { purpose: "follow-up" }),
    coverageAdmission: { requestedCoverage: "complete" } });
}

async function recordStoppedUnitCriteria(f: MatrixWork, session: MatrixSession) {
  const launched = await session.launch("criteria-walk");
  expect(launched.state, JSON.stringify(launched)).toBe("recorded");
  const { launch } = launched.payload as { launch: { id: string; criteriaRead?: object } };
  if (launch.criteriaRead === undefined) return;
  const recorded = await f.d.enter(["review", "adversarial", "record", "-"], { schemaVersion: 1, workUnit: slug,
    activity: "criteria", launchId: launch.id, ...cleanCriteriaValues(), dispositions: [], ...ownerApproval });
  expect(recorded.state, JSON.stringify(recorded)).toBe("recorded");
}

async function finishApprovedFix(f: MatrixWork, read: Awaited<ReturnType<typeof firstRead>>,
  stop?: (terms: { fixes: object[]; withdrawals: object[] }) => Promise<void>) {
  const { ended, values, commit } = read;
  expect(ended.state, JSON.stringify(ended)).toBe("ready-to-fix");
  const set = (ended.payload as { fixAuthorization: { dispositionSetId: string; authorizedFindingIds: string[] } }).fixAuthorization;
  const fixes = [{ kind: "code", dispositionSetId: set.dispositionSetId, findingIds: set.authorizedFindingIds }];
  await stop?.({ fixes, withdrawals: [] });
  await commit(ended);
  const recorded = await f.d.next(ended, await values(ended), null);
  expect(recorded?.state, JSON.stringify(recorded)).toMatch(/^(singleton|errand)-advanced$/u);
  return fixes;
}

function historyPlan(row: ReviewCase) {
  const after = row.place === "with an open pull request";
  const limit = row.decision === "ceiling" ? 1 : 8;
  const earlyHosted = after && hasHosted(row) && (!hasLocal(row) || row.decision === "unread" || row.decision === "ceiling");
  const earlyOff = after && !hasHosted(row) && (row.decision === "unread" || row.decision === "ceiling");
  const priorLocal = willRead(row.decision) && !earlyHosted && !hasLocal(row)
    || row.decision === "stop" && row.reviewer.sources.length === 0;
  // either source may be listed first. a mixed project can have a PR before any look by listing the hosted source first.
  const sources = earlyHosted && hasLocal(row) ? [hosted, local] : row.reviewer.sources;
  const initial = priorLocal ? [...new Set([local, ...sources])] : sources;
  return { after, limit, earlyHosted, earlyOff, sources, initial };
}

async function recordEarlierReview(f: MatrixWork, row: ReviewCase, plan: ReturnType<typeof historyPlan>, state: SessionState,
  hostedOpening: Printed | undefined, beforeApprovedFix?: (state: SessionState) => Promise<void>) {
  state.readerUnavailable = willRead(row.decision) && !plan.earlyHosted ? false : row.reviewer.unavailable;
  if (row.decision === "stop") {
    const session = matrixSession(f, state);
    await acceptStop(f.d, session.values());
    if (plan.after && f.unit) await recordStoppedUnitCriteria(f, session);
  }
  const read = willRead(row.decision) ? await firstRead(f, state, row.decision !== "another", hostedOpening) : undefined;
  if (read !== undefined && row.decision !== "another") {
    const stop = row.decision === "fixed-stop" ? async (terms: { fixes: object[]; withdrawals: object[] }) => {
      await acceptStop(f.d, read.values, terms);
      await beforeApprovedFix?.(structuredClone(state));
    } : undefined;
    state.fixes = await finishApprovedFix(f, read, stop);
    state.progress.attempts = [];
  }
  // the open pull request starts at the checked fix, so the merge surface can read this review rather than a different head
  if (state.open && row.decision === "ceiling") await f.d.push(f.branch);
  return read?.producerId;
}

async function recordChoice(f: MatrixWork, state: SessionState, producerId: string | undefined) {
  if (producerId === undefined) throw new Error("The first complete review has no producer");
  const session = matrixSession(f, state);
  const result = await session.choose(producerId);
  const { store, projectId } = createReviewCompositionContext({ cwd: f.cwd, exec: makeGitExec(f.cwd), workItem: f.owner });
  const coordinates = { store, owner: f.owner, repositoryId: await projectId() };
  const readKey = async () => {
    const key = (await readHeldAdditionalPass(coordinates))?.reference.key;
    return typeof key === "string" ? key : undefined;
  };
  const key = await readKey();
  state.choice = { result, key };
  if (key === undefined && f.unit && state.open) {
    // keep the workflow refusal and use the exact-target route to establish the case where it accepts the same choice
    const alternate = await session.choose(producerId, true);
    state.choice = { result, alternate, key: await readKey() };
  }
}

/** set up earlier reviews with a local source when publication has yet to make the hosted sources eligible */
export async function setReviewHistory(f: MatrixWork, row: ReviewCase,
  beforeApprovedFix?: (state: SessionState) => Promise<void>): Promise<SessionState> {
  const plan = historyPlan(row);
  const state: SessionState = { open: false, readerUnavailable: row.reviewer.unavailable, progress: { completedPasses: 0, attempts: [] } };
  await f.configure(plan.earlyOff ? [] : plan.initial, plan.limit);
  let opening: Printed | undefined;
  if (plan.earlyHosted || plan.earlyOff) {
    opening = await publishHistory(f, state);
    await f.configure(plan.initial, plan.limit);
  }
  const producerId = await recordEarlierReview(f, row, plan, state, plan.earlyHosted ? opening : undefined, beforeApprovedFix);
  if (plan.after && (!state.open || row.decision === "fixed-stop")) await publishHistory(f, state);
  if (row.decision === "another") await recordChoice(f, state, producerId);
  await f.configure(plan.sources, plan.limit);
  state.readerUnavailable = row.reviewer.unavailable;
  return state;
}

function firstReader(row: ReviewCase, state: SessionState): NonNullable<Rest["reader"]> {
  if (hasLocal(row) && !(state.open && hasHosted(row) && row.decision === "unread")) return "local";
  return hasHosted(row) ? "hosted" : "none";
}

/** publication does not wait for what only the merge needs, which is open once there is a pull request */
export function waitsForMerge(state: Pick<SessionState, "open">, items: readonly OpenReview[], reader: Rest["reader"]): Rest {
  return state.open ? { open: items, canPublish: true, reader } : { open: [], canPublish: true, atMerge: items, reader };
}

/** the fix made at the limit is read first wherever a local reader can, and on the pull request it takes a further pass */
function firstCeilingRest(state: SessionState, reader: Rest["reader"]): Rest {
  if (reader === "local") return { open: ["fix review"], canPublish: state.open, reader };
  // a merge that has not been told the local reader is gone still names the fix's local read
  if (state.open && state.readerUnavailable) return { open: ["ceiling approval", "fix review"], canPublish: true, readerLost: true, reader };
  return state.open ? { open: ["ceiling approval"], canPublish: true, reader }
    : { open: ["fix review"], canPublish: false, readerLost: true, reader };
}

/** the history and the rules decide what remains, before any of the three answers are read */
export function firstRest(f: MatrixWork, row: ReviewCase, state: SessionState): Rest {
  if (row.decision === "stop" || row.decision === "fixed-stop") {
    const criteria = f.unit && row.decision === "stop" && !state.open;
    return { open: criteria ? ["criteria read"] : [], canPublish: !criteria, acceptedStop: true, reader: "none" };
  }
  const reader = firstReader(row, state);
  if (row.decision === "another") {
    // the read moves to the pull request where its reader runs there, and the unit's criteria read still comes first
    const criteria = f.unit && !state.open && reader === "hosted";
    return { open: ["additional review", ...(criteria ? ["criteria read" as const] : [])], canPublish: reader === "hosted" && !criteria, reader,
      ...(state.open && state.readerUnavailable ? { readerLost: true as const } : {}) };
  }
  // with review off only the author's marks follow the fix
  if (row.decision === "ceiling" && reader === "none") return waitsForMerge(state, f.unit ? ["new criteria marks"] : [], reader);
  if (row.decision === "ceiling") return firstCeilingRest(state, reader);
  if (reader === "local") return { open: ["local review"], canPublish: false, reader };
  if (f.unit && !state.open) return { open: ["criteria read", ...(reader === "hosted" ? ["pull-request review" as const] : [])],
    canPublish: false, reader };
  return reader === "hosted" ? { open: ["pull-request review"], canPublish: true, reader } : { open: [], canPublish: true, reader };
}
