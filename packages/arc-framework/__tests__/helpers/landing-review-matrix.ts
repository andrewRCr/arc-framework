/** compare each review surface and exercise its printed steps at each resting point in the landing */
import { afterAll, beforeAll, expect, it } from "vitest";
import { namedCommand, type Printed } from "./landing-driver.js";
import { acceptStop, applyReviewers, earlierHistory, firstRest, matrixSession, matrixWork, openPull, reviewCases, reviewerCount, setReviewHistory,
  waitsForMerge, type MatrixSession, type MatrixWork, type OpenReview, type Place, type Rest, type DecisionGroup, type ReviewCase, type ReviewerCount, type Work } from "./landing-review-matrix-cases.js";
import { object, omittedOwnerValues, printedSteps, runStep, snapshot, statusAction, stepKey, stepValues, storedState }
  from "./landing-review-matrix-steps.js";
import { suppliedInput, type Continuation } from "./review-continuation-walk.js";
import { withResultJson } from "./review-result-reading.js";
import { timeLimit } from "./time-limit.js";

const limit = 12;
// the longest case takes about 130 s on a hosted Linux runner and 180 s on a slow one; Windows runs these files 3 to 8 times slower
const caseTimeout = process.platform === "win32" ? timeLimit("derived1683412ms") : timeLimit("derived498789ms");
// the setup builds the work every case reads, so it takes a limit of its own at the same values
const setupTimeout = process.platform === "win32" ? timeLimit("derived1683412ms") : timeLimit("derived498789ms");

/**
 * a review before publication needs a local reader, a design unit whose only reader is local is read before it is
 * published, and swapping a project's reviewers during a review is not a landing step.
 */
const unreachable = (row: ReviewCase) => row.place === "before publication"
  ? !["unread", "stop"].includes(row.decision) && row.reviewer.sources.length > 0
    && !row.reviewer.sources.some(source => source === "delegated-agent")
  : row.work === "a design unit" && row.decision === "unread" && row.reviewer.name === "a local reviewer";

type Answers = Partial<Record<"status" | "publication" | "merge", Printed>>;
type SessionState = Awaited<ReturnType<typeof setReviewHistory>>;
type Failure = (surface: string, step: string, result: unknown) => void;
const arm = (result: Printed) => [result.state ?? result.status, result.nextAction].filter(value => value !== undefined).join(" / ");
const compact = (result: Printed) => ({
  arm: arm(result), error: result.error, reason: result.reason ?? object(result.payload).reason, detail: result.detail, policy: object(result.policy).state,
  closure: result.closure, routedObligation: result.routedObligation,
  criteriaMarksOwed: object(result.landingReads ?? object(result.payload).landingReads).criteriaMarksOwed,
  remedy: object(result.remedy).text, stdout: result.stdout, stderr: result.stderr,
});

function statusSettled(result: Printed) {
  return ["settled", "local-review-current"].includes(result.state ?? "") && object(result.routedObligation).state === "settled";
}

const publishReady = (result: Printed) => result.state === "act-ready" && ["push", "publish"].includes(String(result.nextAction));
const mergeReady = (result: Printed) => ["ready", "act-ready"].includes(result.state ?? "") && result.nextAction === "request-approval";

const descriptions: Record<OpenReview, RegExp> = {
  "local review": /local-(?:prepare|review)|review-(?:singleton-)?local|run-review|code-read-owed|local (?:code )?read|delegated-agent/iu,
  "pull-request review": /pull.request|hosted|deferredSources|code-read-owed/iu,
  "criteria read": /criteria-read-unfinished|criteria.walk|criteria (?:evaluator|read)|marks and.*read/iu,
  "new criteria marks": /criteriaMarksOwed|new mark|marks-only|re-mark/iu,
  "additional review": /additional-pass-owed|local-prepare|additionalPassAuthorization|heldPass|held (?:complete )?(?:pass|review)|additional (?:complete )?(?:pass|review)/iu,
  "ceiling approval": /another complete (?:pass|review)|complete hosted|complete pass|obtain-ceiling-override|approval-required|ceiling|past.*limit|(?:pass|review) limit|accepted-stop/iu,
  "approved fix": /response-unperformed|apply-fix|approved (?:fix|response)|fix.*(?:owed|unperformed)/iu,
  "fix review": /owed read|code-fix-read-owed|code fix.*read|fix check|read of the (?:approved )?fix/iu,
  "pending review": /code-read-pending|request.*pending|review.*pending|review-hosted-await|review-local-resume|pending.*review|review operation.*in progress/iu,
  "findings": /findings-undisposed|respond-to-findings|findings.*(?:need|disposition|reply)|review respond/iu,
};

