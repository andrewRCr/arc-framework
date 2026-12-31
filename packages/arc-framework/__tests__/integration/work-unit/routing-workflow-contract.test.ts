import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { shareEntryReadings } from "../../../src/lib/inbox/entry-readings.js";
import { listInbox } from "../../../src/lib/inbox/listing.js";
import { resolveQueueExecutionOffer } from "../../../src/lib/inbox/offer.js";
import { listErrandQueue } from "../../../src/lib/inbox/queue.js";
import { withoutEntry } from "../../../src/lib/inbox/entry-text.js";
import { readProjectReview } from "../../../src/lib/inbox/project-review.js";
import { readReadiness } from "../../../src/lib/inbox/readiness.js";
import { routeEntry } from "../../../src/lib/inbox/route.js";
import { readInboxTriage } from "../../../src/lib/inbox/triage.js";
import { removeListed } from "../../helpers/entry-removal.js";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { personal, seedQueue, setQueue } from "../../helpers/inbox-queue.js";
import { saveList } from "../../helpers/inbox-route.js";
import { indexOfSoftWrappedProse, softWrappedPattern, softWrappedProse } from "../../helpers/soft-wrapped-prose.js";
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
const choose = "system/workflows/arc/supplemental/choose-errands.md";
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
    expect(binding).toMatch(softWrappedProse("with no `--section` unless that home is a personal inbox"));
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
    const steps = ["List it again there, since a move gives it a new version, and decide it again if it no longer says what was decided.", "Work its text into the draft, spec or task list and save.", "`arc status --json`",
      "Only then remove the entry from that list as `folded`."].map(step => fold.replace(/\s+/gu, " ").indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(fold).toMatch(softWrappedProse("ready projection with no `files` or `copies` entries for that record, and that the record holds the text with no unresolved ARC conflict block"));
    expect(fold).toMatch(softWrappedProse("Copy nothing from an entry whose move is refused: someone changed or started it, or it is queued."));
    expect(fold).toMatch(softWrappedProse("name both, or say that the second is not known, and ask which one keeps it."));
  });

  it.each([
    ["create-spec.md", "with `arc route`", "leave the dispositions table"],
    ["design-unit-lifecycle/activate-design-unit.md", "with `arc route`", "A `fold` amends the spec"],
    ["design-unit-lifecycle/verify-design-unit.md", "with `arc route`", "A `fold` enters"],
  ])("lists only the moved entries again in %s, after the move and before their text is worked in", async (path, move, workedIn) => {
    const pass = section(await shipped(`system/workflows/arc/${path}`), "door: owner's planning pass");
    const again = "list each moved entry again, since a move gives it a new version, and take back to the pass any that no longer says what was decided. Every other entry keeps the version it was decided at.";
    const steps = [move, again, workedIn].map(step => indexOfSoftWrappedProse(pass, step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((x, y) => x - y));
  });

  it("starts an Errand from a unit's entry only after the entry moves to an inbox", async () => {
    const vehicles = section(await shipped(method), "- **Capture vehicles:**", "- **Cascade vehicles:**");
    expect(vehicles).toMatch(softWrappedProse("one to run now from a design unit's list moves first: to the project inbox, as one approved for later does, or to the personal inbox's `Errand` section under `pm.mode: external`."));
    expect(vehicles).toMatch(softWrappedProse("List it there, check that it still says what was decided, and start it through [run-errand][run-errand] at the ID and version listed"));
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
    const close = section(workflow, "### 8. Report and hand on");
    expect(read).toContain("Read `arc inbox personal --triage --json` once.");
    for (const field of ["undecided", "setApart", "queue", "units", "warnings"]) {
      expect(read).toContain(`- \`${field}\`:`);
    }
    expect(read).toMatch(/\| `in-flight` \| Leave it with the Errand named, whatever other reason it has: that Errand works from it, and takes it out when it closes/u);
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
    const report = section(workflow, "### 8. Report and hand on");
    expect(ask).toMatch(softWrappedProse("all four record questions are clearly No and the entry was filed as an Errand"));
    expect(ask).toMatch(softWrappedProse("the entry was filed as spec-worthy, and the unit's `scopeWindow.window` is `open`"));
    expect(ask).toMatch(softWrappedProse("when you can say why nothing is lost by waiting"));
    expect(ask).toMatch(softWrappedProse("entries that still carry `Hold`, asked once about them as a group"));
    expect(ask).toMatch(softWrappedProse("Put all of it in one ask, grouped by design unit or by cause"));
    expect(ask).toMatch(softWrappedProse("When they asked to see every move first, put both."));
    expect(ask).toMatch(softWrappedProse("show the `retriage` offer that `arc inbox <list> --json` reports, with the unit's UID"));
    expect(route).toMatch(softWrappedProse("Just before a move to a design unit, started or not, read `arc status <slug> --json` again"));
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
    const report = section(workflow, "### 8. Report and hand on");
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
    const steps = ["moves the entry to the unit's list first", "List it again there", "work its text into the draft", "`arc check increment`",
      "`arc save`", "`arc status --json`", "Only then remove"].map(step => fold.replace(/\s+/gu, " ").indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(fold).toMatch(softWrappedProse("ready projection with no `files` or `copies` for that record, and that the draft holds the text with no unresolved ARC conflict block"));
    expect(fold).toContain("as `folded`");
  });

  it("reports both copies when the last removal in a fold or merge refuses", async () => {
    const workflow = await shipped(drain);
    const merge = section(workflow, "**A merge**", "- **A late edit**");
    const report = section(workflow, "### 8. Report and hand on");
    expect(merge).toMatch(softWrappedProse("Then remove the other as `folded`, with `kept` as the one that stays and `keptVersion` as the version the edit returned."));
    expect(merge).toMatch(softWrappedProse("If the edit is refused, remove nothing."));
    expect(report).toMatch(softWrappedProse("the two places that now hold the text, or that the second is not known. Ask which one keeps it."));
    expect(report).toMatch(softWrappedProse("When the entry that was to stay has changed or gone, say that the other keeps its place"));
  });

  it("keeps a read-only remedy in triage and asks before writing a repair", async () => {
    const workflow = await shipped(drain);
    const read = section(workflow, "### 1. Read the inbox", "### 2.");
    const queue = section(workflow, "### 7. Queue what runs next", "### 8.");
    expect(read).toMatch(softWrappedProse("Run a remedy that only reads at once. One that writes belongs in the ask"));
    expect(queue).toMatch(softWrappedProse("if it now lists, or is refused at another `foundVersion` or with other `conflicts` than they decided, take it back to them"));
    expect(queue).toMatch(softWrappedProse("pass that `foundVersion` as `expectedVersion`, and give every member its entry's version"));
  });

  it("reconciles qualified queue members when moves and removals landed before an interrupted drain", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    const dispatch = section(workflow, "### 7. Queue what runs next", "### 8.");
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
    expect(dispatch).toMatch(softWrappedProse("first read the triage again, and keep the member unless it still has `gone`"));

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
    expect(carry).toMatch(softWrappedProse("When they release a queued one, take it off the queue first"));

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
    const goal = section(await shipped(errand), "In Launch mode, run later commands", "4. **Late inbox adoption");

    expect(goal).toMatch(/\bpartial protection\b[^.]*\borigin\b[^.]*\b(?:seed|intent)\b/iu);
  });

  it("reads the full Errand description by UID when its slug is reserved for an inbox", async () => {
    const goal = section(await shipped(errand), "In Launch mode, run later commands", "4. **Late inbox adoption");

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
    expect(complete).toMatch(softWrappedProse("A member under `finished`, here or in the merge's `close`, was done with this Errand."));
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
    expect(launch).toMatch(softWrappedProse("the start refuses an entry that changed since that version, and takes its own"));
    expect(launch).toMatch(softWrappedProse("own member off the queue even when it was re-ranked"));
    expect(launch).toMatch(softWrappedProse("Under partial protection it last checks before taking the checkout."));
    expect(launch).toMatch(softWrappedProse("the Errand stays open: take off the member the error names, and go on."));
  });

  it.each([
    ["offer-changed", "show the current offer, if there is one, and start it only when the person accepts it"],
    ["changed-entry", "check the entry again as step 1 does. Show the person what changed in one they picked, and start at the version found only when they choose it again"],
    ["entry-gone", "go by the home named, or find why with `arc entry removals <id>`"],
    ["entry-held", "name the Errand that holds it, and ask before continuing there"],
    ["entry-in-flight", "name the Errand that holds it, and ask before continuing there"],
    ["entry-not-held", "the entry is back in its inbox. Follow the remedy."],
    ["entry-moved", "or `entry-held` for an edit that came back: it may be the edit's only copy. Settle it as"],
  ])("gives the next action after an Errand start refuses with %s", async (reason, action) => {
    const refusals = section(await shipped(errand), "**When a start ends", "**With `entryRecovery`");
    const item = refusals.split(/\n +- /u).find(line => line.includes(`\`${reason}\``));
    expect(item).toBeDefined();
    expect(item).toMatch(softWrappedProse(action));
  });

  it("reads what became of the entry before it treats a refused start as one that took nothing", async () => {
    const launch = section(await shipped(errand), "## Launch", "## Execute");
    expect(launch).not.toMatch(softWrappedProse("A refused start opened nothing"));
    const first = indexOfSoftWrappedProse(launch, "ends `refused` or `error`, read `entryRecovery` first.** Without it, a refused start took no entry.");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(launch.indexOf("- `offer-changed`"));
    const recovery = section(launch, "**With `entryRecovery`", "In Launch mode, run later commands");
    expect(recovery).toMatch(softWrappedProse("Put the cause right first"));
    expect(recovery).toMatch(softWrappedProse("- `returned`: the entry is back in its inbox and off the queue. Start or queue it again."));
    expect(recovery).toMatch(softWrappedProse("- `retained` with `residue`: a checkout or marker stayed behind. Follow its remedy and open the same Errand again."));
    expect(recovery).toMatch(softWrappedProse("- `retained` with `returnRefusal`: the Errand keeps the entry. Open the Errand again by its name alone, without `--from-inbox`."));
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

  it("adds only a concern without an entry, moves one that has an entry by its ID, and shares an approved Errand", async () => {
    const vehicles = section(await shipped(method), "- **Capture vehicles:**", "- **Cascade vehicles:**");
    expect(vehicles).toMatch(softWrappedProse("A concern that has no entry yet is added with"));
    expect(vehicles).toMatch(softWrappedProse("One that has an entry, in any list, moves by its ID"));
    expect(vehicles).toContain('`arc route <id> --from <list> --expected-version <version> --to personal --section <"Work Unit" | Errand>`');
    expect(vehicles).toMatch(softWrappedProse("takes back an inbound entry whose home is undecided again"));
    const approved = section(vehicles, "**Approved for later,**", "**Not approved,**");
    expect(approved).toContain("`arc route <id> --from <list> --expected-version <version> --to project --decided`");
    expect(approved).toMatch(softWrappedProse("One that has none is added with `arc route --to project --decided`"));
    expect(approved).toContain("`pm.mode: external`");
    expect(await shipped(method)).toMatch(softWrappedProse("Add `--decided` to each move and edit a person answered about at an Owner stop, and to no other"));
    for (const path of ["create-spec.md", "design-unit-lifecycle/activate-design-unit.md", "design-unit-lifecycle/verify-design-unit.md"]) {
      expect(await shipped(`system/workflows/arc/${path}`), path).toMatch(softWrappedProse(
        "An entry approved as an Errand for later goes where the binding's capture vehicles say, and an inbound entry whose home is undecided again moves by its ID to the personal inbox"));
    }
    // where an approved Errand waits depends on the planning mode, so only the binding says it
    expect(await shipped("system/workflows/arc/supplemental/run-errand.md")).toMatch(softWrappedProse("`errand` runs now or waits where the binding says"));
  });

  it("sends an approved Errand from the capture skill through the same vehicles, and leaves only other entries in place", async () => {
    const skill = await shipped(inboxSkill), writing = section(skill, "3. Write the entry.");
    expect(skill).toMatch(softWrappedProse("An `errand` approved for later leaves through the binding's capture vehicles"));
    expect(writing).toMatch(softWrappedProse("Follow **Approved for later** in the capture vehicles of `.arc/system/methods/route-discovered-work.md`"));
    expect(writing).toMatch(softWrappedProse("moves by its ID and listed version, and only work with no entry is added"));
    expect(writing).toMatch(softWrappedProse("Under `pm.mode: external` it goes where the project's convention says"));
    expect(writing).toMatch(softWrappedProse("Leave every other personal entry in place"));
    expect(writing).not.toContain("--to project");
  });

  it("asks about a queued capture at a planning gate, where listing it again changes nothing", async () => {
    const h = createInboxHarness(), id = "11223344", slug = "planning-home";
    const target = await h.workUnit("planning", "test-user", "backlog", "", "Planning");
    const { owner } = target.reference;
    if (owner.type !== "work-item" || !owner.uid) throw new Error("Expected a backlog UID");
    await h.inbox("personal", entry(id).replace("\n\nProse", `\n- _WU_Target:_ \`${slug}\`\n\nProse`));
    const named = () => listInbox({ list: "personal", target: slug }, h.context);
    const before = await named();
    if (before.state === "refused" || !before.entries[0]) throw new Error("Expected the capture to name the unit");
    const move = { from: "personal", to: owner.uid, entryId: id, expectedVersion: before.entries[0].version };
    expect(await setQueue(h.context, personal(id))).toMatchObject({ state: "set" });
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "refused", code: "entry-queued" });
    expect(await named(), "the gate's own listing says nothing about the queue").toEqual(before);
    expect(await setQueue(h.context, [])).toMatchObject({ state: "set" });
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "routed" });
    expect(await named()).toMatchObject({ state: "clear" });

    const queued = section(await shipped(method), "- **Queued entries:**", "- **Removal:**");
    expect(queued).toMatch(softWrappedProse("leave it queued and pause this pass, or take it off with `arc errand queue set`"));
    expect(queued).toMatch(softWrappedProse("and then read the entry again"));
    for (const path of ["create-spec.md", "design-unit-lifecycle/verify-design-unit.md"]) {
      expect(await shipped(`system/workflows/arc/${path}`), path)
        .toMatch(softWrappedProse("take the binding's step for queued entries when the code is `entry-queued`"));
    }
  });

  it("sets aside queued, held and only copies before it lists what goes ahead", async () => {
    const h = createInboxHarness(), held = "11223344", late = "55667788";
    const saved = await h.inbox("personal", `${entry(held).replace("\n\nProse", "\n- _Hold:_ `true`\n\nProse")}\n\n${entry(late)}`);
    const original = (await rows(h, "personal")).find(row => row.id === late);
    if (!original) throw new Error("Expected the capture");
    expect(await routeEntry({ from: "personal", to: "project", entryId: late, expectedVersion: original.version }, h.context)).toMatchObject({ state: "routed" });
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version,
      content: `${saved.content.trimEnd()} and one more observation\n`, provenance: { verb: "save", lifecycleAction: "edit" } }));
    await seedQueue(h.context, personal(late));
    const triage = await readInboxTriage({ reviewAfterDays: 90 }, h.context);
    expect(triage).toMatchObject({ state: "read", undecided: [{ id: held, fields: { Hold: "true" } }],
      setApart: [{ id: late, reasons: [{ kind: "queued" }, { kind: "survivor", home: { list: "project" } }] }] });

    const ask = section(await shipped(drain), "### 3. Ask once", "### 4.");
    const aside = section(ask, "First set aside", "Then sort the rest into two lists.");
    expect(ask.indexOf(aside)).toBeLessThan(ask.indexOf("**Goes ahead without asking:**"));
    expect(aside).toMatch(softWrappedProse("A queued entry stays where it is until the person asks."));
    expect(aside).toMatch(softWrappedProse("An entry that still carries `Hold`, and every late edit, go on the second list."));
    expect(aside).toMatch(softWrappedProse("Never remove a late edit before the person answers: it may be the only copy of its text."));
    expect(await shipped(drain)).toMatch(/\| `queued` +\| Leave it, whatever other reason it has/u);
    expect(await shipped(method)).toMatch(softWrappedProse("first sets aside what never goes ahead by itself, such as a queued entry or one that still carries `Hold`"));
  });

  it("asks before it removes a late edit whose home has no copy, and confirms a new entry before the old one goes", async () => {
    const survivors = section(await shipped(method), "- **Survivors:**", "- **Mints:**");
    expect(survivors).toMatch(softWrappedProse("the row may be the only copy of the edit. Ask whether to keep it."));
    const steps = ["add its text as a new entry with `arc route --to <destination>`", "find that entry in a listing", "only then remove the row at its version",
      "If you cannot tell whether the new entry landed, leave the row."].map(step => indexOfSoftWrappedProse(survivors, step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(survivors).toMatch(softWrappedProse("takes the edit as a new entry that cites it: report the ID the result gives"));
  });

  it("settles only the queue conflicts that the person decided", async () => {
    const [queue, picks] = [section(await shipped(drain), "### 7. Queue what runs next", "### 8."), section(await shipped(choose), "## 5. Queue the picks", "## 6.")];
    for (const step of [queue, picks]) {
      expect(step).toMatch(softWrappedProse("names the `id` of each conflict they decided and no other"));
      expect(step).toMatch(softWrappedProse("One that gives a `reason` in place of two versions is repaired first, by its own remedy."));
    }
    expect(queue).toMatch(softWrappedProse("take one they have not seen, or whose versions changed, back to them"));
    expect(queue).not.toMatch(softWrappedProse("the `id` of each conflict the refusal lists"));
  });

  it("stops the picker before it replaces a queue, and returns a changed pick to the person", async () => {
    const workflow = await shipped(choose);
    const read = section(workflow, "## 1. Take the candidates", "## 2.");
    const queue = section(workflow, "## 5. Queue the picks", "## 6."), start = section(workflow, "## 6. Start");
    expect(read).toMatch(softWrappedProse("Run a remedy that only reads at once. One that writes waits for the person's answer"));
    expect(read).toMatch(softWrappedProse("Then read both again and take the candidates from what they list now."));
    expect(queue).toMatch(softWrappedProse("Keep the members it lists, in their order, and append only the picks it does not list."));
    expect(queue).toMatch(softWrappedProse("when it lists a pick's ID from the other inbox, ask which of the two they mean"));
    expect(queue).toMatch(softWrappedProse("show the person its current text, and queue it at the version found only when they pick it again"));
    expect(start).toMatch(softWrappedProse("When that pick was left out, ask which of the others starts instead."));
  });

  it("hands over one entry of a group and says what becomes of the others", async () => {
    const workflow = await shipped(choose);
    const pick = section(workflow, "## 4. Let the person pick", "## 5.");
    expect(workflow).not.toContain("offered as one candidate");
    expect(pick).toMatch(softWrappedProse("Give the ID and version of each entry in it."));
    expect(pick).toMatch(softWrappedProse("ask which entry starts it, and for each other one whether it is queued next or stays where it is"));
    expect(section(workflow, "## 6. Start")).toMatch(softWrappedProse("what becomes of each other entry of a group"));
  });

  it("sends decided work to the tracker in external mode and keeps project entries out of the queue", async () => {
    const [guidance, triage, picker] = await Promise.all([shipped(method), shipped(drain), shipped(choose)]);
    expect(guidance).not.toContain("homeless");
    expect(guidance).toMatch(softWrappedProse("Under `pm.mode: external` nothing new joins the project inbox: that `errand` goes where the project's convention says."));
    const plan = section(triage, "### 2. Plan a place", "### 3.");
    expect(plan).toMatch(softWrappedProse("**Under `pm.mode: external`,** decided work goes where the project's convention says"));
    expect(plan.indexOf("`pm.mode: external`"), "the branch comes before a project move is planned").toBeLessThan(plan.indexOf("**For the project inbox,**"));
    expect(section(triage, "### 7. Queue what runs next", "### 8.")).toMatch(softWrappedProse("Under `pm.mode: external` only a personal entry joins"));
    expect(section(picker, "## 5. Queue the picks", "## 6.")).toMatch(softWrappedProse("Under `pm.mode: external`, queue none of them"));
    expect(section(picker, "## 6. Start")).toMatch(softWrappedProse(
      "Under `pm.mode: external` no queue holds them: give the ID of each pick not started, which the person can name to start it later."));
  });

  it("handles a refused or malformed review, and the size of one with nothing to ask, before it moves on", async () => {
    const review = section(await shipped(drain), "### 5. Review the project inbox", "## Close");
    const steps = ["Read `arc inbox project --review --json`", "When its `state` is `refused`", "`malformed` names each entry that ARC could not read",
      "When there is nothing, go on to the list's size, below", "or was with nothing to ask about, say so and name the largest entries of the whole list, which `arc inbox project --json` gives"]
      .map(step => indexOfSoftWrappedProse(review, step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(review).not.toMatch(softWrappedProse("`malformed` entry under `setApart`"));

    const h = createInboxHarness(), id = "11223344", read = () => readProjectReview({ reviewAfterDays: 90 }, h.context);
    const saved = await h.inbox("project", entry(id).replace("`2026-01-01`", "`soon`"));
    expect(await read(), "the only entry is in neither list of rows").toMatchObject({ entries: [], setApart: [], malformed: [{ id }] });
    await saveList(h.context.store, saved.reference, content => content.replace("`soon`", "`2025-01-01`"));
    expect(await read()).toMatchObject({ entries: [{ id }], setApart: [] });
  });

  it("finds a list past half its size with nothing to ask about when every entry is set apart", async () => {
    const h = createInboxHarness(), id = "11223344";
    const saved = await h.inbox("project", entry(id, "Large", "Evidence. ".repeat(60_000)));
    const [row] = await rows(h, "project"), target = await h.workUnit("larger", "test-user", "backlog", "", "Planning"), { owner } = target.reference;
    if (!row || owner.type !== "work-item" || !owner.uid) throw new Error("Expected an entry and a backlog UID");
    expect(await routeEntry({ from: "project", to: owner.uid, entryId: id, expectedVersion: row.version }, h.context)).toMatchObject({ state: "routed" });
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version,
      content: saved.content.replace("Evidence.", "Later evidence."), provenance: { verb: "save", lifecycleAction: "edit" } }));
    const review = await readProjectReview({ reviewAfterDays: 90 }, h.context);
    expect(review).toMatchObject({ entries: [], setApart: [{ id, setApart: [{ kind: "survivor" }] }] });
    if (review.state !== "read") throw new Error(review.reason);
    expect(review.size.bytes * 2).toBeGreaterThan(review.size.maxBytes);
  });

  it("names a command or a stop where the triage read gives no command to run", async () => {
    const workflow = await shipped(drain);
    expect(workflow).toMatch(/\| `conflict` +\| Give the reason in the report, with `arc status --conflicts`/u);
    expect(section(workflow, "### 3. Ask once", "### 4.")).toMatch(softWrappedProse(
      "With no `ask`, give its `reason` and put the move on the second list, until the unit's session or owner confirms its position"));
  });

  it("says which labels ARC checks, which it warns about, and when a start takes the entry out", async () => {
    const strategy = await shipped("reference/strategies/arc/strategy-planning-module.md");
    const labels = section(await shipped("reference/strategies/arc/strategy-session-operations.md"), "**Labels.**", "**Section structure.**");
    expect(strategy).toMatch(softWrappedProse("with only the names ARC can check in backticks"));
    expect(strategy).toMatch(softWrappedProse("takes the entry out under full protection; under partial protection its close does"));
    expect(labels).toMatch(softWrappedProse("put backticks only around what ARC can check"));
    expect(labels).toMatch(softWrappedProse("With no list, nothing warns."));
    expect(labels).toMatch(softWrappedProse("is accepted without a warning. Only `Decide`, spelled exactly so"));

    const h = createInboxHarness(), waits = { "11223344": "`approval`", "55667788": "approval" }, kind = "aabbccdd";
    const project = Object.entries(waits).map(([id, wait]) => entry(id).replace("\n\nProse", `\n- _Waits on:_ ${wait}\n\nProse`));
    await h.inbox("project", [...project, entry(kind).replace("\n\nProse", "\n- _Kind:_ `Decdie`\n\nProse")].join("\n\n"));
    const readings = shareEntryReadings(h.context);
    const status = await Promise.all((await rows(h, "project")).map(async row => (await readReadiness(row, readings)).status));
    expect(status, "a name nothing matches is over, plain words need a look, and a misspelled kind never blocks").toEqual(["ready", "needs-look", "ready"]);
  });
});
