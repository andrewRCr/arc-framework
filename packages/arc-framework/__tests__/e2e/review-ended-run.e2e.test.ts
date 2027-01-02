/** an Errand whose grant ended partway: its next look waits for the change gate the run passed over, and takes no other ask after that */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { answer, grantedErrand, handOver, runLog, runReads } from "../helpers/granted-errand.js";
import type { Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, fullErrand, type ErrandSession } from "../helpers/landing-errand.js";
import { follow } from "../helpers/landing-reads.js";

// the cases took 10 to 40 s on a Linux machine; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
const PREPARE = ["review", "local", "prepare", "-"], REQUEST = ["review", "hosted", "request", "-"];
/** settings a person chose that release the commits and pushes of a run */
const RELEASED = { commit: "on-task-approval", push: "on-workflow" } as const;
const OWED = { diagnostics: [{ code: "autonomy-change-gate-owed", message: expect.stringContaining("The run of this Errand has ended") }],
  remedy: { argv: ["arc", "autonomy", "boundary", "publish"] } };

interface Boundary { state: string; report: string; stop: { entry: string; kind: string } | null; recorded: { entries: object[] } | null; continuation: { command: string[] | null } }
/** ask a boundary of the run, with the result that it takes where there is one */
async function boundary(d: Pick<ErrandSession, "cli">, name: "commit" | "publish", result?: Printed): Promise<Boundary> {
  const ran = await d.cli(["autonomy", "boundary", name, ...result === undefined ? [] : ["-"], "--json"], result === undefined ? undefined : { schemaVersion: 1, result });
  expect(ran.exitCode, ran.stdout + ran.stderr).toBe(0);
  return JSON.parse(ran.stdout) as Boundary;
}
/** end the run as a person's word does */
async function endRun(d: Pick<ErrandSession, "cli">): Promise<void> {
  const ran = await d.cli(["autonomy", "set", "task", "--json"]);
  expect(ran.exitCode, ran.stdout + ran.stderr).toBe(0);
}
const filled = async (step: Printed, values: (result: Printed) => Promise<Record<string, unknown>>) => ({ ...step.continuation?.stdin as Record<string, unknown>, ...await values(step) });

describe("a grant that ended after a commit it released", () => {
  it("has its local review ask for the change first, and then review and publication go ahead on that one answer", async () => {
    const f = await fullErrand({ interlocks: RELEASED }), d = f.session(), log = runLog(f);
    await handOver(d);
    expect(await boundary(d, "commit")).toMatchObject({ state: "continue", continuation: { command: ["git", "commit"] } });
    await d.commit("fix: land the fix");
    await endRun(d);
    const values = runReads(d, ["clean"]), lane = await d.lane(), request = await filled(lane, values), before = await log.read();
    expect(lane).toMatchObject({ state: "ready", nextAction: "local-prepare" });
    expect(await d.enter(PREPARE, request, null)).toMatchObject({ mode: "review-local-prepare", ...OWED });
    expect([await f.launches(), await log.read()]).toEqual([[], before]);

    const head = await f.head(), gate = await boundary(d, "publish");
    expect(gate).toMatchObject({ state: "stop", stop: { kind: "progress" }, recorded: { entries: [{ type: "stop" }] } });
    expect(gate.report).toMatch(/^\*\*task autonomy [^\n]*\n\n\*\*What stopped the run:\*\* The run of this Errand has ended, and no answer covers this change as it stands\./u);
    expect(gate.report).toContain("**Routine acts so far:** 1 commit (");
    expect(gate.report).toContain("fix: land the fix");
    expect(gate.report).toContain(`Do you approve this change as it stands at \`${head.slice(0, 12)}\`? A yes releases the review it still owes and, where it is not published yet, its publication once its local review is clean.`);
    await answer(d, gate.stop?.entry ?? "", "approve");

    const prepared = await d.enter(PREPARE, request);
    expect(await follow(d, prepared, { values })).toMatchObject({ state: "advisory-complete" });
    const ready = await d.act("push");
    expect(ready).toMatchObject({ state: "act-ready" });
    expect(await boundary(d, "publish", ready)).toMatchObject({ state: "continue", report: "", recorded: null, continuation: { command: ready.continuation?.argv } });
    expect(await d.next(await d.next(ready) ?? {})).toMatchObject({ state: "open", effect: "created" });
    expect(await f.launches()).toHaveLength(1);
    // no grant released the look or the publication, so the log holds no act for either
    expect([await log.reviews(), await log.publications()]).toEqual([[], []]);
    expect((await log.stops()).map(({ id }) => id)).toEqual([gate.stop?.entry]);
  }, testTimeout);

  it("has the review on its open change request ask the same, and then goes on", async () => {
    const f = await fullErrand({ sources: ["codex-pr"], interlocks: RELEASED }), d = f.session(), log = runLog(f), values = runReads(d, []);
    await handOver(d);
    await boundary(d, "commit");
    await d.commit("fix: land the fix");
    const opened = await follow(d, await d.act("push"), { values, before: async result => result.state === "open" ? "stop" : undefined });
    expect(opened).toMatchObject({ state: "open" });
    await endRun(d);
    const ready = await follow(d, opened, { values, before: async result => result.state === "ready" ? "stop" : undefined }), request = await filled(ready, values), before = await log.read();
    expect(await d.enter(REQUEST, request, null)).toMatchObject(OWED);
    expect([await f.launches(), await f.reviewer.requests(), await log.read()]).toEqual([[], 0, before]);

    const gate = await boundary(d, "publish");
    expect(gate).toMatchObject({ state: "stop", stop: { kind: "progress" } });
    await answer(d, gate.stop?.entry ?? "", "approve");
    const requested = await d.enter(REQUEST, request);
    expect(await follow(d, requested, { values, before: async result => {
      if (result.state === "requested") await f.reviewer.deliver(await f.head());
      return undefined;
    } })).toMatchObject({ state: "clean" });
    const [launched, ...others] = await f.launches(), { launch, ...again } = request;
    expect([launch, others]).toEqual([expect.any(Object), []]);
    // the head that is read is the one that counts, so its request is found again from a checkout that has gone on
    await writeFile(join(f.cwd, errandPath), "export const landed = true;\nexport const more = 1;\n");
    await f.git("add", errandPath);
    await d.commit("feat: add more");
    expect(await d.enter(REQUEST, { ...again, launchId: launched?.id }, null)).toMatchObject({ state: "requested" });
    expect(await f.launches()).toHaveLength(1);
    expect((await log.stops()).map(({ id }) => id)).toEqual([gate.stop?.entry]);
  }, testTimeout);
});