function relevantEvidence(result: Printed) {
  return JSON.stringify({
    ...compact(result), payload: object(result.payload).closure, state: result.state, nextAction: result.nextAction, deferredSources: result.deferredSources,
    action: result.action, continuation: result.continuation, remedy: result.remedy, reviewFacts: result.reviewFacts,
  });
}

function checkAnswers(answers: Answers, rest: Rest, failure: Failure) {
  const { open, canPublish } = rest;
  const cleared = open.length === 0;
  const checks = [
    ["status", answers.status, statusSettled, cleared],
    ["publication", answers.publication, publishReady, cleared],
    ["merge", answers.merge, mergeReady, cleared],
  ] as const;
  for (const [surface, result, ready, expected] of checks) {
    if (result === undefined) continue;
    const allowed = surface === "publication" && canPublish && !cleared && ready(result);
    if (!allowed && ready(result) !== expected) {
      failure(surface, `expected ${expected ? "ready" : "open"} (${open.join(", ") || "settled"})`, compact(result));
    }
    if (open.length > 0 && !allowed && !handsOver(surface, result) && !open.some(kind => descriptions[kind].test(relevantEvidence(result)))) {
      failure(surface, `expected it to name ${open.join(" or ")}`, compact(result));
    }
    // only the session knows that its local reader is gone, and publication takes that from its launch
    if (surface !== "publication" || !rest.readerLost) checkReader(surface, result, rest, failure);
  }
  checkAcceptedStop(answers, rest, failure);
}

/** status can hand over to the publication command, whose own answer names what is open */
const handsOver = (surface: string, result: Printed) =>
  surface === "status" && namedCommand(result)?.argv.slice(1, 3).join(" ") === "review pre-publication";

function checkReader(surface: string, result: Printed, rest: Rest, failure: Failure) {
  if (rest.reader === undefined) return;
  const command = statusAction(result) ?? namedCommand(result);
  const match = /^arc review (local prepare|hosted request)\b/u.exec(command?.argv.join(" ") ?? "");
  if (match === null) return;
  const selected = match[1] === "local prepare" ? "local" : "hosted";
  if (selected !== rest.reader) failure(surface, `expected ${rest.reader} reader, got ${selected}`, compact(result));
}

function checkAcceptedStop(answers: Answers, rest: Rest, failure: Failure) {
  if (!rest.acceptedStop || answers.status === undefined || rest.open.length !== 0 || !statusSettled(answers.status)) return;
  if (!/acceptedStop|owner.accepted|accepted stop/iu.test(relevantEvidence(answers.status))) {
    failure("status", "expected the accepted stop to hold", compact(answers.status));
  }
}

/** a return, or a step naming the surface's own command, runs once what its answer names is done */
function returnsToSurface({ surface, path, command }: Probe): boolean {
  if (/(?:^|\.)retry$/u.test(path)) return true;
  const act = object(command.stdin).errandAct;
  const name = command.argv.slice(1, 3).join(" ");
  // status hands over to the publication command, which names the exact step
  if (surface === "status" && name === "review pre-publication") return true;
  if (name === "review resolve") return act === (surface === "publication" ? "push" : surface);
  return name === ({ status: "review status", publication: "review pre-publication", merge: "integrate checkpoint" } as Record<string, string>)[surface];
}

const malformed = (result: Printed) => /invalid|unexpected/u.test(String(object(result.error).code ?? (result.stderr === undefined ? "" : "unexpected")));

