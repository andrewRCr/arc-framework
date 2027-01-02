/** a full Errand whose run was handed over through the CLI, with what its log says of the reviews it made and the stops it came to */
import { join } from "node:path";
import { expect } from "vitest";
import { git } from "../e2e/helpers.js";
import { AutonomyBoundaryResultSchema, type AutonomyBoundaryResult } from "../../src/lib/autonomy/boundary-result.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { AutonomyGrantSchema, writeAutonomyGrant, type AutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { addAutonomyEntry, parseAutonomyLog, type AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { makeGitExec } from "./integration.js";
import { errandPath, errandRepository, errandRoutingFacts, errandSlug, fullErrand, type ErrandFixture, type ErrandSession, type LaneProgress } from "./landing-errand.js";
import type { Printed } from "./landing-driver.js";
import { suppliedValues, type ReadScript } from "./landing-reads.js";
import { put } from "./store/shared-errand.js";

/** hand over an Errand's run to its merge ask, as a person's yes to the text printed first, and give its generation */
export async function handOver(d: Pick<ErrandSession, "cli">): Promise<string> {
  const shown = await d.cli(["autonomy", "set", "merge-ready", "--json"]);
  const { confirmation } = JSON.parse(shown.stdout) as { confirmation?: { id: string } };
  expect(confirmation, shown.stdout + shown.stderr).toBeDefined();
  const given = await d.cli(["autonomy", "set", "merge-ready", "--confirm", confirmation?.id ?? "", "--json"]);
  const { outcome, grant } = JSON.parse(given.stdout) as { outcome: string; grant?: { generation: string } };
  expect(outcome, given.stdout + given.stderr).toBe("applied");
  return grant?.generation ?? "";
}

/** let a suspended run go on once everything is as it was, and give its new generation */
export async function resumeRun(d: Pick<ErrandSession, "cli">): Promise<string> {
  const ran = await d.cli(["autonomy", "set", "merge-ready", "--json"]), { change, grant } = JSON.parse(ran.stdout) as { change?: string; grant?: { generation: string } };
  expect(change, ran.stdout + ran.stderr).toBe("resumed");
  return grant?.generation ?? "";
}

/** leave the Errand with its branch pushed, and take it up in a second clone of the project, where its run comes along */
export async function takeToAnotherClone(f: ErrandFixture, d: ErrandSession): Promise<ErrandSession> {
  const run = async (at: Pick<ErrandSession, "cli">, ...args: string[]) => {
    const ran = await at.cli([...args, "--json"]);
    expect(ran.exitCode, ran.stdout + ran.stderr).toBe(0);
    return ran.stdout;
  };
  await f.git("push", "origin", f.branch);
  await run(d, "errand", "leave", errandSlug, "--state", "paused");
  await run(d, "sync");
  const other = join(f.cwd, ".git", "second-clone"), url = `https://github.com/${errandRepository}.git`;
  await f.git("clone", "-q", f.origin, other);
  for (const [key, value] of [["arc.identity", "test-user"], ["user.name", "Test"], ["user.email", "test@example.test"],
    [`url.${f.origin}.insteadOf`, url], ["remote.origin.url", url]] as const) await git(other, ["config", key, value]);
  const there = f.session(other);
  await run(there, "store", "remote", "origin", "push");
  await run(there, "sync");
  const { allocation } = JSON.parse(await run(there, "errand", "materialize", errandSlug)) as { allocation: { checkoutPath: string } };
  return f.session(allocation.checkoutPath);
}

/** what an Errand's log holds, and a way to put an entry in it */
export function runLog({ cwd, owner }: Pick<ErrandFixture, "cwd" | "owner">) {
  const { store } = createReviewCompositionContext({ cwd, exec: makeGitExec(cwd), workItem: owner });
  const reference = recordReferences["work-item/autonomy-log"](owner);
  const read = async () => {
    const found = await store.read({ reference });
    return found.status === "ok" ? found.result.content : null;
  };
  const entries = async () => parseAutonomyLog(await read()).entries;
  return {
    read, entries,
    /** the launch of each review the run logged, in order, with the generation it went ahead under */
    reviews: async () => (await entries()).flatMap(entry => entry.type === "act" && entry.kind === "review" ? [{ launch: entry.target.launch, generation: entry.generation }] : []),
    /** each publication the run logged, in order, with what it was for and the generation it went ahead under */
    publications: async () => (await entries()).flatMap(entry => entry.type === "act" && entry.kind === "publish" ? [{ target: entry.target, generation: entry.generation }] : []),
    stops: async () => (await entries()).flatMap(entry => entry.type === "stop" ? [entry] : []),
    /** log an entry that another command of the run would, and give its ID */
    async add(entry: AutonomyEntry): Promise<string> {
      const added = addAutonomyEntry(await read(), entry, { at: new Date(), random: Math.random });
      if (added.status === "refused") throw new Error(added.condition);
      await put(store, reference, added.log);
      return added.id;
    },
  };
}

