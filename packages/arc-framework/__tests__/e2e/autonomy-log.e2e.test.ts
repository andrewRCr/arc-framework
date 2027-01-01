/** a run's log through the built command: a note, an ask with its answers, the answer, and the record that shows them all */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { AutonomyAnswerResultSchema, AutonomyNoteResultSchema, AutonomyShowResultSchema } from "../../src/lib/autonomy/log-result.js";
import { AutonomySetResultSchema } from "../../src/lib/autonomy/set-result.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { AutonomyGrantSchema } from "../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { errandRepository, ERRAND_TIMEOUT_MS, openErrand, primaryReference, resultJson } from "../helpers/store-errand-fixture.js";
import { runArcNoTty, runArcWithStdin } from "./helpers.js";

const ADDRESS = "https://github.com/example/project.git", PLAN = "Use the linter's own fix.\n";
const request = (members: object) => JSON.stringify({ schemaVersion: 1, ...members });
const DECIDED = request({ kind: "provisional", text: "The order of groups was open.", undecided: "How groups are ordered.", chosen: "By path.", setAside: "By length.", files: ["src/order.ts"] });
const ASK = request({ kind: "ask", stop: "gate", reason: "Three findings wait for an answer.", imposedBy: "arc", decision: true });
const FOUND = request({ found: "The fix needs a new column.", recommendation: "Leave the column out." });