function refusal({ result, exitCode, stored }: ProbeOutcome, probe: Probe, rest: Rest): string | undefined {
  const { command, omitted } = probe;
  const report = JSON.stringify(result);
  if (rest.open.length > 0 && returnsToSurface(probe) && !malformed(result)) return undefined;
  if (omitted !== undefined && omitted.length > 0 && missingOwnerValues(result, omitted)) return undefined;
  if (["pending", "approval-required", "awaiting-approval", "awaiting-checks"].includes(result.state ?? "")
    && result.error === undefined) return undefined;
  if (!stored && printedSteps(result).some(step => stepKey(step.command) === stepKey(command))) return "named the identical step again";
  if (exitCode !== 0 || result.error !== undefined
    || /^(blocked|stale-target|invalidated|not-attestable|terminal-operation|terminal-failure|closure-open)$/u.test(result.state ?? "")) {
    return `refused (${String(exitCode)})`;
  }
  if (result.nextAction === "stop" && !/wait|Owner/iu.test(report)) return "stopped";
  return undefined;
}

function missingOwnerValues(result: Printed, omitted: readonly string[]) {
  const error = JSON.stringify(result.error ?? result.stderr ?? result.stdout);
  return error !== undefined && /invalid.input|invalid.arguments|required|missing|undefined/iu.test(error)
    && omitted.some(path => error.includes(path.split(".").at(-1) ?? path));
}

interface Probe { surface: string; path: string; result: Printed; command: Continuation; omitted?: readonly string[] }
type ProbeOutcome = Awaited<ReturnType<typeof runStep>> & { stored: boolean };

async function probeSteps(f: MatrixWork, session: MatrixSession, answers: Answers, rest: Rest, failure: Failure) {
  const saved = await snapshot(f.cwd);
  const seen = new Map<string, ProbeOutcome>();
  const probes = Object.entries(answers).flatMap(([surface, result]) => printedSteps(result).flatMap(step => {
    const base = { surface, result, ...step };
    const omitted = omittedOwnerValues(result, step);
    return omitted?.length === 0 ? [{ ...base, omitted }]
      : omitted === undefined ? [base] : [base, { ...base, omitted }];
  }));
  // run the version with no Owner reply first, so its mutation observation also covers identical requests elsewhere
  const noReply = probes.filter(probe => "omitted" in probe);
  const ordinary = probes.filter(probe => !("omitted" in probe));
  try {
    for (const probe of [...noReply, ...ordinary]) await probeOnce(f, session, saved, probe, seen, rest, failure);
  } finally {
    await saved.remove();
  }
}

async function probeOnce(f: MatrixWork, session: MatrixSession, saved: Awaited<ReturnType<typeof snapshot>>,
  probe: Probe, seen: Map<string, ProbeOutcome>, rest: Rest, failure: Failure) {
  const { command, omitted } = probe;
  const step = `${probe.path}${omitted === undefined ? "" : " without the Owner's values"} · ${command.argv.slice(0, 4).join(" ")}`;
  try {
    const supply = omitted === undefined ? command.supply : command.supply?.filter(({ path }) => !omitted.includes(path.join(".")));
    const values = await stepValues(session.values(), probe.result, { ...command, supply });
    const stdin = suppliedInput(command, values, omitted);
    const [program, ...args] = f.d.argvAtCheckout(command.argv);
    const key = JSON.stringify([program, program === "arc" ? withResultJson(args) : args, JSON.stringify(stdin) ?? ""]);
    // the publication approval closes the verification task first
    const close = command.argv[1] === "publish" ? object(probe.result.verificationTask).closeArgv as string[] | undefined : undefined;
    const outcome = await probeCommand(f, saved, seen, key, { ...command, stdin, supply: undefined }, close);
    const { result, stored } = outcome;
    const reason = refusal(outcome, probe, rest);
    if (reason !== undefined) failure(probe.surface, `${step} · ${reason}`, { ...compact(result), sent: stdin });
    // a step with no member to leave out is the approval itself, which its text says to obtain first
    if (omitted !== undefined && omitted.length > 0 && stored) {
      failure(probe.surface, `${step} · stored state changed without the Owner`, compact(result));
    }
  } catch (error) {
    failure(probe.surface, step, String(error));
  }
}