/** an Errand's stored grant, and a way to put another in its place */
export function storedGrant({ cwd, owner }: Pick<ErrandFixture, "cwd" | "owner">) {
  const { store } = createReviewCompositionContext({ cwd, exec: makeGitExec(cwd), workItem: owner });
  const reference = recordReferences["work-item/autonomy-grant"](owner);
  return {
    read: async (): Promise<AutonomyGrant> => {
      const found = await store.read({ reference });
      if (found.status !== "ok") throw new Error(JSON.stringify(found));
      return AutonomyGrantSchema.parse(JSON.parse(found.result.content));
    },
    put: (grant: AutonomyGrant) => put(store, reference, writeAutonomyGrant(grant)),
  };
}

/** ask a boundary as the session does, with the act-ready result it holds */
export async function askBoundary(d: Pick<ErrandSession, "cli">, boundary: "commit" | "publish" | "merge", result?: Printed): Promise<AutonomyBoundaryResult & { outcome: "answered" }> {
  const ran = await d.cli(["autonomy", "boundary", boundary, "-", "--json"], { schemaVersion: 1, ...result === undefined ? {} : { result } });
  const answered = AutonomyBoundaryResultSchema.parse(JSON.parse(ran.stdout));
  if (answered.outcome !== "answered") throw new Error(ran.stdout + ran.stderr);
  return answered;
}

/** the person's word on a stop or a decision, as the session passes it on */
export async function answer(d: Pick<ErrandSession, "cli">, entry: string, choice: "go-on" | "approve" | "end" | "reverse", words = "Yes, go on.") {
  const said = await d.cli(["autonomy", "answer", entry, choice, "--words", words, "--json"]);
  expect(said.exitCode, said.stdout + said.stderr).toBe(0);
  return JSON.parse(said.stdout) as Printed;
}

/** an Errand whose change is committed and whose run is handed over */
export async function grantedErrand(options: Parameters<typeof fullErrand>[0] = {}) {
  const f = await fullErrand(options), d = f.session();
  await d.approveChange("fix: land the fix");
  const generation = await handOver(d);
  return { f, d, generation, log: runLog(f) };
}

/**
 * the values a granted session gives the steps printed to it, with what each local read returns. where a read offers its
 * coverage, the session takes the difference alone, which is no complete pass
 */
export function runReads(d: ErrandSession, local: ReadScript["local"], judgment: Partial<ReadScript> = {}) {
  const values = suppliedValues(d, { ...judgment, local, path: errandPath, routingFacts: errandRoutingFacts, launch: () => d.launch([], { purpose: "follow-up" }) });
  const supply = async (result: Printed) => {
    const supplied = await values(result), { coverageSelectionAction: offered } = (result.payload ?? {}) as { coverageSelectionAction?: { choices: { requestedCoverage: string }[] } };
    return "coverageAdmission" in supplied ? { ...supplied, coverageAdmission: offered?.choices.find(choice => choice.requestedCoverage === "incremental") } : supplied;
  };
  return Object.assign(supply, { reads: values.reads });
}

/** the lane's request after a number of complete passes, whose reads review finds for itself */
export const after = (completedPasses: number): LaneProgress => ({ completedPasses, attempts: [] });

/** the stop a review result or refusal carries for the person */
export function stopOf(result: Printed): { entry: string; ask: string } {
  // a stop for a pass that nothing owes also names the look it would follow
  expect({ ...result.breakOut as object, unowedAfter: undefined }, JSON.stringify(result)).toEqual({ entry: expect.any(String), ask: expect.any(String) });
  return result.breakOut as { entry: string; ask: string };
}