it("logs a note, an ask and its answer, and shows the whole run", async () => {
  const repo = await errandRepository(), config = join(repo.root, ".arc", "system", "arc-config.yml");
  const kept = (await readFile(config, "utf8")).split("\n").filter(line => !/^(?:autonomy\.ceiling|review\.standard_sources):/u.test(line)).join("\n");
  await writeFile(config, `${kept.trimEnd()}\nautonomy.ceiling: merge-ready\nreview.standard_sources: [delegated-agent]\n`);
  await repo.git(["commit", "-am", "Let a run be given"]);
  await repo.git(["push", "origin", "main"]);
  await repo.git(["config", `url.${repo.remote}.insteadOf`, ADDRESS]);
  await repo.git(["config", "remote.origin.url", ADDRESS]);
  const { checkout } = await openErrand(repo, "tidy-imports", "--intent", "Sort the imports."), plan = join(repo.root, ".git", "plan.md");
  await writeFile(plan, PLAN);
  const run = (args: string[], stdin?: string) => stdin === undefined ? runArcNoTty(["autonomy", ...args], checkout) : runArcWithStdin(["autonomy", ...args], checkout, stdin);
  const note = async (stdin: string, exitCode = 0, ...flags: string[]) => AutonomyNoteResultSchema.parse(resultJson(await run(["note", "-", ...flags, "--json"], stdin), exitCode));
  const answer = async (args: string[], exitCode = 0, stdin?: string) => AutonomyAnswerResultSchema.parse(resultJson(await run(["answer", ...args, "--json"], stdin), exitCode));
  const show = async (...named: string[]) => AutonomyShowResultSchema.parse(resultJson(await run(["show", ...named, "--json"]), 0));
  const { owner } = (await repo.read(primaryReference("tidy-imports"))).reference;
  const entries = async () => parseAutonomyLog((await repo.read(recordReferences["work-item/autonomy-log"](owner))).content).entries;

  // the forms are printed with no Errand and no grant, and nothing is logged before there is one
  for (const [flags, id] of [[[], "autonomy-note-request"], [["--break-out"], "autonomy-break-out-request"]] as const)
    expect(resultJson(await run(["note", ...flags, "--schema"]), 0)).toMatchObject({ rootId: `urn:arc:schema:${id}`, schemas: { [id]: expect.any(Object) } });
  expect(await note(DECIDED, 1)).toMatchObject({ outcome: "refused", reason: "no-grant", subject: { slug: "tidy-imports" } });
  await expect(entries()).rejects.toThrow();

  const set = ["set", "merge-ready", "--plan", plan], asked = AutonomySetResultSchema.parse(resultJson(await run([...set, "--json"]), 1));
  if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
  expect(asked.preflight.commands).toEqual(expect.arrayContaining(["arc autonomy note", "arc autonomy answer"]));
  resultJson(await run([...set, "--confirm", asked.confirmation.id, "--json"]), 0);

  const decided = await note(DECIDED);
  if (decided.outcome !== "noted") throw new Error(JSON.stringify(decided));
  const [decision] = decided.recorded.entries;
  expect(decided).toMatchObject({ report: "", continuation: null, recorded: { entries: [{ type: "deviation", kind: "provisional" }], grant: null }, checkoutPath: checkout });
  const gate = await note(ASK);
  if (gate.outcome !== "noted") throw new Error(JSON.stringify(gate));
  const [stop] = gate.recorded.entries;
  expect(gate.report).toMatch(/^\*\*merge-ready autonomy[^\n]*\*\*\n\n\*\*To confirm or reverse\*\*[\s\S]*\n\n---$/u);
  expect(gate.continuation).toMatchObject({ grantGeneration: null, waiting: [{ entry: stop?.id, answers: [{ choice: "go-on" }, { choice: "end" }] }, { entry: decision?.id, answers: [{ choice: "confirm" }, { choice: "reverse" }] }] });

  // each command that was printed is the one that is taken, with the words on stdin
  const [waits, leads] = gate.continuation?.waiting ?? [], goOn = waits?.answers[0]?.command.slice(2) ?? [], confirm = leads?.answers[0]?.command.slice(2) ?? [];
  expect(await answer([stop?.id ?? "", "approve", "--words", "Yes."], 1)).toMatchObject({ outcome: "refused", reason: "not-offered", offered: waits?.answers });
  const said = await answer(goOn.slice(1), 0, "Fix the second one.\nLeave the rest.\n");
  expect(said).toMatchObject({ outcome: "answered", report: "", continuation: { waiting: [{ entry: decision?.id }] }, recorded: { entries: [{ type: "answer", kind: "go-on" }], grant: null } });
  expect(said.outcome === "answered" && said.continuation.grantGeneration).toBe(AutonomyGrantSchema.parse(JSON.parse((await repo.read(recordReferences["work-item/autonomy-grant"](owner))).content)).generation);
  expect(await answer(goOn.slice(1), 1, "Again.")).toMatchObject({ outcome: "refused", reason: "already-answered", answered: [{ choice: "go-on", text: "Fix the second one.\nLeave the rest." }] });
  expect(await answer(confirm.slice(1), 0, "Keep it.")).toMatchObject({ outcome: "answered", continuation: { waiting: [] } });

  // without --json each part is labelled, since only the first is for the person
  const found = await run(["note", "-", "--break-out"], FOUND);
  expect(found).toMatchObject({ exitCode: 0, stderr: "" });
  expect(found.stdout).toMatch(/^For the person, whole and unchanged:\n\n\*\*merge-ready autonomy[^\n]*\*\*\n\n\*\*What stopped the run:\*\* The fix needs a new column\.\n\n\*\*Recommended:\*\* Leave the column out\./u);
  expect(found.stdout).toMatch(/\n- [0-9a-f]{8}: The fix needs a new column\.\n {2}Recommended: Leave the column out\.\n {2}arc autonomy answer [0-9a-f]{8} go-on --words -\n/u);
  const [, outlet] = /\n {2}(arc autonomy answer [0-9a-f]{8} end --words -)\n\nRecorded: [0-9a-f]{8} \(stop: break-out\)\n$/u.exec(found.stdout) ?? [];
  const ended = await answer((outlet ?? "").split(" ").slice(3), 0, "Stop here.");
  expect(ended).toMatchObject({ outcome: "answered", continuation: { grantGeneration: null }, recorded: { entries: [{ kind: "end" }, { type: "change", kind: "ended" }], grant: { generation: expect.any(String) } } });

  const logged = await entries(), shown = await show(), text = await run(["show"]);
  if (shown.outcome !== "shown") throw new Error(JSON.stringify(shown));
  expect(logged.map(({ type }) => type)).toEqual(["change", "deviation", "stop", "answer", "answer", "stop", "answer", "change"]);
  expect(shown.log.entries.map(({ id, entry }) => [id, entry?.type])).toEqual(logged.map(({ id, type }) => [id, type]));
  expect(shown).toMatchObject({ workItem: { name: "tidy-imports", finished: false }, level: "task autonomy (next stop: the end of this step)", grant: { state: "none", because: "ended", versions: [{ grant: { plan: PLAN } }] }, log: { waiting: [] } });
  expect(text).toMatchObject({ exitCode: 0, stdout: `${shown.report}\n`, stderr: "" });
  for (const part of [`**The plan.** The run is held to it:\n\n\`\`\`text\n${PLAN}\`\`\``, "**Answer: go-on**", "Fix the second one. Leave the rest.", "**Change: ended**"]) expect(shown.report).toContain(part);
  expect(await show("tidy-imports")).toEqual(shown);
  const missing = await run(["show", "no-such-work"]);
  expect(missing).toMatchObject({ exitCode: 1, stdout: "" });
}, ERRAND_TIMEOUT_MS);