async function probeCommand(f: MatrixWork, saved: Awaited<ReturnType<typeof snapshot>>, seen: Map<string, ProbeOutcome>,
  key: string, command: Continuation, close?: readonly string[]) {
  const previous = seen.get(key);
  if (previous !== undefined) return previous;
  try {
    if (close !== undefined) await f.d.cli(close.slice(1));
    const before = await storedState(f.cwd);
    const ran = await runStep(f.d, command, {});
    const outcome = { ...ran, stored: before !== await storedState(f.cwd) };
    seen.set(key, outcome);
    return outcome;
  } finally {
    await saved.restore();
  }
}

async function audit(f: MatrixWork, session: MatrixSession, state: SessionState, rest: Rest, failure: Failure): Promise<Answers> {
  const surfaces = state.open ? ["status", "publication", "merge"] as const : ["status", "publication"] as const;
  const answers: Answers = {};
  for (const surface of surfaces) {
    try {
      answers[surface] = await session[surface]();
    } catch (error) {
      failure(surface, "read the answer", String(error));
    }
  }
  checkAnswers(answers, rest, failure);
  await probeSteps(f, session, answers, rest, failure);
  return answers;
}

async function advance(f: MatrixWork, session: MatrixSession, state: SessionState, rest: Rest, answers: Answers): Promise<Printed | undefined> {
  const { status = {}, publication = {} } = answers;
  const named = statusAction(status) ?? namedCommand(status);
  if (rest.canPublish && publishReady(publication) && (!state.open || rest.open.length === 0)) {
    return openPull(f, session, publication);
  }
  if (rest.readerLost && rest.open.includes("fix review") && !state.open) return session.launch("follow-up");
  if (rest.reader === "none" && rest.open.includes("additional review")) return stopHeldPass(f, session, state);
  if (rest.open.includes("ceiling approval") && !state.open) {
    if (f.unit) state.reviewPastCeilingChosen = true;
    return publication;
  }
  const choice = object(status.routedObligation);
  const stop = object(choice.stopRemedy).argv;
  if (Array.isArray(stop)) return takeReviewStep(f, session, status, choice.stopRemedy as Continuation);
  if (rest.open.includes("ceiling approval") && status.nextAction === "obtain-ceiling-override") {
    return approveAtCeiling(f, session, state, rest, status);
  }
  if (rest.open.includes("pending review")) {
    await f.reviewer.deliver(await f.head());
    if (status.nextAction !== "review-hosted-await") return undefined;
  }
  if (named?.argv.slice(1, 3).join(" ") === "review pre-publication") {
    // the publication command's own step carries the approval it asked for
    if (object(publication.policy).state === "approval-required") state.reviewPastCeilingChosen = true;
    return publishReady(publication) && rest.canPublish ? openPull(f, session, publication) : publication;
  }
  // status names itself again once its condition is met, and the session records the new marks it asks for
  if (object(choice.closureBlocker).kind === "criteria-marks-owed" && rest.open.includes("new criteria marks")) return session.launch("marks-only");
  const readers = object(choice.laterRead).sources;
  if (choice.action === undefined && state.source === undefined && Array.isArray(readers) && readers.length > 1) {
    state.source = String(readers[0]);
    return advance(f, session, state, rest, { ...answers, status: await session.status() });
  }
  if (named !== undefined && !statusSettled(status) && !unpublishedStatusRetry(state, status, named)) {
    return takeReviewStep(f, session, status, named);
  }
  if (status.nextAction === "run-review") return session.lane();
  return undefined;
}

/** with no reader left for the review the Owner chose, only a stop naming it lets the change go on */
async function stopHeldPass(f: MatrixWork, session: MatrixSession, state: SessionState): Promise<Printed> {
  await acceptStop(f.d, session.values(), { fixes: state.fixes ?? [], withdrawals: [], heldPass: state.choice?.key });
  return { state: "owner-accepted" };
}

