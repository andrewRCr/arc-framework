/** exercise a hosted follow-up and its marks through separate CLI processes */
import { expect, it } from "vitest";
import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hostedCheckout, maxPasses, requestResult, slug, testTimeout } from "../helpers/hosted-admission-e2e.js";
import { invoke, launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { runArc, runArcWithStdin } from "./helpers.js";
import { RecordedReviewLaunchEnvelopeSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";

it("admits a complete hosted read on the moved head with the earlier marks and requires fresh marks after it", async () => {
  const f = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "delegated-agent, codex-pr");
  await f.git("reset", "--hard", f.readTarget.headSha);
  const original = await f.launchInput(f.readTarget.headSha);
  await invoke(f.cwd, ["review", "launch", "-", "--json"], { ...original, purpose: "criteria-walk",
    criteriaReaderUnavailable: true, localCodeReaderUnavailable: true });
  await f.git("reset", "--hard", f.headSha);
  const launch = { ...await f.launchInput(), marks: [], criteriaReaderUnavailable: true,
    localCodeReaderUnavailable: true };
  expect(await invoke(f.cwd, ["review", "launch", "-", "--json"], launch)).toMatchObject({
    payload: { criteriaMarks: "re-mark-after-read", launch: {
      criteria: original.marks, owedCodeRead: { sources: ["codex-pr"] },
    } },
  });
  const request = requestResult(await f.request({ launch }));
  expect(request.handle.admission).toMatchObject({ requestedCoverage: "complete", reviewTarget: { headSha: f.headSha } });
  await f.deliverReceipt({});
  const completed = await f.awaitReview(request.action);
  expect(JSON.parse(completed.stdout), completed.stdout + completed.stderr).toMatchObject({
    state: "clean", completion: { kind: "starting-point" },
  });
  const read = (await f.launches()).at(-1)?.value;
  expect(read).toMatchObject({
    criteriaMarking: "re-mark-after-read", criteria: original.marks, codeRead: { kind: "hosted" },
  });
  expect(await invoke(f.cwd, ["review", "launch", "-", "--json"], launch)).toMatchObject({
    payload: { criteriaMarks: "re-mark-after-read", launch: { id: read?.id } },
  });
  await witnessAfterAnotherMove(f, launch.sizedAt, original.marks);
}, testTimeout);

it("records fresh marks when a holding stop excuses an undispatched hosted read", async () => {
  const f = await hostedCheckout(undefined, maxPasses, "singleton", "codex-pr");
  const argv = ["review", "launch", "-", "--json"];
  const unavailable = { criteriaReaderUnavailable: true } as const;
  const initial = await f.launchInput();
  expect(await invoke(f.cwd, argv, { ...initial, ...unavailable, purpose: "criteria-walk" }))
    .toMatchObject({ state: "recorded" });
  await writeFile(join(f.cwd, "change.ts"), "export const value = false;\n");
  await f.git("commit", "-am", "Move before a read");
  const headSha = await f.git("rev-parse", "HEAD");
  const next = await f.launchInput(headSha);
  expect(await invoke(f.cwd, argv, { ...next, ...unavailable, marks: [] })).toMatchObject({
    payload: { criteriaMarks: "re-mark-after-read", launch: { owedCodeRead: { sources: ["codex-pr"] } } },
  });
  const offered = await f.stop({ schemaVersion: 1, action: "offer" });
  expect(offered.exitCode, offered.stdout + offered.stderr).toBe(0);
  const accepted = await f.stop({ schemaVersion: 1, action: "accept",
    offerReference: JSON.parse(offered.stdout).payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The hosted look.", reason: "Accept the unavailable read." } });
  expect(JSON.parse(accepted.stdout), accepted.stdout + accepted.stderr).toMatchObject({ state: "owner-accepted" });
  expect(await invoke(f.cwd, argv, { ...next, purpose: "marks-only" })).toMatchObject({
    state: "recorded", payload: { criteriaMarks: "re-marked" },
  });
}, testTimeout);

it.each([
  { review: "off", sources: "", exitCode: 0, result: { state: "recorded", payload: { criteriaMarks: "re-marked" } } },
  { review: "on", sources: "codex-pr", exitCode: 1, result: { error: { code: "invalid-input" } } },
])("takes new marks at a moved head with code review $review", async ({ sources, exitCode, result }) => {
  const f = await hostedCheckout(undefined, maxPasses, "singleton", sources);
  const argv = ["review", "launch", "-", "--json"];
  await invoke(f.cwd, argv, { ...await f.launchInput(), purpose: "criteria-walk", criteriaReaderUnavailable: true });
  for (const value of ["false", "null"]) {
    await writeFile(join(f.cwd, "change.ts"), `export const value = ${value};\n`);
    await f.git("commit", "-am", "Change the published code");
    const headSha = await f.git("rev-parse", "HEAD");
    const marked = await runArcWithStdin(argv, f.cwd, JSON.stringify({ ...await f.launchInput(headSha), purpose: "marks-only" }));
    expect(marked.exitCode, marked.stdout + marked.stderr).toBe(exitCode);
    expect(JSON.parse(marked.stdout)).toMatchObject(result);
  }
}, testTimeout);

it("keeps marks on an ordered local launch prepared directly after a moved head", async () => {
  const f = await hostedCheckout(undefined, maxPasses, "singleton", "codex-pr, delegated-agent");
  const original = await f.launchInput();
  const request = requestResult(await f.request({ launch: { ...original, purpose: "criteria-walk", criteriaReaderUnavailable: true } }));
  await f.deliverReceipt({});
  expect(JSON.parse((await f.awaitReview(request.action)).stdout)).toMatchObject({
    state: "clean", completion: { kind: "starting-point" },
  });
  await writeFile(join(f.cwd, "change.ts"), "export const value = false;\n");
  await f.git("commit", "-am", "Move with a different landing tree");
  const result = await f.prepareLocal({ coverageAdmission: { requestedCoverage: "complete" },
    routingFacts: { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" } });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ state: "ready", nextAction: "launch-review" });
  expect((await f.launches()).at(-1)?.value).toMatchObject({
    criteriaMarking: "re-mark-after-read", criteria: original.marks,
    codeRead: { kind: "local", orderedRead: { input: { difference: { commits: [f.headSha, await f.git("rev-parse", "HEAD")] } } } },
  });
}, testTimeout);

it("launches an Errand with derived sizing and records no criteria marks", async () => {
  const f = await hostedCheckout("base-advances-cleanly");
  const explicit = await f.launchInput();
  const sized = await invoke(f.cwd, ["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true });
  expect(sized).toMatchObject({ payload: { target: { baseRef: "main", diffBaseSha: f.mergeBase, headSha: f.headSha } } });
  expect(launchSizing(sized).sizedAt).toEqual(explicit.sizedAt);
  requestResult(await f.request({ launch: { ...explicit, ...launchSizing(sized) } }));
  const value = (await f.launches()).at(0)?.value;
  expect(value).toMatchObject({ binding: { kind: "errand", headSha: f.headSha }, codeRead: { kind: "hosted" } });
  expect(value).not.toHaveProperty("criteria");
  expect(value).not.toHaveProperty("criteriaMarking");
}, testTimeout);

it("carries marks separately from the gate that checks the new head's tree", async () => {
  const f = await hostedCheckout(undefined, maxPasses, "singleton");
  const original = await f.launchInput();
  const request = requestResult(await f.request({ launch: { ...original, criteriaReaderUnavailable: true } }));
  await f.deliverReceipt({});
  expect(JSON.parse((await f.awaitReview(request.action)).stdout)).toMatchObject({
    state: "clean", completion: { kind: "starting-point" },
  });
  await writeFile(join(f.cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verify: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["change.ts"], gate: "merge" } },
  }));
  await f.git("add", ".arc/system/arc-checks.yml");
  await f.git("commit", "-m", "Add the verification gate");
  await f.git("push", "origin", "HEAD:main");
  await f.git("fetch", "origin", "main");
  const head = await f.git("rev-parse", "HEAD");
  const launch = await invoke(f.cwd, ["review", "launch", "-", "--json"], { ...await f.launchInput(head), marks: [] });
  expect(launch).toMatchObject({ payload: { criteriaMarks: "carried", launch: { criteria: original.marks } } });
  const gate = await runArc(["check", "gate", "merge", "--all", "--json"], f.cwd);
  expect(gate.exitCode, gate.stdout + gate.stderr).toBe(0);
  expect(JSON.parse(gate.stdout)).toMatchObject({ result: { tree: await f.git("rev-parse", "HEAD^{tree}"),
    checks: [expect.objectContaining({ id: "verify", outcome: "passed" })] } });
}, testTimeout);

async function witnessAfterAnotherMove(f: Awaited<ReturnType<typeof hostedCheckout>>, readSizing: Awaited<ReturnType<Awaited<ReturnType<typeof hostedCheckout>>["launchInput"]>>["sizedAt"],
  previous: { locus: string; state: string; evidence: string; deviation: null }[]) {
  const gateReceipt = join(f.cwd, "gate-ran");
  await writeFile(join(f.cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verify: { command: [process.execPath, "-e", "require('node:fs').writeFileSync(process.argv[1], 'ran')", gateReceipt],
      inputs: ["change.ts"], gate: "merge" } },
  }));
  const marks = previous.map(mark => ({ ...mark, evidence: "test:follow-up", deviation: "Independent confirmation" }));
  const submission = { schemaVersion: 1, purpose: "marks-only", marks };
  const argv = ["review", "launch", "-", "--json"];
  const before = await f.launches();
  await f.git("commit", "--allow-empty", "-m", "Move again before witnessing the marks");
  const stale = await runArcWithStdin(argv, f.cwd, JSON.stringify({ ...submission, sizedAt: readSizing }));
  expect(stale.exitCode).toBe(1);
  expect(stale.stdout).toMatch(/head or branch moved since sizing/iu);
  expect(await f.launches()).toEqual(before);
  const headSha = await f.git("rev-parse", "HEAD");
  const { sizedAt } = await f.launchInput(headSha);
  const witness = RecordedReviewLaunchEnvelopeSchema.parse(await invoke(f.cwd, argv, { ...submission, sizedAt }));
  expect(witness).toMatchObject({ nextAction: "none", payload: { criteriaMarks: "re-marked", launch: {
    binding: { singleton: { headSha } }, criteria: marks,
  } } });
  expect(witness.payload.launch.id).not.toBe(before.at(-1)?.value.id);
  expect(witness.payload.launch).not.toHaveProperty("criteriaRead");
  expect(witness.payload.launch).not.toHaveProperty("codeRead");
  expect(witness.payload.launch).not.toHaveProperty("owedCodeRead");
  await expect(access(gateReceipt)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await f.dispatches()).toBe("request");
  const { artifacts, codeHead, ...approval } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  const refused = await f.recordAdversarial({ ...approval, workUnit: slug, launchId: witness.payload.launch.id });
  expect(refused.exitCode).toBe(1);
  expect(refused.stdout).toMatch(/did not admit a criteria read/iu);
}
