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
    const pickedStub = section(await shipped(drain), "**Picked-stub re-triage.**", "### 5.");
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
    expect.soft(pickedStub, "A split residual needs the source owner's save").toMatch(
      /\b(?:split|residual)\b[^.]*\bowner\b[^.]*\bsave\b/iu);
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

  it("drains the personal inbox as store writes with no grooming pull request", async () => {
    const workflow = await shipped(drain);

    expect(workflow).toContain("`arc inbox personal --json`");
    expect(workflow).toMatch(softWrappedProse("no branch, pull request, or merge carries it"));
    expect(workflow).toContain("`retriage` offer `arc inbox <list> --json` reports");
    expect(workflow).toContain("`arc errand queue set <file | ->`");
    expect(workflow).toMatch(softWrappedProse("pass the confirmed member's qualified selector unchanged"));
    for (const retired of ["arc review planning-grooming resolve", "arc review planning-lane", "gh pr", "arc merge lock",
      "`integration-interlock`", "arc housekeep check", "inbox-mark-execute-bound", "INBOX.PROJECT", "INBOX.USER",
      "owner-adoption", "named wait", "--inbox-entry-file"]) {
      expect(workflow).not.toContain(retired);
    }
  });

  it("explains who can write and read personal captures when retaining or adding them", async () => {
    const [workflow, capture] = await Promise.all([shipped(drain), shipped(inboxSkill)]);
    const retention = section(workflow, "- **Retain (escape-hatch)**", "- **Execute-now atomic**");
    const writing = section(capture, "3. Write the entry.");

    expect.soft(retention).not.toContain("private-until-vetted");
    expect.soft(writing).not.toMatch(softWrappedProse("The personal inbox is yours alone"));
    expect.soft(retention, "Retention defers routing").toMatch(/\b(?:defer|postpone)\w* routing\b/iu);
    for (const instructions of [retention, writing]) {
      expect.soft(instructions, "ARC restricts writes to the inbox identity")
        .toMatch(/\bARC\b[^.]*\bwrit\w*\b[^.]*\bonly\b[^.]*\bidentity\b/iu);
      expect.soft(instructions, "State remote readers can read published entries")
        .toMatch(/\bread access\b[^.]*\bstate (?:remote|repository)\b[^.]*\bread\b[^.]*\bpublish\w*\b/iu);
    }
  });

  it("preserves a queued personal capture while planning routes for new ones", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    const dispatch = section(workflow, "### 5. Execution transition", "### 6.");
    const h = createInboxHarness();
    await h.inbox("personal", entry("11223344", "Previously queued"));
    const members = personal("11223344");
    expect(await setQueue(h.context, members)).toMatchObject({ state: "set", members });
    const added = await routeEntry({ to: "personal", section: "Errand", content: "### **New capture**\n\nProse" }, h.context);
    expect(await listInbox({ list: "personal" }, h.context))
      .toMatchObject({ entries: expect.arrayContaining([expect.objectContaining({ id: "11223344" }),
        expect.objectContaining({ id: added.state === "routed" ? added.entryId : null, title: "New capture" })]) });
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members });

    expect.soft(reads, "Read the queue before classifying captures").toContain("`arc errand queue --json`");
    expect.soft(reads).toMatch(/queue[^.]*\binbox\b[^.]*\bID\b/iu);
    expect.soft(reads).toMatch(/\bqueued\b[^.]*\b(?:triaged|classif\w+)\b/iu);
    expect.soft(dispatch).toMatch(/\b(?:remove|replace|update)\b[^.]*\breference\b[^.]*\b(?:confirmed|approved)\b/iu);
  });

  it("leaves an entry a running partial Errand holds out of classification and completion", async () => {
    const workflow = await shipped(drain);
    const classify = section(workflow, "### 2. First-pass classification", "**Method fire-point**");
    expect(classify).toMatch(softWrappedPattern(/running\s+partial\s+Errand[^.]*`arc locus --json`[^.]*`origin\.entry`/u));
    expect(section(workflow, "### 6. Confirm the drain is complete", "---")).toMatch(softWrappedPattern(/\*\*in\s+flight\*\*[^.]*partial\s+Errand's\s+origin/u));
    expect(classify).toMatch(softWrappedPattern(/`sourceDigest`\s+instead\s+of\s+a\s+`version`[^:]*:\s+leave\s+out\s+the\s+entry\s+with\s+that\s+title[^.]*ask\s+the\s+Owner/u));
    const route = section(workflow, "### 4. Route", "Before removing the capture");
    expect(route).toMatch(softWrappedPattern(/just\s+before\s+each\s+concern's\s+first\s+write[^:]*`arc locus --json`[^:]*:[^.]*partial\s+Errand\s+now\s+holds[^.]*skip\s+its\s+write/iu));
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

  it("confirms a fold or mint is stored, checked, and conflict-free before removing its capture", async () => {
    const route = section(await shipped(drain), "### 4. Route", "Split a capture");
    expect(route).toMatch(softWrappedPattern(/before\s+removing\s+the\s+capture\s+of\s+a\s+fold\s+or\s+a\s+mint[^.]*`arc check increment`/iu));
    expect(route).toMatch(softWrappedPattern(/moves\s+and\s+removals\s+the\s+verbs\s+write\s+need\s+no\s+increment\s+check/iu));
    expect(route).toMatch(softWrappedPattern(/`arc status --json`[^.]*no\s+`files`\s+or\s+`copies`[^.]*conflict\s+blocks/u));
    expect(route).toMatch(softWrappedPattern(/retry[^.]*already\s+landed[^.]*outstanding\s+work/iu));
  });

  it("binds a split's hand edit to the row the Owner reviewed", async () => {
    const split = section(await shipped(drain), "Split a capture", "- **Survivor**");
    expect(split).toMatch(softWrappedPattern(/before\s+the\s+edit[^.]*ID,\s+section,\s+and\s+version[^.]*approved\s+source/iu));
    expect(split).toMatch(softWrappedPattern(/changed\s+after\s+the\s+Owner\s+reviewed\s+it[^.]*new\s+decision/u));
  });

  it("keeps a remedy that writes early or changes the approved effect for its own decision", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    expect(reads).toMatch(softWrappedPattern(/remedy\s+that\s+only\s+reads[^.]*at\s+once/u));
    expect(reads).toMatch(softWrappedPattern(/remedy\s+that\s+would\s+write\s+before[^.]*separate\s+decision/u));
    expect(reads).toMatch(softWrappedPattern(/just\s+before\s+running\s+a\s+confirmed\s+repair,\s+read\s+again[^.]*another\s+session\s+changed\s+the\s+queue[^.]*instead\s+of\s+writing/iu));
    expect(reads).toMatch(softWrappedPattern(/refuses\s+with\s+a\s+`foundVersion`\s+other\s+than\s+the\s+one\s+the\s+confirmed\s+repair\s+was\s+read\s+at[^.]*bring\s+it\s+back\s+to\s+the\s+Owner/u));
    expect(reads).toMatch(softWrappedPattern(/pass\s+that\s+unchanged\s+`foundVersion`\s+as\s+the\s+repair's\s+`expectedVersion`/u));
    const split = section(workflow, "Split a capture", "- **Survivor**");
    expect(split).toMatch(softWrappedPattern(/remedy\s+that\s+changes\s+it[^.]*`arc reopen`[^.]*own\s+decision/u));
  });

  it("guards a queue set with the version of the listing its members came from", async () => {
    const dispatch = section(await shipped(drain), "### 5. Execution transition", "For a refused read");
    expect(dispatch).toMatch(softWrappedPattern(/queue\s+read\s+taken\s+just\s+before\s+the\s+set[^.]*`version`\s+as\s+`expectedVersion`/u));
    expect(dispatch).toMatch(softWrappedPattern(/`queue-changed`[^.]*another\s+session[^:]*:\s+read\s+it\s+again[^.]*keeping\s+that\s+session's\s+changes/u));
    expect(dispatch).toContain('"expectedVersion":"<listed-version>"');
  });

  it("dispatches a repaired project member by its own selector and resumes the queue at its head", async () => {
    const dispatch = section(await shipped(drain), "For each **execute-now** atomic", "**The drain does not wait");
    expect(dispatch).toMatch(softWrappedPattern(/qualified\s+selector\s+unchanged[^.]*`project:<id>`/u));
    expect(dispatch).not.toMatch(softWrappedProse("pass `personal:<id>` to `run-errand` as its `--from-inbox` selector"));
    expect(dispatch).toMatch(softWrappedProse("resume each via `arc-session --errand --next` later"));
  });

  it("continues after a reported remedy performs the refused queue read or write", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    const dispatch = section(workflow, "### 5. Execution transition", "### 6.");

    expect.soft(reads).toMatch(/\bremedy\b[\s\S]*\b(?:use|continue)\b[^.]*\b(?:provides|supplies|done|result)\b/iu);
    expect.soft(dispatch).toMatch(/\bremedy\b[\s\S]*\b(?:continue|dispatch)\b[^.]*\b(?:settles|completes|done)\b/iu);
    expect(dispatch).not.toMatch(/\bcontinue only from `set`/iu);
  });

  it("reconciles qualified queue members when moves and removals landed before an interrupted drain", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    const dispatch = section(workflow, "### 5. Execution transition", "### 6.");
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

    expect.soft(reads, "Reconcile members missing from their named inbox before classification").toMatch(
      /\bmissing\b[^.]*\b(?:inbox|source)\b[^.]*\b(?:check|inspect|read)\b/iu);
    expect.soft(reads, "Include interrupted changes and unresolved evidence at the confirmation stop").toMatch(
      /\b(?:interrupted|earlier)\b[\s\S]*\b(?:confirm|Owner)\w*\b/iu);
    expect.soft(dispatch, "Repair the queue even when only a prior change landed").toMatch(
      /\b(?:interrupted|earlier)\b[^.]*\b(?:landed|settled|completed)\b/iu);

    const repaired = [{ inbox: "project" as const, id: moved.id }, ...personal(kept.id)];
    expect(await setQueue(h.context, repaired)).toMatchObject({ state: "set", members: repaired });
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({
      status: "ok", result: { nextOffer: { key: `project:${moved.id}` }, leftOut: [], skipped: [] },
    });
  });

  it("carries a queued survivor to its backlog home and withholds a second execution offer", async () => {
    const workflow = await shipped(drain);
    const reads = section(workflow, "### 1. Read the inbox", "### 2.");
    const carry = section(workflow, "- **Survivor**", "- **Existing-stub home**");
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
    expect.soft(reads, "The carry takes priority even for a queued row").toMatch(/`survivor`[^.]*\b(?:even|regardless)\b[^.]*\bqueue\w*\b/iu);
    expect.soft(carry, "Take the entry off the queue before the carry").toMatch(
      /\boff\s+the\s+queue\b[^.]*\bbefore\b[^.]*\bcarry/iu);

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

  it("keeps exactly one accepted split part and leaves the refused part available to resume", async () => {
    const workflow = section(await shipped(drain), "### 4. Route", "### 5.");
    const split = section(workflow, "Split a capture", "- **Survivor**");
    const h = createInboxHarness();
    const source = { list: "personal" } as const;
    const first = (await h.workUnit("first")).reference.owner.name;
    const closed = (await h.workUnit("closed", "test-user", "completed")).reference.owner.name;
    const repaired = (await h.workUnit("available")).reference.owner.name;
    const original = await h.inbox("personal", entry("aabbccdd", "Two concerns", "Check the index. Update the guide."));

    expect.soft(split, "Save the parts in the source before any move").toMatch(
      /\breplac\w+\b[^.]*\bsource\b[^.]*\barc save\b[^.]*\bbefore\b[^.]*\b(?:mov|dispatch)\w*\b/iu);
    expect.soft(split, "Use the persisted identities and versions on a restart").toMatch(
      /\bID[s]?\b[\s\S]*\bversion[s]?\b[\s\S]*\b(?:restart|resum\w+)\b/iu);

    success(await h.context.store.write({ action: "put", reference: original.reference, expected: original.version,
      content: `## Work Unit\n\n${entry("aabbccdd", "Check the index")}\n\n${entry("55667788", "Update the guide")}\n`,
      provenance: { verb: "edit", lifecycleAction: "edit" } }));
    const persisted = await listInbox(source, h.context);
    if (persisted.state === "refused") throw new Error(persisted.reason);
    const [accepted, pending] = persisted.entries;
    if (!accepted || !pending) throw new Error("Expected two persisted split parts");
    const move = { from: source.list, entryId: accepted.id, expectedVersion: accepted.version, to: first };
    const remaining = { from: source.list, entryId: pending.id, expectedVersion: pending.version, to: closed };
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "routed" });
    expect(await routeEntry(remaining, h.context)).toMatchObject({ state: "refused", code: "destination-refused" });
    expect(await listInbox(source, h.context)).toMatchObject({ entries: [{ id: pending.id, version: pending.version }] });
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "already-home" });
    expect(await routeEntry({ ...remaining, to: repaired }, h.context)).toMatchObject({ state: "routed" });
    expect(await listInbox(source, h.context)).toMatchObject({ entries: [] });
    expect(await listInbox({ list: first }, h.context)).toMatchObject({ entries: [{ id: accepted.id }] });
  });

  it("checks the routed whole before dispatching a split that survived a concurrent move", async () => {
    const workflow = await shipped(drain);
    const split = section(workflow, "Split a capture", "- **Survivor**");
    const carry = section(workflow, "- **Survivor**", "- **Existing-stub home**");
    const h = createInboxHarness();
    const whole = "Check the index. Update the guide.";
    const saved = await h.inbox("personal", entry("aabbccdd", "Two concerns", whole));
    const home = await h.workUnit("home", "test-user", "backlog", "", "Planning");
    const { owner } = home.reference;
    if (owner.type !== "work-item" || !owner.uid) throw new Error("Expected a backlog UID");
    const to = owner.uid;
    const [original] = await rows(h, "personal");
    if (!original) throw new Error("Expected the original capture");

    const move = { from: "personal", to, entryId: original.id, expectedVersion: original.version };
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "routed" });
    const parts = [entry(original.id, "Check the index", "Check the index."), entry("55667788", "Update the guide", "Update the guide.")];
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version,
      content: `## Work Unit\n\n${parts.join("\n\n")}\n`, provenance: { verb: "save", lifecycleAction: "edit" } }));
    const [narrowed, other] = await rows(h, "personal");
    if (!narrowed || !other) throw new Error("Expected both parts to persist");
    expect([narrowed.raw.trim(), other.raw.trim()]).toEqual(parts);
    expect(narrowed.survivor).toMatchObject({ home: { list: to } });
    expect(await rows(h, to)).toMatchObject([{ id: original.id, raw: expect.stringContaining(whole) }]);

    expect.soft(split, "A matching split with a survivor is not ready to dispatch").toMatch(
      /`survivor`[^.]*\b(?:stop|pause)\b[^.]*\b(?:dispatch|rout|carry)\w*\b/iu);
    expect.soft(split, "Read the already routed whole and reconcile before proceeding").toMatch(
      /`survivor\.home`[^.]*\bwhole\b[\s\S]*\bOwner\b/iu);
    expect.soft(carry, "A later drain must also check whether a carry drops already routed work").toMatch(
      /\b(?:narrow|drop|discard)\w*\b[^.]*\b(?:work|concern)\w*\b/iu);

    for (const part of [narrowed, other]) {
      expect(await removeListed(h.context, "personal", part.id)).toMatchObject({ entries: [{ outcome: "removed" }] });
    }
    expect(await rows(h, "personal")).toEqual([]);
    expect(await rows(h, to)).toMatchObject([{ id: original.id, title: "Two concerns", raw: expect.stringContaining(whole) }]);
  });

  it("hands a same-session partial Errand off to the returned primary checkout on base", async () => {
    const handoff = section(await shipped(drain), "- **Same session**", "- **Fresh session**");

    expect.soft(handoff).toContain("`allocation.checkoutPath`");
    expect.soft(handoff).toMatch(/\bpartial protection\b[^.]*\bprimary\b[^.]*\bbase\b/iu);
    expect.soft(handoff).not.toContain("`chore/<slug>`");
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
