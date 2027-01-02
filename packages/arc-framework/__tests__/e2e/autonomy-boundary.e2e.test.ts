/** a run at its boundaries through the built command: a held commit, its answer, the released commit and the publication */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { AutonomyBoundaryResultSchema, type AutonomyBoundaryResult } from "../../src/lib/autonomy/boundary-result.js";
import { AutonomyAnswerResultSchema } from "../../src/lib/autonomy/log-result.js";
import { AutonomySetResultSchema } from "../../src/lib/autonomy/set-result.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { AutonomyGrantSchema } from "../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { readyPush } from "../fixtures/autonomy-boundary.js";
import { errandRepository, ERRAND_TIMEOUT_MS, openErrand, primaryReference, resultJson } from "../helpers/store-errand-fixture.js";
import { runArcNoTty, runArcWithStdin } from "./helpers.js";

const ADDRESS = "https://github.com/example/project.git";
type Answered = Extract<AutonomyBoundaryResult, { outcome: "answered" }>;

/** a project where a run can be given, whose remote has a host's address */
async function projectWithRuns() {
  const repo = await errandRepository(), config = join(repo.root, ".arc", "system", "arc-config.yml");
  const kept = (await readFile(config, "utf8")).split("\n").filter(line => !/^(?:autonomy\.ceiling|review\.standard_sources):/u.test(line)).join("\n");
  await writeFile(config, `${kept.trimEnd()}\nautonomy.ceiling: merge-ready\nreview.standard_sources: [delegated-agent]\n`);
  await repo.git(["commit", "-am", "Let a run be given"]);
  await repo.git(["push", "origin", "main"]);
  await repo.git(["config", `url.${repo.remote}.insteadOf`, ADDRESS]);
  await repo.git(["config", "remote.origin.url", ADDRESS]);
  return repo;
}

it("holds a commit for its answer, releases it, and then releases its publication", async () => {
  const repo = await projectWithRuns();
  // nobody has chosen a commit setting here, and the push is released
  await repo.git(["config", "arc.pushInterlock", "on-workflow"]);
  const { checkout } = await openErrand(repo, "tidy-imports", "--intent", "Sort the imports.");
  const run = (args: string[], stdin?: unknown) => stdin === undefined ? runArcNoTty(["autonomy", ...args], checkout)
    : runArcWithStdin(["autonomy", ...args], checkout, typeof stdin === "string" ? stdin : JSON.stringify(stdin));
  const ask = async (boundary: string, request?: object, exitCode = 0) =>
    AutonomyBoundaryResultSchema.parse(resultJson(await run(["boundary", boundary, ...request === undefined ? [] : ["-"], "--json"], request === undefined ? undefined : { schemaVersion: 1, ...request }), exitCode));
  const told = async (boundary: string, request?: object): Promise<Answered> => {
    const result = await ask(boundary, request);
    if (result.outcome !== "answered") throw new Error(JSON.stringify(result));
    return result;
  };
  const { owner } = (await repo.read(primaryReference("tidy-imports"))).reference;
  const entries = async () => parseAutonomyLog((await repo.read(recordReferences["work-item/autonomy-log"](owner))).content).entries;

  expect(resultJson(await run(["boundary", "commit", "--schema"]), 0)).toMatchObject({ rootId: "urn:arc:schema:autonomy-boundary-request" });
  const question = AutonomySetResultSchema.parse(resultJson(await run(["set", "merge-ready", "--json"]), 1));
  if (question.outcome !== "confirmation-required") throw new Error(JSON.stringify(question));
  expect(question.preflight.commands).toContain("arc autonomy boundary");
  resultJson(await run(["set", "merge-ready", "--confirm", question.confirmation.id, "--json"]), 0);
  const { generation } = AutonomyGrantSchema.parse(JSON.parse((await repo.read(recordReferences["work-item/autonomy-grant"](owner))).content));

  await writeFile(join(checkout, "sorted.txt"), "a\nb\n");
  const parent = await repo.git(["rev-parse", "HEAD"], checkout), request = { changed: "```text\na\nb\n```", checks: [{ name: "unit", result: "passed" }] };
  expect(await ask("commit", { changed: "```text\na" }, 1)).toMatchObject({ outcome: "refused", reason: "open-text", remedy: { text: expect.stringContaining("```") } });
  expect(await entries()).toHaveLength(1);
  const held = await told("commit", request), [, stop] = await entries();
  expect(held).toMatchObject({ state: "stop", boundary: "commit", subject: { slug: "tidy-imports" }, checkoutPath: checkout, stop: { entry: stop?.id, kind: "progress", reason: "arc.commitInterlock is not set, which holds this commit." },
    continuation: { command: null, grantGeneration: null, waiting: [{ entry: stop?.id, answers: [{ choice: "approve" }, { choice: "end" }] }] }, recorded: { entries: [{ id: stop?.id, type: "stop", kind: "progress" }], grant: null } });
  expect(stop).toMatchObject({ type: "stop", boundary: "commit", head: parent });
  for (const part of ["**What changed**\n\n```text\na\nb\n```", "**Checks:** 1 passed (unit)", "1 new file, which `git diff HEAD` does not show: `sorted.txt`", "Do you approve committing this work?"]) expect(held.report).toContain(part);

  // without --json the same stop comes back with a label on each part, since only the first is for the person
  const again = await run(["boundary", "commit", "-"], { schemaVersion: 1, ...request });
  expect(again).toMatchObject({ exitCode: 0, stderr: "" });
  expect(again.stdout).toBe(`For the person, whole and unchanged:\n\n${held.report}\n\nFor this session: stop. ${held.continuation.text}\n- ${stop?.id ?? ""}: ${held.stop?.reason ?? ""}\n`
    + `  arc autonomy answer ${stop?.id ?? ""} approve --words -\n  arc autonomy answer ${stop?.id ?? ""} end --words -\n`);

  const approve = held.continuation.waiting[0]?.answers[0]?.command.slice(2) ?? [];
  expect(AutonomyAnswerResultSchema.parse(resultJson(await run([...approve, "--json"], "Yes, commit it.\n"), 0))).toMatchObject({ outcome: "answered" });
  const released = await told("commit");
  expect(released).toMatchObject({ state: "continue", stop: null, report: "", continuation: { command: ["git", "commit"], grantGeneration: generation }, recorded: { entries: [{ type: "act", kind: "commit" }] } });
  expect((await entries()).at(-1)).toMatchObject({ type: "act", target: { parent }, generation });

  await repo.git(["add", "sorted.txt"], checkout);
  await repo.git([...released.continuation.command?.slice(1) ?? [], "-m", "Sort the imports"], checkout);
  const head = await repo.git(["rev-parse", "HEAD"], checkout), result = readyPush(head), before = await entries();
  expect(await ask("publish", undefined, 1)).toMatchObject({ outcome: "refused", reason: "result-needed", remedy: { argv: ["arc", "review", "resolve", "-", "--json"] } });
  expect(await told("publish", { result })).toMatchObject({ state: "continue", report: "", recorded: null, continuation: { command: result.continuation.argv, stdin: result.continuation.stdin, grantGeneration: generation } });
  expect(await entries()).toEqual(before);
  expect(await ask("deploy", undefined, 1)).toMatchObject({ outcome: "error", error: { code: "locus.autonomy-boundary.input" } });
}, ERRAND_TIMEOUT_MS);