it("reads and publishes a fix with no other ask where the grant ended after a person approved it", async () => {
  const { f, d, log } = await grantedErrand(), values = runReads(d, ["findings", "clean"]), fix = commitsErrandFix(f, d);
  let asked = "";
  const read = await follow(d, await d.lane(), { values, before: async result => {
    if ("ask" in (result.payload as object | undefined ?? {}) && asked === "") {
      // the session logs the ask before it puts it to the person, and then what they said
      const noted = await d.cli(["autonomy", "note", "-", "--json"], { schemaVersion: 1, kind: "ask", stop: "gate", reason: "One finding waits for an answer.", imposedBy: "arc", decision: true, releasesFixes: true });
      expect(noted.exitCode, noted.stdout + noted.stderr).toBe(0);
      const { recorded, continuation } = JSON.parse(noted.stdout) as { recorded: { entries: { id: string }[] }; continuation: { text: string; waiting: { answers: { choice: string }[] }[] } };
      asked = recorded.entries[0]?.id ?? "";
      expect(continuation.waiting[0]?.answers.map(({ choice }) => choice)).toEqual(["approve", "go-on", "end"]);
      expect(continuation.text).toContain("Record approve where they approve fixes that the ask names");
      await answer(d, asked, "approve", "Fix it.");
      await endRun(d);
    }
    if (result.state === "ready-to-fix") expect(await boundary(d, "commit")).toMatchObject({ state: "continue", recorded: null });
    return fix(result);
  } });
  expect(read).toMatchObject({ state: "advisory-complete" });
  expect(asked).not.toBe("");
  const ready = await d.act("push", { completedPasses: 1, attempts: [] });
  expect(ready).toMatchObject({ state: "act-ready" });
  expect(await boundary(d, "publish", ready)).toMatchObject({ state: "continue", recorded: null });
  expect(await d.next(await d.next(ready) ?? {})).toMatchObject({ state: "open", effect: "created" });
  expect(await log.publications()).toEqual([]);
  const launches = await f.launches();
  expect(launches).toHaveLength(2);
  // the first look went by the grant, and the read of the fix by the person's answer
  expect((await log.reviews()).map(({ launch }) => launch)).toEqual([launches[0]?.id]);
  expect((await log.stops()).map(({ id }) => id)).toEqual([asked]);
}, testTimeout);
