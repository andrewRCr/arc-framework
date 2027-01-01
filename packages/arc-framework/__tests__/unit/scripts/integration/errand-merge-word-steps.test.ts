/** every state a merge given ahead can end in, and that what each tells its reader to run is the request as it was submitted */
import { describe, expect, it } from "vitest";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { errandMergeOperationRefusal, ErrandMergeResultSchema, type ErrandMergeResult } from "../../../../src/scripts/integration/errand-merge.js";
import { errandLog, foreignEntry } from "../../../fixtures/merge-word-log.js";
import { again, mergeAfterLock, printed } from "../../../helpers/approved-errand.js";
import { allowed, failing, HEAD, oid, planned, realLock } from "../../../helpers/approved-merge.js";
import { ENDING, ending, givenAheadErrand, LATER, readLog, standing, WORD, word, type GivenAheadArranged } from "../../../helpers/given-ahead-errand.js";
import { behind, explaining, held, running, stops } from "../../../helpers/host-merge-answers.js";

type Errand = ReturnType<typeof givenAheadErrand>;
type FinalPlan = NonNullable<NonNullable<GivenAheadArranged["overrides"]>["readFinalPlan"]>;
type State = ErrandMergeResult["state"];
/** one way to end in a state; `admitted` says that the merge was let past its conditions by then */
interface Ending { name: string; state: State; arranged?: GivenAheadArranged; log?: Parameters<typeof givenAheadErrand>[0]; prepare?: (errand: Errand) => void; admitted?: true; mergesBase?: true }

const closure: ReviewClosure = { retired: [], blockers: [{ kind: "code-read-owed", headSha: HEAD, remedy: "Run the owed read." }] };
const planning = (change: (plan: ReturnType<typeof planned>) => object): GivenAheadArranged => ({ overrides: {
  readFinalPlan: (async asked => ({ ...planned(asked), ...change(planned(asked)) })) as FinalPlan } });
const landed = (errand: Errand): void => { errand.host.merged = true; };
const unclear = failing("The connection closed.");