function unpublishedStatusRetry(state: SessionState, status: Printed, command: Continuation) {
  return !state.open && status.reason === "status-unavailable" && command.argv.slice(0, 3).join(" ") === "arc review status";
}

async function approveAtCeiling(f: MatrixWork, session: MatrixSession, state: SessionState, rest: Rest, status: Printed) {
  if (rest.reader === "none") {
    await acceptStop(f.d, session.values(), state.fixes === undefined ? undefined : { fixes: state.fixes, withdrawals: [] });
    return { state: "owner-accepted" };
  }
  if (status.consequence === undefined) throw new Error("Status asked for a ceiling decision without the proposed grant");
  state.reviewPastCeilingChosen = true;
  const approved = await session.status(status.consequence);
  const command = statusAction(approved) ?? namedCommand(approved);
  return command === undefined ? approved : takeReviewStep(f, session, approved, command);
}

async function takeReviewStep(f: MatrixWork, session: MatrixSession, result: Printed, command: Continuation): Promise<Printed> {
  const values = session.values();
  let current = await f.d.take(command, await stepValues(values, result, command), null) ?? {};
  for (let i = 0; i < 8; i += 1) {
    const next = namedCommand(current);
    if (next === undefined || !["ready", "coverage-required", "attested-current", "offered"].includes(current.state ?? "")) return current;
    current = await f.d.take(next, await stepValues(values, current, next), null) ?? {};
  }
  throw new Error(`Review commands did not reach a resting point: ${JSON.stringify(compact(current))}`);
}

function nextRest(f: MatrixWork, row: ReviewCase, state: SessionState, previous: Rest, result: Printed): Rest {
  const attempt = result.attempt as SessionState["progress"]["attempts"][number] | undefined;
  const completedPasses = object(object(result.handle).admission).logicalPass;
  if (attempt !== undefined && typeof completedPasses === "number") state.progress = { completedPasses, attempts: [attempt] };
  // a local read returns no pass number, and the session's next request counts every read that has concluded
  else if (["clean", "advisory-complete"].includes(result.state ?? "")) {
    state.progress = { completedPasses: state.progress.completedPasses + 1, attempts: [] };
  }
  switch (result.state) {
    case "open": {
      state.open = true;
      const owed = previous.open.filter(item => item !== "criteria read");
      return { ...previous, open: [...owed, ...previous.atMerge ?? []], atMerge: undefined, canPublish: true, readerLost: undefined };
    }
    case "requested": return { open: ["pending review"], canPublish: true, reader: "hosted" };
    case "owner-accepted": return { open: [], canPublish: true, acceptedStop: true };
    case "recorded":
      if (object(result.payload).criteriaMarks === "re-marked") {
        return { ...previous, open: previous.open.filter(item => item !== "new criteria marks"), canPublish: true };
      }
      // the launch that says the local reader is gone leaves the fix's read to the pull request, as a complete review
      if (!previous.readerLost || !previous.open.includes("fix review")) return previous;
      return f.unit && row.decision === "ceiling" ? { open: ["ceiling approval"], canPublish: false, reader: "hosted" }
        : { open: ["pull-request review"], canPublish: true, atMerge: ["ceiling approval"], reader: "hosted" };
    case "clean":
    case "advisory-complete":
      return afterRead(f, row, state);
    default:
      // the approval is answered with the pass it now admits, which the workflow then runs
      if (!state.reviewPastCeilingChosen || !previous.open.includes("ceiling approval")) return previous;
      return previous.reader === "hosted" ? { ...previous, open: ["pull-request review"], canPublish: true }
        : { ...previous, open: ["local review"] };
  }
}

