/**
 * run a landing step by step, each step in a fresh CLI process, and keep the ledger a landing report reads.
 *
 * every step the driver follows is the command the previous result printed: its continuation, a refusal's remedy, or
 * the step a result keeps beside its next one. a step no result names, such as an evaluator's launch or the
 * checkpoint the second workflow starts at, is an entry, recorded as one, so a case can show which steps it composed.
 * the ledger holds each Owner ask, counted when the Owner answers it, and each release, a commit or a push, which is
 * a stop where its interlock is `manual`.
 *
 * @module
 */
import { expect } from "vitest";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { runArcAnchored, runArcNoTty, runArcWithStdin } from "../e2e/helpers.js";
import { readResult } from "./review-closure-e2e.js";
import { continuationWalk, verbOf, type Continuation } from "./review-continuation-walk.js";
import { launchSizing, type LocalPreparePayload } from "./review-protocol.js";
import { withoutProjectionNotices, withResultJson } from "./review-result-reading.js";

type Result = { exitCode: number; stdout: string; stderr: string };
/** one CLI process a session ran: its arguments, what went to its stdin, and what it printed */
export interface CliCall { args: readonly string[]; stdin: unknown; result: Result }
/** one printed result, as its JSON reads */
export type Printed = Record<string, unknown> & { state?: string; status?: string; nextAction?: unknown;
  continuation?: Continuation & { kind?: string; remedy?: Continuation }; remedy?: Continuation; retry?: Continuation };

/** what the Owner decides at an ask */
export type LandingAskKind = "publication" | "merge" | "disposition" | "separation" | "accepted-stop" | "ceiling";
/** one Owner ask, with the head it was answered at where the result names one */
export interface LandingAsk { kind: LandingAskKind; headSha?: string }
/** a release the session makes, and whether its interlock stops it for the Owner */
export interface LandingRelease { kind: "commit" | "push"; stop: boolean }
/** one step of the landing: a command a result printed, an entry no result names, or a release */
export interface LandingStep { how: "printed" | "entry" | "release"; command: string }
/** a project's release interlocks, as the landing meets them */
export interface LandingInterlocks { commit: string; push: string }

/** the next action of a result that asks the Owner, where its continuation is not typed as a pause */
const LANDING_ASKS: Readonly<Record<string, LandingAskKind>> = {
  publish: "publication", "request-approval": "merge", "obtain-ceiling-override": "ceiling",
};
/** the next action of each result whose continuation waits on the Owner's decision */
const PAUSES: Readonly<Record<string, LandingAskKind>> = {
  "obtain-approval": "disposition", "accept-or-rerun": "separation", "obtain-owner-acceptance": "accepted-stop",
};

/** the command a result names next: its continuation, a refusal continuation's remedy, or its own remedy */
export function namedCommand(result: Printed): Continuation | undefined {
  const { continuation } = result;
  if (continuation?.kind === "remedy") return continuation.remedy;
  if (continuation !== undefined && continuation.kind === undefined) return continuation;
  return result.remedy;
}

/** the ask a result puts to the Owner, if any */
export function askOf(result: Printed): LandingAskKind | undefined {
  const action = typeof result.nextAction === "string" ? result.nextAction : "";
  if (result.continuation?.awaits === "owner-decision") {
    const kind = PAUSES[action];
    if (kind === undefined) throw new Error(`The driver names no ask for the pause before ${action}`);
    return kind;
  }
  return Object.hasOwn(LANDING_ASKS, action) ? LANDING_ASKS[action] : undefined;
}

function headOf(result: Printed): string | undefined {
  const payload = result.payload as { approvedHead?: unknown } | undefined;
  const head = payload?.approvedHead ?? result.headSha;
  return typeof head === "string" ? head : undefined;
}

/**
 * a driver over one checkout.
 *
 * @param input - The checkout, the environment its CLI runs in, the pull request's title and body files, the
 *   project's release interlocks, `manual` for both unless the case sets them, whether a command without input
 *   runs beneath an interactive shell's anchor, as an Errand's lifecycle commands read their session from, and what is
 *   told of each CLI process once it has ended.
 * @returns The steps, the ledger, and the clean evaluator protocol a landing's reads take.
 */