it("leaves an Errand that never had a grant at today's stops, with an overlap at its launch as advice and nothing written", async () => {
  const repo = await projectWithRuns(), { checkout: other } = await openErrand(repo, "sort-exports", "--intent", "Sort the exports.", "--isolate");
  const commitIn = async (checkout: string): Promise<string> => {
    await writeFile(join(checkout, "order.txt"), `${checkout}\n`);
    await repo.git(["add", "order.txt"], checkout);
    await repo.git(["commit", "-m", "Order them"], checkout);
    return repo.git(["rev-parse", "HEAD"], checkout);
  };
  await commitIn(other);
  // the check before an open says what overlaps, and nothing waits for a word on it
  expect(resultJson(await runArcNoTty(["errand", "check", "--target", "order.txt", "--json"], repo.root), 0)).toMatchObject({ overlaps: [{ workItem: "sort-exports", matchedPaths: ["order.txt"] }] });
  const { checkout } = await openErrand(repo, "tidy-imports", "--intent", "Sort the imports."), { owner } = (await repo.read(primaryReference("tidy-imports"))).reference;
  const run = async (args: string[], stdin?: object, exitCode = 0) => resultJson(stdin === undefined ? await runArcNoTty(["autonomy", ...args, "--json"], checkout) : await runArcWithStdin(["autonomy", ...args, "--json"], checkout, JSON.stringify(stdin)), exitCode);
  // a session that settles its approach first can show a plan with the run it would ask for, and nobody gives that run
  await writeFile(join(repo.root, ".git", "plan.md"), "Sort each group by its path.\n");
  expect(await run(["set", "merge-ready", "--plan", join(repo.root, ".git", "plan.md")], undefined, 1)).toMatchObject({ outcome: "confirmation-required" });

  const gate = AutonomyBoundaryResultSchema.parse(await run(["boundary", "commit"]));
  expect(gate).toMatchObject({ state: "stop", stop: { entry: null, kind: "progress", reason: "The change is complete, and its change gate comes before its commit." }, recorded: null, continuation: { command: null, waiting: [] } });
  const head = await commitIn(checkout), result = readyPush(head);
  const published = AutonomyBoundaryResultSchema.parse(await run(["boundary", "publish", "-"], { schemaVersion: 1, result }));
  expect(published).toMatchObject({ state: "continue", report: "", recorded: null, continuation: { command: result.continuation.argv, grantGeneration: null } });
  for (const answered of [gate, published]) expect(JSON.stringify(answered)).not.toMatch(/overlap/iu);
  for (const kind of ["work-item/autonomy-grant", "work-item/autonomy-log"] as const) await expect(repo.read(recordReferences[kind](owner))).rejects.toThrow();
}, ERRAND_TIMEOUT_MS);
