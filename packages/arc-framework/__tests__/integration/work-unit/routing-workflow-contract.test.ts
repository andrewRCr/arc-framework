import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { listInbox } from "../../../src/lib/inbox/listing.js";
import { resolveQueueExecutionOffer } from "../../../src/lib/inbox/offer.js";
import { listErrandQueue } from "../../../src/lib/inbox/queue.js";
import { withoutEntry } from "../../../src/lib/inbox/entry-text.js";
import { routeEntry } from "../../../src/lib/inbox/route.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { recordReferences } from "../../../src/lib/store/identity.js";
import { readProjectionEditRights } from "../../../src/lib/store/projection/rights.js";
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
  it("settles activation captures by their actual source and rechecks both lists", async () => {
    const workflow = await shipped("system/workflows/arc/design-unit-lifecycle/activate-design-unit.md");
    const gate = section(workflow, "### 1) Pre-condition gate", "### 2)");
    const removalInstructions = gate.split(/(?<=[.!?])\s+/u).filter(sentence => sentence.includes("`arc entry remove"));

    expect(removalInstructions).toHaveLength(1);
    expect(removalInstructions[0], "Identify the personal source and remove its listed version")
      .toMatch(/\bpersonal\b[^.`]*`arc entry remove <id> --from personal --expected-version <version> --as <kind> --reason <text>`/iu);
    expect(gate).toMatch(/\binbound\b[^.]*\b(?:delete|remove)\b[^.]*\barc save\b/iu);
    expect(gate).toMatch(/\bmov(?:e|ed)\b[^.]*\b(?:already|skip)\b/iu);
    expect(gate).toMatch(/\bre-?run\b[^.]*\bboth\b/iu);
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
      expect(entryCheck, "every entry settles at each check").not.toMatch(/\bdefer/iu);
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

  it("clears a settled inbound entry by deleting its row and saving in spec creation and verification", async () => {
    expect(section(await shipped("system/workflows/arc/create-spec.md"), "### Inbound entry check", "\n## "),
      "an edit is stored before either kind of source is removed").toMatch(/\bbefore\s+removing\s+any\s+source\b/iu);
    for (const path of ["system/workflows/arc/create-spec.md",
      "system/workflows/arc/design-unit-lifecycle/verify-design-unit.md"]) {
      const workflow = await shipped(path);
      expect(workflow, path).toMatch(/\binbound\s+entry\b[^.]*\brejected\b[^.]*\bdelete\s+that\s+row\b[^.]*\barc\s+save\b/iu);
      expect(workflow, path).toMatch(/\bmoved\s+entry\s+has\s+already\s+left\s+the\s+list\b/iu);
      expect(workflow, `${path}: a rewrite binds to the reviewed version`)
        .toMatch(/\brewrite\s+it\s+in\s+place\s+at\s+its\s+listed\s+version\b/iu);
    }
  });

  it("carries routing outcomes out through the routing verb, with no writer line or owner adoption", async () => {
    const binding = section(await shipped(method), "### Binding: carrying out outcomes");

    expect(binding).toContain("`arc route <id> --from <list> --expected-version <version> --to <destination>`");
    expect(binding).toMatch(softWrappedProse("`arc route --to <destination>`, with the entry on standard input"));
    expect(binding).toContain("`arc entry remove <id> --from personal --expected-version <version> --as <kind> --reason <text>`");
    expect(binding).toMatch(softWrappedProse("a moved entry has already left its list"));
    expect(binding).toMatch(softWrappedProse("A `hold` into a started design unit is an entry like any other"));
    expect(binding).toMatch(softWrappedProse("no other record keeps an owner's-pass disposition, so give every entry a row"));
    expect(binding).toMatch(softWrappedProse("with a routing receipt for each move into or out of an inbox"));
    expect(binding).toMatch(softWrappedProse("move it into your personal inbox and remove it there"));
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
  });

  it("gets the source owner's edit for changed Shapes and split residuals in a foreign stub", async () => {
    const routes = section(await shipped(method), "- **Routes:**", "- **Removal:**");
    const pickedStub = section(await shipped(drain), "**A backlog unit's own list**", "## Review");
    const h = createInboxHarness();
    const raw = entry().replace("\n\n", "\n- _Shapes:_ Source decision\n\n");
    const source = await h.workUnit("source", "alice", "backlog", raw, "Planning");
    const reference = recordReferences["work-item/inbound"](source.reference.owner);
    const input = { store: h.context.store, checkout: ".", reference };

    expect(await readProjectionEditRights({ ...input, identity: SlugSchema.parse(h.context.identity) }))
      .toMatchObject({ status: "ok", result: { kind: "protected", reason: "identity", owner: "alice" } });
    expect(await readProjectionEditRights({ ...input, identity: SlugSchema.parse("alice") }))
      .toMatchObject({ status: "ok", result: { kind: "editable" } });
    const from = source.reference.owner.name;
    const to = (await h.workUnit("destination")).reference.owner.name;
    const listed = await listInbox({ list: from }, h.context);
    if (listed.state === "refused" || !listed.entries[0]) throw new Error("Expected one held entry");
    const row = listed.entries[0];
    expect(await routeEntry({ from, to, entryId: row.id, expectedVersion: row.version }, h.context))
      .toMatchObject({ state: "routed" });
    expect(await listInbox({ list: to }, h.context))
      .toMatchObject({ entries: [{ id: row.id, fields: { Shapes: "Source decision" } }] });

    expect.soft(routes, "A changed Shapes value needs the source owner's save before moving").toMatch(
      /\bowner\b[^.]*\bsave\b/iu);
    expect(pickedStub).toMatch(softWrappedProse("Only its owner edits or splits one there, so ask them."));
  });

  it("routes at the relisted version only when the row matches the approved Shapes edit", async () => {
    const routes = section(await shipped(method), "- **Routes:**", "- **Removal:**");
    const h = createInboxHarness();
    const original = await h.inbox("personal");
    const to = (await h.workUnit()).reference.owner.name;
    success(await h.context.store.write({ action: "put", reference: original.reference,
      expected: original.version, content: original.content.replace("\n\nProse", "\n- _Shapes:_ Approved decision\n\nProse"),
      provenance: { verb: "edit", lifecycleAction: "edit" } }));
    const approved = success(await h.context.store.read({ reference: original.reference }));
    const observed = await listInbox({ list: "personal" }, h.context);
    if (observed.state === "refused" || !observed.entries[0]) throw new Error("Expected the approved edit");
    const row = observed.entries[0];
    success(await h.context.store.write({ action: "put", reference: original.reference,
      expected: approved.version, content: approved.content.replace("Prose", "Changed scope"),
      provenance: { verb: "edit", lifecycleAction: "edit" } }));
    const relisted = await listInbox({ list: "personal" }, h.context);
    if (relisted.state === "refused" || !relisted.entries[0]) throw new Error("Expected the racing edit");
    expect(relisted.entries[0]).toMatchObject({ id: row.id, section: row.section, raw: expect.stringContaining("Changed scope") });
    const move = { from: "personal", to, entryId: row.id };
    expect(await routeEntry({ ...move, expectedVersion: row.version }, h.context))
      .toMatchObject({ state: "refused", code: "changed-entry" });
    expect(await routeEntry({ ...move, expectedVersion: relisted.entries[0].version }, h.context))
      .toMatchObject({ state: "routed" });

    expect.soft(routes, "Require the relisted entry to match the reviewed ID, section and bytes").toMatch(
      /(?:compare|match)[^.]*\bID\b[^.]*\bsection\b[^.]*\braw\b/iu);
    expect.soft(routes, "Send an edit discovered during re-listing back for a routing decision").toMatch(
      /\b(?:difference|mismatch|differs|changed)\b[^.]*\bOwner\b[^.]*\b(?:decision|approval)\b/iu);
  });

  it.each(["create-spec.md", "design-unit-lifecycle/verify-design-unit.md"])("removes a settled personal capture by its listed row and its outcome in %s", async (path) => {
    const workflow = await shipped(`system/workflows/arc/${path}`);
    expect(workflow).toMatch(softWrappedPattern(/remove\s+(?:a|each\s+routed)\s+personal\s+capture\s+with\s+`arc entry remove <id> --from personal[^`]*`,\s+taking\s+the\s+ID\s+and\s+[^.]*from\s+its\s+listed\s+row[^.]*reason[^.]*from\s+its\s+outcome/iu));
  });

  it("treats a removal that was refused as pending and checks it against the work already saved", async () => {
    const removal = section(await shipped(method), "- **Removal:**", "- **Dispositions table:**");

    expect.soft(removal).toMatch(/`removed`\s+completes\s+the\s+removal[^.]*`entry-gone`/iu);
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
    expect(pass, "an entry that changed since is settled again, not removed")
      .toMatch(softWrappedPattern(/remove\s+each\s+entry[^.]*listed\s+ID\s+and\s+version\s+still\s+match[^.]*settle\s+a\s+changed\s+one\s+again/iu));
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
    expect(section(activation, "A `fold` amends the spec", "`arc save`"), "activation takes it before the save").toMatch(softWrappedPattern(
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
    expect(complete).toMatch(softWrappedProse("It removes nothing from an inbox"));
    expect(complete).toMatch(softWrappedProse("removes its origin entry by its ID at the version observed at open"));
    expect(complete).toMatch(softWrappedProse("exact head of the Errand queue"));
    for (const retired of ["route-only", "--inbox-title-file", "<exact-entry-title>", "execute-bound", "SESSION-NOTES",
      "planning-grooming", "arc review planning-lane", "auto-merge"]) {
      expect(workflow).not.toContain(retired);
    }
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
