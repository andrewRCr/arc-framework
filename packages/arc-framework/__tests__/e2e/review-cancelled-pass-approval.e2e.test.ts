/** the ways past a held complete pass that was set up for the wrong evaluator */
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import type { Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, errandRoutingFacts, fullErrand } from "../helpers/landing-errand.js";
import { follow, suppliedValues } from "../helpers/landing-reads.js";
import type { LocalPreparePayload } from "../helpers/review-protocol.js";

// hosted Windows runs these about six times slower than Linux
const testTimeout = 360_000;
type Judgment = { additionalPassAuthorization: { completedPasses: number } };

/** an Errand whose recorded fix owes a complete pass over the limit, with that pass set up for the first evaluator */
async function heldPassSetUp() {
  const f = await fullErrand({ ceiling: 1 }), d = f.session();
  await d.approveChange("fix: land the fix");
  const launch = () => d.launch([], { purpose: "follow-up" });
  const commit = commitsErrandFix(f, d);
  const recorded = await follow(d, await d.lane(), {
    values: suppliedValues(d, { severity: "major", takesPassPastCeiling: true, local: ["findings"], path: errandPath,
      routingFacts: errandRoutingFacts, launch }),
    before: (result: Printed) => result.state === "errand-advanced" ? Promise.resolve("stop" as const) : commit(result),
  });
  const step = recorded.continuation?.stdin as { policyJudgment: Judgment };
  const prepare = async (stdin: object, evaluatorIdentity: string, exit: number | null = 0) => d.enter(["review", "local", "prepare", "-"],
    { ...stdin, evaluatorIdentity, routingFacts: errandRoutingFacts, launch: await launch() }, exit);
  const operation = ({ payload }: Printed) => {
    const { operationId, operationRef } = payload as LocalPreparePayload;
    return { schemaVersion: 1, operationId, operationRef };
  };
  const moveHead = async () => {
    const from = await f.head();
    await appendFile(join(f.cwd, errandPath), "export const later = true;\n");
    await f.git("commit", "-am", "fix: correct the later finding");
    expect((await d.cli(["check", "new-head", "--from", from, "--json"])).exitCode).toBe(0);
  };
  const first = await prepare(step, "first-evaluator");
  const finish = async (ready: Printed) => {
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", payload: { request: { evaluatorIdentity: "second-evaluator" },
      target: { headSha: await f.head() } } });
    await d.finishRead(ready, "complete");
    const { completedPasses } = step.policyJudgment.additionalPassAuthorization;
    expect(await d.act("push", { completedPasses: completedPasses + 1, attempts: [] })).toMatchObject({ state: "act-ready", closure: { blockers: [] } });
  };
  return { f, d, step, prepare, operation, moveHead, first, finish };
}

it("gives a cancelled pass to another evaluator on the fresh approval its refusal names", async () => {
  const { d, prepare, operation, moveHead, first, finish } = await heldPassSetUp();
  await d.enter(["review", "local", "cancel", "-"], operation(first));
  await moveHead();
  const owed = await d.act("push", { completedPasses: 1, attempts: [] }, {}, null);
  const refused = await prepare(owed.continuation?.stdin as object, "second-evaluator", null);
  const { code, message } = (refused as unknown as { error: { code: string; message: string } }).error;
  expect(code, message).toBe("invalid-input");
  const named = /adding (\{.*\}) to the request/u.exec(message)?.[1];
  await finish(await prepare({ schemaVersion: 1, coverageAdmission: { requestedCoverage: "complete" }, ...JSON.parse(named ?? "{}") as object }, "second-evaluator"));
}, testTimeout);

it("sets a pass up again in one step after its head moved", async () => {
  const { d, prepare, operation, moveHead, first, finish } = await heldPassSetUp();
  await moveHead();
  const stale = await d.enter(["review", "local", "resume", "-"], operation(first), null);
  expect(stale).toMatchObject({ state: "stale-target", nextAction: "prepare-current-target" });
  await finish(await prepare(stale.continuation?.stdin as object, "second-evaluator"));
}, testTimeout);