const before: Ending[] = [
  { name: "no approval in the log", state: "approval-needed", log: readLog(null) },
  { name: "a read source", state: "approval-needed", log: { status: "read-source", remotes: ["upstream"] } },
  { name: "an unknown entry", state: "conditions-unread", log: readLog(`${standing}\n${foreignEntry(LATER, '{"type":"stop"}')}`) },
  { name: "a log that could not be read", state: "conditions-unread", arranged: { overrides: { readWordLog: unclear } } },
  { name: "a condition that failed", state: "approval-needed", arranged: { conditions: { readHostReview: async () => ({ state: "approval-required" }) } } },
  { name: "a condition that could not be read", state: "conditions-unread", arranged: { conditions: { readHostReview: unclear } } },
  { name: "an admission that could not be stored", state: "operation-failed", arranged: { overrides: { recordAdmission: unclear } } },
  { name: "a landing found at once", state: "merged", prepare: landed },
  { name: "a landing whose close failed", state: "merged", prepare: landed, arranged: { overrides: { closeGeneration: async () => ({ outcome: "error", detail: "Unreachable." }) } } },
  { name: "a landing beside a later Errand", state: "merged", prepare: errand => { landed(errand);
    errand.dependencies.readCurrentIdentity = async () => ({ ...errand.request.identity, generation: `errand-v1/example/${"f".repeat(32)}` }); },
  arranged: { overrides: { closeGeneration: async () => ({ outcome: "applied" }) } } },
  { name: "a failed look for a landing", state: "operation-failed", arranged: { overrides: { readMerged: unclear } } },
  { name: "an identity that could not be read", state: "operation-failed", arranged: { overrides: { readCurrentIdentity: unclear } } },
  { name: "a method that could not be read", state: "operation-failed", arranged: { overrides: { resolveMergeMethod: unclear } } },
  { name: "another head", state: "invalidated", prepare: ({ host }) => { host.head = oid("9"); } },
  { name: "another method", state: "invalidated", prepare: ({ dependencies }) => { const { resolveMergeMethod } = dependencies;
    dependencies.resolveMergeMethod = async (...asked) => ({ ...await resolveMergeMethod(...asked), method: "squash" } as Awaited<ReturnType<typeof resolveMergeMethod>>); } },
  { name: "an open review", state: "review-closure-open", arranged: { overrides: { readClosure: async () => closure } } },
  { name: "a base to merge in", state: "reconcile-base", mergesBase: true, arranged: planning(() => ({ plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" } })) },
  { name: "a head behind its base", state: "reconcile-base", mergesBase: true, arranged: { verdict: () => behind } },
  { name: "a generated file to rebuild", state: "reconcile-regenerable", mergesBase: true,
    arranged: planning(() => ({ plan: { state: "reconcile", nextAction: "reconcile-regenerable", rule: "regenerable-conflict" } })) },
  { name: "a conflict", state: "conflict", arranged: planning(() => ({ plan: { state: "blocked", reason: "conflict", paths: ["a.ts"], detail: "Conflict." } })) },
  { name: "a conflict to settle by hand", state: "conflict", mergesBase: true, arranged: planning(({ baseOid, observation }) => ({
    observation: { ...observation, feasibility: { state: "substantive-conflict", base: baseOid, head: HEAD, paths: ["a.ts"] } },
    plan: { state: "blocked", reason: "conflict", paths: ["a.ts"], detail: "Conflict." } })) },
  { name: "a plan the host has yet to answer", state: "host-pending", arranged: planning(() => ({ plan: { state: "blocked", reason: "host-pending", detail: "Pending." } })) },
  { name: "a plan the host refused", state: "host-refused", arranged: planning(() => ({ plan: { state: "blocked", reason: "host-refused", detail: "Refused." } })) },
  { name: "a check still running", state: "awaiting-checks", arranged: { verdict: () => held, ports: explaining({}, [running]) } },
  ...stops.map(({ name, arranged: { reading, lock, ports, checks, method = "merge", headContainsBase }, expected, evidence }): Ending => ({ name,
    // a check or a review that failed has the merge asked for, and every other stop is today's
    state: /check-failed|review-required/u.test(JSON.stringify(evidence)) ? "approval-needed" : expected.reason === "host-pending" ? "host-pending" : "host-rules-unmet", log: readLog(errandLog([ENDING, ending], [WORD, { ...word, method }])),
    arranged: { lock, ports, checks, method, headContainsBase, verdict: () => reading } })),
];

const pending = { ...allowed, verdict: "pending" as const, detail: "GitHub is still computing." };
const onceAdmitted: Omit<Ending, "admitted">[] = [
  { name: "a merge", state: "merged" },
  { name: "a refused merge", state: "host-refused", arranged: { refusal: "Merge refused." } },
  { name: "a send whose outcome is unknown", state: "merge-outcome-unknown", arranged: { overrides: { mergePinned: unclear } }, prepare: ({ host, dependencies }) => {
    const { readMerged } = dependencies;
    dependencies.readMerged = async asked => host.lifts > 0 ? unclear() : readMerged(asked);
  } },
  { name: "a send that failed", state: "operation-failed", arranged: { overrides: { mergePinned: unclear } } },
  { name: "a lock that could not be lifted", state: "operation-failed", arranged: { overrides: { releaseLock: unclear } } },
  { name: "a base that moved under the refusal", state: "merge-retry", arranged: { refusal: "Base branch was modified." }, prepare: ({ dependencies }) => {
    let refused = false;
    dependencies.readFinalPlan = async (asked, refusal) => { refused ||= refusal !== undefined; const plan = planned(asked), base = oid("a");
      return refused ? { ...plan, baseOid: base, observation: { ...plan.observation, feasibility: { state: "clean", base, head: HEAD },
        admission: { ...plan.observation.admission, base } } } : plan; };
  } },
  { name: "a verdict that turned pending", state: "host-pending", arranged: { verdict: ({ locked }) => locked ? allowed : pending } },
  { name: "a lock that could not be put back", state: "operation-failed", arranged: { verdict: ({ locked }) => locked ? allowed : pending },
    prepare: ({ unit }) => { realLock(unit); unit.dependencies.holdLock = unclear; } },
];
const after = onceAdmitted.map((each): Ending => ({ ...each, admitted: true }));

/** what a result tells its reader to run: its own step, and the one its close has left */
const steps = (result: ErrandMergeResult): string => JSON.stringify(["continuation" in result ? result.continuation : null, "close" in result ? result.close : null]);

/** every command line anywhere in what a result says to run */
function commandsIn(value: unknown): { argv: readonly string[]; stdin?: unknown }[] {
  if (typeof value !== "object" || value === null) return [];
  const own = "argv" in value && Array.isArray(value.argv) ? [value as { argv: string[]; stdin?: unknown }] : [];
  return [...own, ...Object.values(value).flatMap(commandsIn)];
}

async function reach({ log, arranged, prepare }: Ending) {
  const errand = givenAheadErrand(log, arranged);
  prepare?.(errand);
  return { errand, result: ErrandMergeResultSchema.parse(await errand.merge()) };
}

describe("what a merge given ahead tells its reader to run", () => {
  it.each([...before, ...after])("is the request as it was submitted after $name ($state)", async each => {
    const { errand: { request, completed, host, admitted }, result } = await reach(each);
    expect(result.state).toBe(each.state);
    expect(admitted).toHaveLength(each.admitted ? 1 : 0);
    const merges = commandsIn(JSON.parse(steps(result))).filter(({ argv }) => argv.slice(0, 3).join(" ") === "arc errand merge");
    if (each.mergesBase) {
      expect(merges).toEqual([expect.objectContaining({ argv: again, stdin: expect.objectContaining({ kind: "reconcile-base", request: completed }) })]);
    } else {
      expect(steps(result)).not.toMatch(/mergeMethod|policyFingerprint/u);
      for (const merge of merges) expect(merge).toMatchObject({ argv: again, stdin: request });
      if (result.nextAction === "retry" && "kind" in result.continuation && printed(result).argv[1] === "errand") expect(merges).toHaveLength(1);
    }
    if (!each.admitted) expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it("is the request as it was submitted in the line after the lock's command too", async () => {
    const { errand: { request }, result } = await reach(after.at(-1)!);
    expect(printed(result).argv).toEqual(["arc", "merge", "lock", "hold", "-"]);
    expect(mergeAfterLock(printed(result).text)).toEqual({ argv: again.join(" "), stdin: request });
  });

  it("is the request as it was submitted where the merge never started", () => {
    const { request } = givenAheadErrand();
    expect(printed(errandMergeOperationRefusal(request, "Not inside an ARC project."))).toMatchObject({ argv: again, stdin: request });
  });

  it("covers every state a result can have", () => {
    const states = ErrandMergeResultSchema.options.flatMap(arm => "options" in arm ? arm.options.flatMap(({ shape }) => [...shape.state.values]) : [...arm.shape.state.values]);
    expect([...new Set([...before, ...after].map(({ state }) => state))].sort()).toEqual([...new Set(states)].sort());
  });
});