export function landingDriver(input: { cwd: string; env: NodeJS.ProcessEnv; files: { title: string; body: string };
  git(args: string[]): Promise<string>; interlocks?: LandingInterlocks; timeout?: number; anchored?: boolean; ran?(call: CliCall): Promise<void> }) {
  const interlocks = input.interlocks ?? { commit: "manual", push: "manual" };
  const options = { env: input.env, ...(input.timeout === undefined ? {} : { timeout: input.timeout }) };
  const spawn = async (args: string[], stdin?: unknown): Promise<Result> => {
    if (stdin !== undefined || args.includes("-")) {
      // a person's words go in as they are, and a request as its JSON
      return runArcWithStdin(args, input.cwd, typeof stdin === "string" ? stdin : stdin === undefined ? "" : JSON.stringify(stdin), options);
    }
    if (input.anchored !== true) return runArcNoTty(args, input.cwd, options);
    // the anchored shell merges a slow checkout's notices into the output a result is read from
    const result = await runArcAnchored(args, input.cwd, options);
    return { ...result, stdout: withoutProjectionNotices(result.stdout) };
  };
  const cli = async (args: string[], stdin?: unknown): Promise<Result> => {
    const result = await spawn(args, stdin);
    await input.ran?.({ args, stdin, result });
    return result;
  };
  const walk = continuationWalk({ cli, git: input.git, files: input.files });
  const steps: LandingStep[] = [];
  const asks: LandingAsk[] = [];
  const releases: LandingRelease[] = [];
  const release = (kind: LandingRelease["kind"], command: string) => {
    releases.push({ kind, stop: interlocks[kind] === "manual" });
    steps.push({ how: "release", command });
  };
  const verb = (argv: readonly string[]) => argv[0] === "arc" ? verbOf(argv.slice(1)) : argv.slice(0, 2).join(" ");

  /** run the command a result names, answering its ask with the values the Owner or the caller gives */
  async function next(result: Printed, values: Record<string, unknown> = {}, exit: number | null = 0): Promise<Printed | undefined> {
    const command = namedCommand(result);
    expect(command, `no command is named after ${JSON.stringify(result)}`).toBeDefined();
    const named = command as Continuation;
    const ask = askOf(result);
    if (ask !== undefined) asks.push({ kind: ask, ...(headOf(result) === undefined ? {} : { headSha: headOf(result) }) });
    if (named.argv[0] === "git") {
      expect(["push", "commit"], named.argv.join(" ")).toContain(named.argv[1]);
      await walk.follow(named);
      release(named.argv[1] as LandingRelease["kind"], named.argv.join(" "));
      // a result that names its re-run apart from its next step runs it once the step is done
      return result.retry === undefined ? undefined : step(result.retry, {}, exit);
    }
    return step(named, values, exit);
  }

  /** run one command a result prints, whichever of its members names it */
  async function step(command: Continuation, values: Record<string, unknown> = {}, exit: number | null = 0) {
    steps.push({ how: "printed", command: verb(command.argv) });
    return walk.follow(command, values, exit);
  }

  /** run the step a result keeps beside its next one, once that is done or in its place */
  async function again(result: Printed, values: Record<string, unknown> = {}, exit: number | null = 0): Promise<Printed | undefined> {
    expect(result.retry, `no return is named after ${JSON.stringify(result)}`).toBeDefined();
    return step(result.retry as Continuation, values, exit);
  }

  /**
   * take the coverage the author selects where a prepared read offers one, attest the evaluator's clean result and
   * reduce it, each from the command the previous result printed. the run takes an ID of its own unless one is given
   */
  async function finishRead(first: Printed, coverage: "complete" | "incremental", runId?: string) {
    let prepared = first;
    if (prepared.state === "coverage-required") {
      const { choices } = (prepared.payload as { coverageSelectionAction: { choices: { requestedCoverage: string }[] } })
        .coverageSelectionAction;
      prepared = await next(prepared, { coverageAdmission: choices.find(choice => choice.requestedCoverage === coverage) }) ?? {};
    }
    expect(prepared, JSON.stringify(prepared)).toMatchObject({ state: "ready", nextAction: "launch-review" });
    const payload = prepared.payload as LocalPreparePayload & { reviewerPayload: { readInput?: { trees: string[] } } };
    const attested = await next(prepared, { result: cleanResult(payload, runId ?? `read-${payload.operationId}`) });
    expect(attested, JSON.stringify(attested)).toMatchObject({ state: "attested-current" });
    expect(await next(attested ?? {})).toMatchObject({ nextAction: "none" });
    return payload;
  }

  /** run a step no result names, as the session composes it; a null exit accepts any status */
  async function enter(args: string[], stdin?: unknown, exit: number | null = 0): Promise<Printed> {
    steps.push({ how: "entry", command: verbOf(args) });
    return readResult(await cli(withResultJson(args), stdin), exit ?? undefined) as Printed;
  }

  /** commit what the session staged, a release under the commit interlock */
  async function commit(message: string): Promise<string> {
    await input.git(["commit", "-m", message]);
    release("commit", `git commit -m ${JSON.stringify(message)}`);
    return input.git(["rev-parse", "HEAD"]);
  }

  return {
    cwd: input.cwd, cli, next, again, take: step, runPrinted: walk.run, argvAtCheckout: walk.argvAtCheckout,
    enter, finishRead, commit, steps, asks, releases, arms: walk.arms,
    /** the stops the releases made, by kind */
    stops: () => releases.filter(entry => entry.stop).map(entry => entry.kind),
    /** the steps no result named */
    entries: () => steps.filter(entry => entry.how === "entry").map(entry => entry.command),

    /** stage a tracked file's removal and commit it under the commit interlock */
    async removeAndCommit(path: string, message: string): Promise<string> {
      await input.git(["rm", "--", path]);
      return commit(message);
    },

    /** push a branch no result names the push for, a release under the push interlock */
    async push(branch: string): Promise<void> {
      await input.git(["push", "origin", `HEAD:${branch}`]);
      release("push", `git push origin HEAD:${branch}`);
    },

    /** size the change at the head and compose the launch the author's criteria walk marks */
    async launch(marks: readonly object[], extra: Record<string, unknown> = {}) {
      const head = await input.git(["rev-parse", "HEAD"]);
      const sizing = await enter(["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true, target: {
        kind: "change-set", baseRef: "main", diffBaseSha: await input.git(["merge-base", "HEAD", "origin/main"]), headSha: head } });
      return { schemaVersion: 1, ...launchSizing(sizing), marks, ...extra };
    },
  };
}

export type LandingDriver = ReturnType<typeof landingDriver>;

/** the clean result an evaluator returns for a prepared read */
export function cleanResult(prepared: LocalPreparePayload, runId: string) {
  const { target, reviewerPayload } = prepared;
  return { status: "complete", result: "clean", findings: [], applicabilityId: null, disclosure: evaluatorDisclosure(),
    reviewRunId: runId, targetId: target.targetId, headSha: target.headSha, headTree: target.headTree,
    rubricVersion: reviewerPayload.guidance.rubricVersion, rubricDigest: reviewerPayload.guidance.rubricDigest,
    sourceDigest: reviewerPayload.sourceDigest, guidanceDigest: reviewerPayload.guidanceDigest,
    evaluatorIdentity: prepared.request.evaluatorIdentity };
}

/** a clean criteria read's result, as the criteria evaluator returns it, by the members a continuation asks for */
export function cleanCriteriaValues(): Record<string, unknown> {
  const { rubric, pass, stopReason } = adversarialPassFixture("criteria");
  return { rubric, pass, stopReason, report: "Every criterion is met at the launched head." };
}