function afterRead(f: MatrixWork, row: ReviewCase, state: SessionState): Rest {
  if (row.decision === "ceiling" && !state.reviewPastCeilingChosen) {
    const { reader } = firstRest(f, row, state);
    // publication holds a design unit for the owed pass, and only the merge holds an Errand
    return f.unit && !state.open ? { open: ["ceiling approval"], canPublish: false, reader } : waitsForMerge(state, ["ceiling approval"], reader);
  }
  if (f.unit && row.decision === "ceiling") return waitsForMerge(state, ["new criteria marks"], undefined);
  if (f.unit && !state.open && row.decision === "unread") return { open: ["criteria read"], canPublish: false };
  return { open: [], canPublish: true };
}

async function walk(f: MatrixWork, row: ReviewCase, state: SessionState, failure: Failure) {
  checkChoice(state, failure);
  let rest = firstRest(f, row, state);
  let last: string | undefined;
  let pending: Printed | undefined;
  for (let i = 0; i < limit; i += 1) {
    const session = matrixSession(f, state);
    const answers = await audit(f, session, state, rest, (surface, step, result) =>
      failure(`rest ${String(i + 1)} ${surface}`, step, result));
    if (state.open && rest.open.length === 0 && mergeReady(answers.merge ?? {})) {
      const ask = answers.merge ?? {};
      const head = await f.head();
      const merged = await f.d.next(ask, await session.values()(ask), null);
      expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged" });
      const [commit] = await f.host.merges();
      expect(commit, "the host performed the merge").toBeDefined();
      expect(await f.git("--git-dir", f.origin, "rev-parse", `${commit ?? ""}^2`)).toBe(head);
      return;
    }
    const result = await walkFrom(f, session, state, rest, answers, pending, failure);
    const identity = JSON.stringify([await f.head(), arm(result), object(result.error).code,
      printedSteps(result).map(({ command }) => command.argv.slice(0, 4)), rest.open]);
    if (identity === last) throw new Error(`The walk repeated at ${JSON.stringify({ ...compact(result), status: compact(answers.status ?? {}) })}`);
    last = identity;
    pending = result.state === "requested" ? result : undefined;
    rest = nextRest(f, row, state, rest, result);
  }
  throw new Error(`The walk exceeded ${String(limit)} resting points`);
}

function checkChoice(state: SessionState, failure: Failure) {
  if (state.choice === undefined) return;
  const { key, alternate, result } = state.choice;
  if (key === undefined || alternate !== undefined) {
    failure("Owner's choice", "the workflow did not record the chosen additional review",
      { workflow: compact(result), alternate: alternate === undefined ? undefined : compact(alternate) });
  }
}

async function walkFrom(f: MatrixWork, session: MatrixSession, state: SessionState, rest: Rest, answers: Answers,
  pending: Printed | undefined, failure: Failure) {
  const first = await advance(f, session, state, rest, answers)
    ?? await continueAfterMissingStatusStep(f, session, state, rest, answers, pending, failure);
  if (first.state === "requested" && first !== pending) return first;
  const reviewEntry = first.state === "ready" && ["local-prepare", "hosted-request"].includes(String(first.nextAction));
  if (!reviewEntry && first.error === undefined && !["closure-open", "blocked", "requested"].includes(first.state ?? "")) return first;
  const command = namedCommand(first);
  if (command === undefined) return first;
  const result = await takeReviewStep(f, session, first, command);
  const returnedCriteria = command.argv.includes("--criteria-result");
  return publishReady(result) && (rest.canPublish || returnedCriteria) ? openPull(f, session, result) : result;
}

async function continueAfterMissingStatusStep(f: MatrixWork, session: MatrixSession, state: SessionState, rest: Rest,
  answers: Answers, pending: Printed | undefined, failure: Failure): Promise<Printed> {
  failure("status", `walk could not follow status for ${rest.open.join(", ") || "the settled head"}`, compact(answers.status ?? {}));
  if (rest.reader === "none" && rest.open.some(item => item === "additional review" || item === "ceiling approval")) {
    await acceptStop(f.d, session.values(), { fixes: state.fixes ?? [], withdrawals: [], heldPass: state.choice?.key });
    return { state: "owner-accepted" };
  }
  if (rest.open.includes("new criteria marks")) return session.launch("marks-only");
  // the workflow can still have a usable printed step. collect failures there and at any later resting point.
  const first = pending ?? (state.open ? answers.merge : answers.publication) ?? {};
  if (publishReady(first) || mergeReady(first)) {
    throw new Error(`The workflow offered to proceed with ${rest.open.join(", ")} still open.`);
  }
  return first;
}

