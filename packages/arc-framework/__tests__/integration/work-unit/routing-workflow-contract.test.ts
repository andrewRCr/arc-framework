import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { listInbox } from "../../../src/lib/inbox/listing.js";
import { resolveQueueExecutionOffer } from "../../../src/lib/inbox/offer.js";
import { listErrandQueue } from "../../../src/lib/inbox/queue.js";
import { withoutEntry } from "../../../src/lib/inbox/entry-text.js";
import { routeEntry } from "../../../src/lib/inbox/route.js";
import { removeListed } from "../../helpers/entry-removal.js";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { personal, seedQueue, setQueue } from "../../helpers/inbox-queue.js";
import { saveList } from "../../helpers/inbox-route.js";
import { softWrappedPattern, softWrappedProse } from "../../helpers/soft-wrapped-prose.js";
import { success } from "../../helpers/store/suite-tools.js";

const root = resolve(import.meta.dirname, "../../../../..");

async function shipped(path: string): Promise<string> {
  const [packaged, project] = await Promise.all([
    readFile(resolve(root, "packages/arc-framework/arc", path), "utf8"),
    readFile(resolve(root, ".arc", path), "utf8"),
  ]);
  expect(project, path).toBe(packaged);
  return packaged;
}

function section(content: string, start: string, end?: string): string {
  const from = content.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  return content.slice(from, end === undefined ? undefined : content.indexOf(end, from));
}

async function rows(h: ReturnType<typeof createInboxHarness>, list: string) {
  const result = await listInbox({ list }, h.context);
  if (result.state === "refused") throw new Error(result.reason);
  return result.entries;
}

const method = "system/methods/route-discovered-work.md";
const drain = "system/workflows/arc/supplemental/drain-inbox.md";
const errand = "system/workflows/arc/supplemental/run-errand.md";
const inboxSkill = "system/.internal/skills/arc-inbox/SKILL.md";
const errandSkill = "system/.internal/skills/arc-errand/SKILL.md";
const housekeepSkill = "system/.internal/skills/arc-housekeep/SKILL.md";

describe("routing workflow contract", () => {
  it("moves activation folds before absorbing them and removes only settled entries at their listed version", async () => {
    const workflow = await shipped("system/workflows/arc/design-unit-lifecycle/activate-design-unit.md");
    const gate = section(workflow, "### 1) Pre-condition gate", "### 2)");
    expect(gate).toMatch(softWrappedProse("first, with `arc route` at its listed version, and copy nothing from one whose move is refused."));
    const removal = "`arc entry remove <id> --from <personal | list> --expected-version <version> --as <kind> --reason <text>`";
    expect(gate).toContain(removal);
    const ready = gate.indexOf("`arc status --json`");
    expect(ready).toBeGreaterThan(gate.indexOf("`arc route`"));
    expect(gate.indexOf(removal)).toBeGreaterThan(ready);
    expect(gate).toMatch(softWrappedProse("A moved entry has already left its source list."));
    expect(gate).toMatch(softWrappedProse("On a changed version, refresh the listing and settle the current entry."));
    expect(gate).toMatch(softWrappedProse("Re-run both listings and require the gate to pass before proceeding."));
    expect(gate).not.toContain("held or not");
  });

  it("checks the whole current entry when cleaning up earlier absorption in every planning mode", async () => {
    const workflow = await shipped("system/workflows/arc/design-unit-lifecycle/activate-design-unit.md");
    const cleanup = section(workflow, "### 5) Absorption-source cleanup", "\n---");
    expect(cleanup).not.toMatch(/arc-in-git|pm\.mode/u);
    expect(cleanup).toMatch(softWrappedProse("compare the entry as it is listed now with the plan. When the plan covers everything it says, remove it"));
    expect(cleanup).toContain("`arc entry remove <id> --from <personal | project> --expected-version <version> --as folded --reason <text>`");
    expect(cleanup).toMatch(softWrappedProse("Otherwise ask the design unit's owner what becomes of the rest."));
  });

  it("checks a work unit's inbound entries at each planning stage's start", async () => {
    const spec = await shipped("system/workflows/arc/create-spec.md");
    const [tasks, renderedTasks] = await Promise.all([
      readFile(resolve(root, "packages/arc-framework/arc/system/workflows/arc/generate-tasks.template.md"), "utf8"),
      readFile(resolve(root, ".arc/system/workflows/arc/generate-tasks.md"), "utf8"),
    ]);
    expect(renderedTasks).toBe(tasks);
    expect(section(tasks, "arc:", "---")).toContain("- route-discovered-work");
    const specStart = section(spec, "## Resolve depth & Class", "## Conduct discovery");
    expect(specStart).toContain("### Inbound entry check");
    expect(specStart.indexOf("](#inbound-entry-check)"), "entries settle before the readiness check")
      .toBeLessThan(specStart.indexOf("[assess-draft-readiness]"));
    expect(specStart.indexOf("](#inbound-entry-check)")).toBeGreaterThan(-1);
    expect(tasks.indexOf("## Inbound entry check"), "the entry check runs before the depth read")
      .toBeLessThan(tasks.indexOf("## Resolve depth & Class"));
    for (const workflow of [spec, tasks]) {
      const entryCheck = section(workflow, "Inbound entry check\n", "\n## ");
      expect(entryCheck).toContain("`arc inbox personal --target {name} --json`");
      expect(entryCheck).toContain("`arc inbox <list> --json`");
      expect(entryCheck).toContain("door: owner's planning pass");
      expect(entryCheck, "every entry settles at each check").not.toMatch(/\bdefer|held or not/iu);
      expect(entryCheck).toMatch(/\bcontinue\s+only\s+once\b[^.]*`clear`[^.]*\bpending\s+count\s+is\s+zero\b/iu);
      expect(entryCheck, "either source alone fires routing")
        .toMatch(/\bpending\s+count\s+is\s+nonzero\s+or\s+the\s+personal\s+listing\s+is\s+`named`/iu);
    }
    expect(section(spec, "## Finalize", "## Next Step"), "spec creation checks only at its start").not.toContain("#inbound-entry-check");
    expect(section(spec, "### Inbound entry check", "\n## "), "a rejection's reason has a home without a draft")
      .toMatch(/\bno\s+draft\b[^.]*`notes-\{name\}\.md`/iu);
    expect(tasks.indexOf("](#inbound-entry-check) first"), "entries settle before the dependency read")
      .toBeLessThan(tasks.indexOf("check whether dependencies are resolved"));
    expect(tasks.indexOf("](#inbound-entry-check) first")).toBeGreaterThan(-1);
    expect(section(tasks, "## Inbound entry check", "## Resolve depth & Class"), "a later arrival waits for the next gate")
      .toMatch(/\brouted\s+in\s+later\s+waits\s+for\s+activation's\s+pass,\s+or\s+for\s+verification's\s+when\s+the\s+design\s+unit\s+is\s+already\s+`Active`/iu);
    expect(section(tasks, "## Finalize the task list", "## Task List Format"), "task generation does not check again")
      .not.toContain("#inbound-entry-check");
    expect(section(tasks, "## Inbound entry check", "## Resolve depth & Class"), "dispositions outlive the draft")
      .toMatch(/\brejection\s+or\s+dismissal\b[^.]*`notes-\{name\}\.md`/iu);
  });

  it("reads a work unit's inbound list by its UID when the slug is a reserved inbox name", async () => {
    const packaged = (path: string) => readFile(resolve(root, "packages/arc-framework/arc", path), "utf8");
    for (const [path, read] of [["system/workflows/arc/create-spec.md", shipped], ["system/workflows/arc/draft-design.md", shipped],
      // A project may override this configurable method, so only its packaged default is pinned.
      ["system/methods/assess-draft-readiness.md", packaged],
      ["system/workflows/arc/design-unit-lifecycle/activate-design-unit.md", shipped],
      ["system/workflows/arc/design-unit-lifecycle/verify-design-unit.md", shipped],
      ["system/workflows/arc/generate-tasks.template.md", packaged]] as const) {
      const reads = (await read(path)).split(/\n\n/u).filter(block => /`arc inbox (?:\{name\}|<slug>|<list>)/u.test(block));
      expect(reads.length, path).toBeGreaterThan(0);
      for (const read of reads) {
        expect(read, path).toMatch(/\bUID\b[^.]*`personal`\s+or\s+`project`/u);
        expect(read, `${path}: the capture filter keeps the slug`).not.toMatch(/\bUID\s+in\s+place\s+of\s+`\{name\}`/u);
      }
    }
  });

  it.each(["create-spec.md", "design-unit-lifecycle/verify-design-unit.md"])("moves folds into the unit and removes settled entries by command in %s", async (path) => {
    const workflow = await shipped(`system/workflows/arc/${path}`);
    const check = section(workflow, path === "create-spec.md" ? "### Inbound entry check" : "door: owner's planning pass");
    const move = check.indexOf("`arc route`");
    const remove = check.indexOf("`arc entry remove <id> --from <personal | list>");
    expect(move).toBeGreaterThan(-1);
    expect(remove).toBeGreaterThan(move);
    expect(check).toMatch(softWrappedPattern(/with\s+`arc entry remove <id> --from <personal \| list>[^.]*listed row[^.]*outcome/u));
    expect(check).toMatch(softWrappedProse("An entry that moved elsewhere has already left its list"));
    expect(check).toMatch(softWrappedProse("refresh the listing and settle what it says now"));
  });

  it("takes inbox entries into planning through the unit's list and settles them in that pass", async () => {
    const strategy = await shipped("reference/strategies/arc/strategy-planning-module.md");
    const write = section(strategy, "## Shared-Inbox Write Discipline", "\n## ");
    expect(write).toMatch(softWrappedProse("A concern taken from either inbox moves to the design unit's list before planning takes in its text, and the same pass removes it from there once that text is saved."));
    const draft = await shipped("system/workflows/arc/draft-design.md");
    expect(draft).toMatch(softWrappedProse("an entry the draft takes in moves to the design unit's list first"));
    const tasks = await readFile(resolve(root, "packages/arc-framework/arc/system/workflows/arc/generate-tasks.template.md"), "utf8");
    expect(section(tasks, "## Inbound entry check", "## Resolve depth & Class")).toMatch(
      softWrappedProse("settle each source by the steps of [create-spec's inbound entry check][create-spec-inbound]"));
  });

  it("carries routing outcomes out through the routing verb, with no writer line or owner adoption", async () => {
    const binding = section(await shipped(method), "### Binding: carrying out outcomes");

    expect(binding).toContain("`arc route <id> --from <list> --expected-version <version> --to <destination>`");
    expect(binding).toMatch(softWrappedProse("`arc route --to <destination>`, with the entry on standard input"));
    expect(binding).toContain("`arc entry remove <id> --from <list> --expected-version <version> --as <kind> --reason <text>`");
    expect(binding).toMatch(softWrappedProse("a moved entry has already left its list"));
    expect(binding).toMatch(softWrappedProse("A `hold` into a started design unit is an entry like any other"));
    expect(binding).toMatch(softWrappedProse("no other record keeps an owner's-pass disposition, so give every entry a row"));
    expect(binding).toMatch(softWrappedProse("with a routing receipt for each move into or out of an inbox"));
    expect(binding).toMatch(softWrappedProse("Anyone removes from the project inbox and from a backlog stub's list"));
    expect(binding).toMatch(softWrappedProse("An entry of a shared list cannot go in favor of a personal one"));
    expect(binding).toMatch(softWrappedProse("with no `--section`: every such home has one section"));
    expect(binding).toMatch(softWrappedProse("no Errand carries it"));
    expect(binding).toContain("`survivor.home`");
    for (const retired of ["Inbound Buffer", "Writer line", "Named gap", "route-only", "owner adoption", "INBOX.USER",
      "planning-grooming", "grooming PR"]) {
      expect(binding).not.toContain(retired);
    }
  });

  it("uses the work-item selector binding for both homing figures and a backlog re-triage offer", async () => {
    const guidance = await shipped(method);
    const homing = section(guidance, "### Homing", "### Target lifecycle");
    const retriage = section(guidance, "**Drain re-triage:**", "**Cascade:**");

    for (const step of [homing, retriage]) {
      expect.soft(step).not.toContain("`arc inbox <slug> --json`");
      expect.soft(step, "Use the bound work-item selector at the read site").toMatch(
        /`arc inbox <list> --json`[^.]*\b(?:binding|UID)\b/iu);
    }
    expect(homing).toMatch(/pending count[^.]*oldest date/iu);
    expect(retriage).toContain("`retriage` offer");
    expect(retriage).toMatch(softWrappedProse("with the same stops as the triage"));
  });

  it("moves a hold with its confirmed Shapes and uses the owner's authority for edits and splits in place", async () => {
    const change = section(await shipped(method), "- **Routes:**", "- **Folding:**");
    const pickedStub = section(await shipped(drain), "**A backlog unit's own list**", "## Review");
    expect(change).toMatch(softWrappedProse("Give a `hold` its confirmed `_Shapes:_` in the move itself, with `--shapes`."));
    expect(change).toMatch(softWrappedProse("re-list the source, compare the entry with what was decided about it, and reconsider the route before retrying"));
    expect(change).toContain("`arc entry edit <id> --in <list> --expected-version <version>`");
    expect(change).toContain("`arc entry split <id> --in <list> --expected-version <version> --file <parts>`");
    expect(change).toMatch(softWrappedProse("only the owner in a design unit's list"));
    expect(pickedStub).toMatch(softWrappedProse("Only its owner edits or splits one there, so ask them."));
  });

  it("gives both drain doors the same stops and decides clear answers that match how the entry was filed", async () => {
    const classify = section(await shipped("system/methods/classify-design-unit.md"), "### Boundary tests");
    const guidance = await shipped(method);
    expect(guidance).toMatch(softWrappedProse("answers match how the entry was filed"));
    expect(guidance).toMatch(softWrappedProse("For a started unit its window must be `open`; for one nobody has started, nothing may be lost by waiting."));
    expect(guidance).toMatch(/Drain, routing a capture[^\n]*The drain's one ask/u);
    expect(guidance).toMatch(/Drain, re-triaging a backlog stub[^\n]*The same/u);
    expect(classify).toMatch(softWrappedProse("The agent settles it when all four answers are clear and match how the entry was filed."));
    expect(classify).toMatch(softWrappedProse("Anything else is the Owner's call, with all four answers shown"));
  });

  it("keeps a refused fold from copying text and reports a missing source after a saved fold", async () => {
    const fold = section(await shipped(method), "- **Folding:**", "- **Removal:**");
    expect(fold).toMatch(softWrappedProse("Work its text into the draft, spec or task list, save, and only then remove it from that list as `folded`."));
    expect(fold).toMatch(softWrappedProse("A refused move means that someone changed or started the entry: copy nothing from it."));
    expect(fold).toMatch(softWrappedProse("name both, or say that the second is not known, and ask which one keeps it."));
  });

  it("treats a removal that was refused as pending and checks it against the work already saved", async () => {
    const removal = section(await shipped(method), "- **Removal:**", "- **Dispositions table:**");

    expect(removal).toMatch(softWrappedProse("an `entry-gone` that names no new home and no text you folded"));
    expect.soft(removal).toMatch(/`changed-entry`[^.]*\bre-?list\b[^.]*\bcompar\w+\b[^.]*\balready\b/iu);
  });

  it("triages from one read and keeps disposition separate from execution", async () => {
    const workflow = await shipped(drain);
    const read = section(workflow, "### 1. Read the inbox", "### 2.");
    const plan = section(workflow, "### 2. Plan a place", "### 3.");
    const close = section(workflow, "### 7. Report and hand on");
    expect(read).toContain("Read `arc inbox personal --triage --json` once.");
    for (const field of ["undecided", "setApart", "queue", "units", "warnings"]) {
      expect(read).toContain(`- \`${field}\`:`);
    }
    expect(read).toMatch(/\| `in-flight` \| Leave it with the Errand named, which takes it out when it closes/u);
    expect(plan).toMatch(softWrappedProse("Count the answers against the entries, since a lookup can come back short, and repeat any that is missing."));
    expect(plan).toContain("four record questions for every entry");
    expect(plan).toMatch(softWrappedProse("compare the entry with those in its area that `arc inbox project --json` lists, and with the open Errands"));
    expect(plan).toMatch(softWrappedProse("commitment level, priority and cohort, and its `Class` when it is planned"));
    expect(plan).toContain("arc errand check --target <path>... --json");
    expect(workflow).toMatch(softWrappedProse("no branch, pull request, or merge carries it"));
    expect(close).toMatch(softWrappedProse("qualified ID as `fromInbox` and its version"));
    expect(close).toContain("`arc-session --errand --next`");
    expect(close).toContain("`plan.scratch.advisories`");
  });

  it("asks once about decisions and records only the answers as decided", async () => {
    const workflow = await shipped(drain);
    const ask = section(workflow, "### 3. Ask once", "### 4.");
    const route = section(workflow, "### 4. Carry it out", "## Review");
    const report = section(workflow, "### 7. Report and hand on");
    expect(ask).toMatch(softWrappedProse("all four record questions are clearly No and the entry was filed as an Errand"));
    expect(ask).toMatch(softWrappedProse("the entry was filed as spec-worthy, and the unit's `scopeWindow.window` is `open`"));
    expect(ask).toMatch(softWrappedProse("when you can say why nothing is lost by waiting"));
    expect(ask).toMatch(softWrappedProse("entries that still carry `Hold`, asked once about them as a group"));
    expect(ask).toMatch(softWrappedProse("Put all of it in one ask, grouped by design unit or by cause"));
    expect(ask).toMatch(softWrappedProse("When they asked to see every move first, put both."));
    expect(ask).toMatch(softWrappedProse("show the `retriage` offer that `arc inbox <list> --json` reports, with the unit's UID"));
    expect(route).toMatch(softWrappedProse("Just before a move to a started unit, read `arc status <slug> --json` again"));
    expect(route).toMatch(softWrappedProse("Under `pm.mode: external`, decided work goes where the project's convention says"));
    expect(route).toMatch(softWrappedProse("each move and edit the person answered about, and no other"));
    expect(route).toMatch(softWrappedProse("stays as it is, undecided, and comes up at the next triage"));
    expect(report).toMatch(softWrappedProse("each move made without asking, with its four answers and whose list it joined"));
    expect(report).toMatch(softWrappedProse("for an unstarted unit why nothing is lost by waiting"));
  });

  it("explains who can write and read when adding personal captures", async () => {
    const writing = section(await shipped(inboxSkill), "3. Write the entry.");
    expect(writing).toMatch(/\bARC\b[^.]*\bwrit\w*\b[^.]*\bonly\b[^.]*\bidentity\b/iu);
    expect(writing).toMatch(/\bread access\b[^.]*\bstate (?:remote|repository)\b[^.]*\bread\b[^.]*\bpublish\w*\b/iu);
  });

  it("reviews the project inbox in batches after personal triage", async () => {
    const workflow = await shipped(drain);
    const review = section(workflow, "### 5. Review the project inbox", "## Close");
    const report = section(workflow, "### 7. Report and hand on");
    expect(workflow.indexOf("## Review")).toBeGreaterThan(workflow.indexOf("## Triage"));
    expect(review).toContain("Read `arc inbox project --review --json`");
    expect(review).toMatch(softWrappedProse("Take ten at a time. Check each against the code, and recommend by the first row that fits"));
    expect(review).toMatch(softWrappedProse("say how many remain; await the person's answers before writing"));
    expect(review).toMatch(softWrappedProse("Add an `opening` when the entry has none"));
    expect(review).toContain('"clear":["Waits on"]');
    expect(review).toMatch(softWrappedProse("stays due. Nothing leaves without an answer."));
    expect(review).toMatch(softWrappedProse("Go on to the next ten while entries remain that this run has not asked about"));
    expect(review).toMatch(softWrappedProse("Ask about each at most once in a run."));
    expect(review).toMatch(softWrappedProse("back under half, the person stops, or all have been asked about"));
    expect(review).toMatch(softWrappedProse("say so and name the largest entries"));
    expect(report).toContain("four reports, from `reports` and `setApart`");
    expect(report).toContain("Then offer [`choose-errands`][choose-errands]");
    expect(await shipped(housekeepSkill)).toMatch(softWrappedProse("then reviews the project inbox: ten due entries at a time"));
  });

  it("confirms a drafting pass's edits are stored before it removes an inbound entry", async () => {
    const workflow = await shipped("system/workflows/arc/draft-design.md");
    const pass = section(workflow, "At loop-exit, assess", "**Coherence-consolidation");
    const steps = ["leave the dispositions table", "`arc check increment`", "`arc save`", "`arc status --json`", "](#capture-the-draft)",
      "then remove each entry", "re-assess"].map(step => pass.replace(/\s+/gu, " ").toLowerCase().indexOf(step));
    expect(steps, "each step is present").not.toContain(-1);
    expect(steps, "the edits are stored before an entry goes, and readiness is read last").toEqual([...steps].sort((a, b) => a - b));
    expect(pass).toMatch(softWrappedPattern(/before\s+removing\s+any\s+entry/iu));
    expect(pass, "bind the removal to the ID and version reviewed")
      .toMatch(softWrappedPattern(/`arc entry remove <id> --from <list> --expected-version <version> --as <kind> --reason <text>`[^.]*version\s+it\s+reviewed[^.]*settle\s+a\s+changed\s+one\s+again/u));
    expect(pass, "removal never waits for the finished draft's approval").toMatch(softWrappedPattern(/\bsave\s+approves\s+nothing\b/iu));
    expect(section(workflow, "\n## Capture the draft", "\n## Next Step"), "the check that pass borrows")
      .toMatch(softWrappedPattern(/`arc status --json`[^.]*\.[^.]*no\s+`files`\s+or\s+`copies`\s+entries[^.]*conflict\s+blocks/u));
  });

  it("reruns spec creation's alignment checks when a later amendment changes scope or technical choices", async () => {
    const [spec, activation, tasks] = await Promise.all([
      shipped("system/workflows/arc/create-spec.md"),
      shipped("system/workflows/arc/design-unit-lifecycle/activate-design-unit.md"),
      readFile(resolve(root, "packages/arc-framework/arc/system/workflows/arc/generate-tasks.template.md"), "utf8"),
    ]);
    const checks = section(spec, "## PROJECT-PRD alignment check", "## Write and save the spec");
    expect(checks, "the rule follows both checks it reruns").toMatch(/^## TECHNICAL-OVERVIEW alignment check[^]*^## Rerun on amendment$/mu);
    expect(section(checks, "## Rerun on amendment")).toMatch(softWrappedPattern(
      /\bchanges\s+the\s+spec's\s+scope\s+or\s+technical\s+choices\b[^.]*\blater\s+stage\b[^.]*\brerun\s+both\s+alignment\s+checks\b[^.]*\bbefore\s+saving\b/u));

    expect(section(tasks, "# Workflow: Generate Task List", "\n---\n"), "every spec edit in task generation takes it").toMatch(softWrappedPattern(
      /\bscope\s+or\s+technical\s+choices\s+also\s+\[reruns[^\]]*\]\(create-spec\.md#rerun-on-amendment\)\s+before\s+saving\b/u));
    expect(section(activation, "### 1) Pre-condition gate", "`arc save`"), "activation takes it before the save").toMatch(softWrappedPattern(
      /`fold`\s+that\s+changes\s+the\s+spec's\s+scope\s+or\s+technical\s+choices\s+also\s+\[reruns[^\]]*\]\[create-spec-rerun\]\s+before\s+it\s+is\s+saved\b/u));
    expect(activation).toContain("\n[create-spec-rerun]: ../create-spec.md#rerun-on-amendment\n");
  });

  it("moves a fold before saving its text and removes only after storage is confirmed", async () => {
    const fold = section(await shipped(drain), "**A fold**", "- **A merge**");
    const steps = ["moves the entry to the unit's list first", "work its text into the draft", "`arc check increment`",
      "`arc save`", "`arc status --json`", "Only then remove"].map(step => fold.replace(/\s+/gu, " ").indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(fold).toMatch(softWrappedProse("ready projection with no `files` or `copies` for that record"));
    expect(fold).toContain("as `folded`");
  });

  it("reports both copies when the last removal in a fold or merge refuses", async () => {
    const workflow = await shipped(drain);
    const merge = section(workflow, "**A merge**", "- **A late edit**");
    const report = section(workflow, "### 7. Report and hand on");
    expect(merge).toMatch(softWrappedProse("Then remove the other as `folded`, with `kept` as the one that stays and `keptVersion` as the version the edit returned."));
    expect(merge).toMatch(softWrappedProse("If the edit is refused, remove nothing."));
    expect(report).toMatch(softWrappedProse("the two places that now hold the text, or that the second is not known. Ask which one keeps it."));
    expect(report).toMatch(softWrappedProse("When the entry that was to stay has changed or gone, say that the other keeps its place"));
  });

  it("keeps a read-only remedy in triage and asks before writing a repair", async () => {
    const workflow = await shipped(drain);
    const read = section(workflow, "### 1. Read the inbox", "### 2.");
    const queue = section(workflow, "### 6. Queue what runs next", "### 7.");
    expect(read).toMatch(softWrappedProse("Run a remedy that only reads at once. One that writes belongs in the ask"));
    expect(queue).toMatch(softWrappedProse("if it now lists, or is refused at another `foundVersion`, take it back to them"));
    expect(queue).toMatch(softWrappedProse("pass that `foundVersion` as `expectedVersion`, and give every member its entry's version"));
  });

  it("reconciles qualified queue members when moves and removals landed before an interrupted drain", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    const dispatch = section(workflow, "### 6. Queue what runs next", "### 7.");
    const h = createInboxHarness();
    const ids = ["11223344", "55667788", "aabbccdd"];
    await h.inbox("personal", ids.map(id => entry(id, `Capture ${id}`)).join("\n\n"));
    const members = personal(...ids);
    expect(await setQueue(h.context, members)).toMatchObject({ state: "set", members });
    const [moved, removed, kept] = await rows(h, "personal");
    if (!moved || !removed || !kept) throw new Error("Expected three queued captures");

    const move = { from: "personal", to: "project", entryId: moved.id, expectedVersion: moved.version };
    expect(await routeEntry(move, h.context), "a queued entry stays where it is").toMatchObject({ state: "refused", code: "entry-queued" });
    const others = members.filter(({ id }) => id !== moved.id);
    expect(await setQueue(h.context, others)).toMatchObject({ state: "set" });
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "routed", destination: { list: "project" } });
    expect(await removeListed(h.context, "personal", removed.id), "a removal leaves it too").toMatchObject({ entries: [{ outcome: "left", code: "entry-queued" }] });
    // a person can still delete a queued entry from the list's own file
    await saveList(h.context.store, h.fixture.reference("personal/inbox"), content => withoutEntry(content, "personal/inbox", removed.id));
    expect(await rows(h, "personal")).toMatchObject([{ id: kept.id }]);
    expect(await rows(h, "project")).toMatchObject([{ id: moved.id }]);
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: others });
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({
      status: "ok", result: { leftOut: [{ inbox: "personal", id: removed.id }] },
    });

    expect(reads).toMatch(softWrappedProse("A member with `gone` has left its inbox, and `gone` says where it went, when that is known."));
    expect(section(workflow, "### 3. Ask once", "### 4.")).toContain("a queue member to drop because its entry has gone");
    expect(dispatch).toMatch(softWrappedProse("Write the queue only when it changes: work the person chose to run, a conflict they settled, or a member to drop."));

    const repaired = [{ inbox: "project" as const, id: moved.id }, ...personal(kept.id)];
    expect(await setQueue(h.context, repaired)).toMatchObject({ state: "set", members: repaired });
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({
      status: "ok", result: { nextOffer: { key: `project:${moved.id}` }, leftOut: [], skipped: [] },
    });
  });

  it("carries a queued survivor to its backlog home and withholds a second execution offer", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    const carry = section(workflow, "- **A late edit**", "- **An entry the person leaves**");
    const h = createInboxHarness();
    const id = "11223344";
    const saved = await h.inbox("personal", entry(id));
    const target = await h.workUnit("home", "test-user", "backlog", "", "Planning");
    const { owner } = target.reference;
    if (owner.type !== "work-item" || !owner.uid) throw new Error("Expected a backlog UID");
    const to = owner.uid;
    const [member] = personal(id);
    const [original] = await rows(h, "personal");
    if (!original) throw new Error("Expected the original capture");
    const move = { from: "personal", to, entryId: id, expectedVersion: original.version };
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "routed" });
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version,
      content: saved.content.replace("Prose", "Surviving field notes"), provenance: { verb: "save", lifecycleAction: "edit" } }));
    const [survivor] = await rows(h, "personal");
    if (!survivor) throw new Error("Expected the concurrent edit to survive removal");
    expect(survivor).toMatchObject({ id, survivor: { home: { list: to } } });
    expect(await setQueue(h.context, personal(id)), "it cannot join the queue").toMatchObject({ state: "refused", left: [{ id, code: "entry-moved" }] });
    await seedQueue(h.context, personal(id));
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [member] });
    expect.soft(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: null,
      leftOut: [{ ...member, reason: expect.stringContaining(to), remedy: { text: expect.stringContaining("arc route") } }] } });
    expect.soft(section(await shipped(method), "- **Survivors:**", "- **Capture vehicles:**"), "The carry names the copy it replaces").toContain("`--home-version <version>`");
    expect(reads).toMatch(/\| `survivor` +\| It was edited after it moved/u);
    expect(carry).toMatch(softWrappedProse("Take a queued entry off the queue first"));

    const [copy] = await rows(h, to);
    const carried = { ...move, expectedVersion: survivor.version, homeVersion: copy?.version };
    expect(await routeEntry(carried, h.context)).toMatchObject({ state: "refused", code: "entry-queued" });
    expect(await setQueue(h.context, [])).toMatchObject({ state: "set", members: [] });
    expect(await routeEntry(carried, h.context)).toMatchObject({ state: "routed", carried: "replaced" });
    expect(await rows(h, "personal")).toEqual([]);
    expect(await rows(h, to)).toMatchObject([{ id, raw: expect.stringContaining("Surviving field notes") }]);
    expect(await resolveQueueExecutionOffer(h.context))
      .toMatchObject({ status: "ok", result: { nextOffer: null, leftOut: [], skipped: [] } });
  });

  it("uses the agreed launch intent for a partial Errand without an inbox origin", async () => {
    const goal = section(await shipped(errand), "In Launch mode, execute subsequent commands", "4. **Late inbox adoption");

    expect(goal).toMatch(/\bpartial protection\b[^.]*\borigin\b[^.]*\b(?:seed|intent)\b/iu);
  });

  it("reads the full Errand description by UID when its slug is reserved for an inbox", async () => {
    const goal = section(await shipped(errand), "In Launch mode, execute subsequent commands", "4. **Late inbox adoption");

    expect(goal).toMatch(/`(?:personal|project)`[^.]*`(?:personal|project)`[^.]*\bUID\b/iu);
  });

  it("reports the holder and entry ID when a full abandon leaves an entry with another open Errand", async () => {
    const abandon = section(await shipped(errand), "**Explicit abandon.**", "Run each review increment");

    expect.soft(abandon).toMatch(/\b(?:held|holds|stays)\b[^.]*\banother\s+open\s+Errand\b[^.]*\b(?:keeps|stays|holds)\b/iu);
    expect.soft(abandon).toMatch(/\breport\b[^.]*\b(?:holder|Errand)\b[^.]*\bentry\s+ID\b[^.]*`recommendedPromptText`/iu);
  });

  it("reports missing or skipped queue members and their remedies even without a next offer", async () => {
    const diagnostics = section(await shipped(errand), "### Complete", "When the current conversation");

    expect(diagnostics).toMatch(/`leftOut`[^.]*`skipped`[^.]*\binbox\b[^.]*\bID\b[^.]*\breason\b[^.]*\bremedy\b/iu);
  });

  it("starts, completes, and offers Errands from entry IDs and the Errand queue", async () => {
    const workflow = await shipped(errand);
    const complete = section(workflow, "### Complete");

    expect(workflow).toContain("`--from-inbox <personal|project>:<id>`");
    expect(workflow).toMatch(/under full protection[^.]*\bdescription\b[^.]*\bgoal\b[^.]*`arc inbox <list> --json`/iu);
    expect(workflow).toMatch(softWrappedProse("Other returnable entries go to the abandoner's personal inbox"));
    expect(workflow).toMatch(softWrappedProse("Neither puts it back on the queue"));
    expect(complete).toMatch(softWrappedProse("nothing leaves an inbox here, since the start already moved the entry into the description"));
    expect(complete).toMatch(softWrappedProse("removes the origin entry at the version observed at open"));
    expect(complete).toMatch(softWrappedProse("the first in the queue that is ready now that this Errand has ended"));
    expect(complete).toMatch(softWrappedProse("check the entry as Launch step 1 does"));
    expect(complete).toMatch(softWrappedProse("A member under `finished` was done with this Errand and needs nothing."));
    for (const retired of ["route-only", "--inbox-title-file", "<exact-entry-title>", "execute-bound", "SESSION-NOTES",
      "planning-grooming", "arc review planning-lane", "auto-merge"]) {
      expect(workflow).not.toContain(retired);
    }
  });

  it("checks whether work is still open and carries the chosen version into an Errand start or link", async () => {
    const workflow = await shipped(errand);
    const launch = section(workflow, "## Launch", "## Execute");
    const check = section(launch, "1. **Check the entry", "2. **Check for foreign overlap");
    expect(check).toMatch(softWrappedProse("However the work was chosen, check the entry against the code first."));
    expect(check).toMatch(softWrappedProse("When it is already resolved, open no Errand: show what resolved it and ask to remove the entry with `arc entry remove`, as `done`."));
    expect(launch).toMatch(softWrappedProse("add `--expected-version <version> --from-offer`; for an entry picked from a listing, the version alone; for one the person only named, neither."));
    expect(launch).toContain("`arc errand link <slug> --from-inbox <personal|project>:<id> --expected-version <version> --json`");
    expect(launch).toMatch(softWrappedProse("with the version you compared"));
    expect(launch).toMatch(softWrappedProse("the start refuses an entry that changed since that version or while the start ran"));
    expect(launch).toMatch(softWrappedProse("own member off the queue even when it was re-ranked"));
    expect(launch).toMatch(softWrappedProse("the Errand stays open: take off the member the error names, and go on."));
  });

  it.each([
    ["offer-changed", "show the current offer, if there is one, and start it only when the person accepts it"],
    ["changed-entry", "read and check the entry again. Show the person a change to one they picked, then start at the version found"],
    ["entry-gone", "go by the home named, or find why with `arc entry removals <id>`"],
    ["entry-held", "name the Errand that holds it, and ask before continuing there"],
    ["entry-in-flight", "name the Errand that holds it, and ask before continuing there"],
    ["entry-moved", "carry the edit to its home with the command given, or remove this copy"],
  ])("gives the next action after an Errand start refuses with %s", async (reason, action) => {
    const refusals = section(await shipped(errand), "**A refused start", "**A start that failed");
    const item = refusals.split(/\n +- /u).find(line => line.includes(`\`${reason}\``));
    expect(item).toBeDefined();
    expect(item).toMatch(softWrappedProse(action));
  });

  it("gives a distinct continuation for each failed start after the entry moved", async () => {
    const recovery = section(await shipped(errand), "**A start that failed", "In Launch mode, execute subsequent commands");
    expect(recovery).toMatch(softWrappedProse("If it was undone, the entry is back in its inbox"));
    expect(recovery).toMatch(softWrappedProse("put the cause right, then start or queue it again"));
    expect(recovery).toMatch(softWrappedProse("If a checkout or marker stayed behind, follow its remedy and open the same Errand again."));
    expect(recovery).toMatch(softWrappedProse("If the entry could not go back, the Errand keeps it"));
    expect(recovery).toMatch(softWrappedProse("open the Errand again by its name alone, without `--from-inbox`"));
  });

  it("describes a start's entry and queue effects in the same clone and between clones", async () => {
    const strategy = await shipped("reference/strategies/arc/strategy-work-organization.md");
    const entryPath = section(strategy, "### Entry path", "\n### ");
    expect(entryPath).toMatch(softWrappedProse("In the same clone, a start refuses an entry that changed after it was read."));
    expect(entryPath).toMatch(softWrappedProse("the edited version stays in its inbox and the Errand holds the version the start read"));
    expect(entryPath).toMatch(softWrappedProse("the inbox marks that copy while the Errand is open"));
    expect(entryPath).toMatch(softWrappedProse("the start makes the same checks before it takes the checkout"));
    expect(entryPath).toMatch(softWrappedProse("takes its own reference off even when it was re-ranked meanwhile; one re-ranked in another clone stays queued."));
  });

  it("captures through the routing verb and routes now without an Errand", async () => {
    const [inbox, errandEntry, housekeep] = await Promise.all([shipped(inboxSkill), shipped(errandSkill),
      shipped(housekeepSkill)]);

    expect(inbox).toContain('`arc route --to personal --section <Errand | "Work Unit">`');
    expect(inbox).toMatch(softWrappedProse("through the binding's verbs"));
    expect(errandEntry).toMatch(softWrappedProse("Routing a concern now needs no Errand"));
    expect(errandEntry).not.toContain("route-discovered-work");
    expect(housekeep).not.toContain("write-context");
    for (const skill of [inbox, errandEntry, housekeep]) {
      expect(skill).not.toMatch(/INBOX\.USER\.md|route-only|owner-adoption|named wait/u);
    }
  });
});