export function reviewLandingMatrix(work: Work, place: Place, group: DecisionGroup, reviewers?: ReviewerCount) {
  let fixture: MatrixWork;
  let base: Awaited<ReturnType<typeof snapshot>>;
  const cleanups: (() => unknown)[] = [];
  const histories = new Map<string, History>();
  beforeAll(async () => {
    fixture = await matrixWork(work, cleanup => { cleanups.push(cleanup); });
    base = await snapshot(fixture.cwd);
  }, setupTimeout);
  afterAll(async () => {
    await base?.remove();
    for (const { saved, approvedFix } of histories.values()) {
      await saved.remove();
      await approvedFix?.saved.remove();
    }
    for (const cleanup of cleanups) await cleanup();
  });
  for (const row of reviewCases(work, place).filter(entry => entry.group === group && !unreachable(entry)
    && (reviewers === undefined || reviewerCount(entry) === reviewers))) {
    it(row.name, async () => {
      const failures: string[] = [];
      const failure: Failure = (surface, step, result) => failures.push(`${row.name} · ${surface} · ${step}\n${JSON.stringify(result)}`);
      try {
        await walk(fixture, row, await prepareCase(fixture, row, base, histories, failure), failure);
      } catch (error) {
        failure("history or walk", "reach the next resting point", { error: String(error), steps: fixture.d.arms.slice(-16) });
      }
      if (failures.length > 0) throw new Error(failures.join("\n\n"));
    }, caseTimeout);
  }
}

type SavedState = { state: SessionState; saved: Awaited<ReturnType<typeof snapshot>> };
type History = SavedState & { approvedFix?: SavedState };

async function prepareCase(f: MatrixWork, row: ReviewCase, base: Awaited<ReturnType<typeof snapshot>>,
  histories: Map<string, History>, failure: Failure) {
  if (row.place !== "before publication" || row.decision === "unread") {
    await base.restore();
    const state = await setReviewHistory(f, row, current => auditApprovedFix(f, current, failure));
    await reportUnavailableReader(f, row, state, failure);
    return state;
  }
  let history = histories.get(row.decision);
  if (history === undefined) {
    await base.restore();
    let approvedFix: SavedState | undefined;
    const state = await setReviewHistory(f, earlierHistory(row), async savedState => {
      approvedFix = { state: savedState, saved: await snapshot(f.cwd) };
    });
    history = { state, saved: await snapshot(f.cwd), approvedFix };
    histories.set(row.decision, history);
  }
  if (history.approvedFix !== undefined) {
    await history.approvedFix.saved.restore();
    const state = structuredClone(history.approvedFix.state);
    await applyReviewers(f, row, state);
    await auditApprovedFix(f, state, failure);
  }
  await history.saved.restore();
  const state = structuredClone(history.state);
  await applyReviewers(f, row, state);
  await reportUnavailableReader(f, row, state, failure);
  return state;
}

async function reportUnavailableReader(f: MatrixWork, row: ReviewCase, state: SessionState, failure: Failure) {
  if (!f.unit || state.open || !state.readerUnavailable || !["unread", "another"].includes(row.decision)) return;
  const launched = await matrixSession(f, state).launch(row.decision === "unread" ? "criteria-walk" : "follow-up");
  if (launched.state !== "recorded") failure("setup", "record the unavailable local reviewer", compact(launched));
}

async function auditApprovedFix(f: MatrixWork, state: SessionState, failure: Failure) {
  await audit(f, matrixSession(f, state), state, { open: ["approved fix"], canPublish: false, acceptedStop: true },
    (surface, step, result) => failure(`approved fix before its commit · ${surface}`, step, result));
}
