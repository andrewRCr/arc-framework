/** a split finishes only once each moved section's text is at its target */
import { expect, it } from "vitest";
import { createDecomposeOriginFixture } from "../../../fixtures/decompose-origin.js";
import { completeCutMapFixture } from "../../../fixtures/decompose-v4.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { createDefaultLocusPorts } from "../../../../src/lib/work-unit/locus-ports.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { readWorkUnit } from "../../../../src/lib/store/lifecycle-write.js";
import { prepareDecomposePreflight } from "../../../../src/lib/decompose/preflight.js";
import { runStoreDecomposeAdditive } from "../../../../src/lib/decompose/additive.js";
import { runStoreDecomposeFinish } from "../../../../src/lib/decompose/finish.js";
import { acquireDecomposeTerminal } from "../../../../src/lib/decompose/acquire-terminal.js";
import { checkDecomposeConservation } from "../../../../src/lib/decompose/conservation.js";
import { describeSection, sectionArrived, type ScannedSection } from "../../../../src/lib/decompose/section-arrival.js";
import { scanV3DecomposeContent } from "../../../../src/lib/work-unit/decompose-content.js";
import type { CutMap } from "../../../../src/lib/decompose/cut-map-schema.js";

type Disposition = CutMap["authoring"]["sourceAllocations"][number]["disposition"];
const note = "The vendor allows ten calls a second.";
const drop: Disposition = { kind: "drop", reason: "Nothing to carry over." };

function heading(headingSource: string, member = "member-a"): Disposition {
  return { kind: "target", destinationId: member, targetLocator: { artifact: `draft-${member}.md`, kind: "section", level: 2,
    headingSource, ancestry: [], occurrence: 0 } };
}

/** plan a split of an origin with a notes file, sending its draft's scope and its notes' findings where asked */
async function split(scope: Disposition, findings: Disposition) {
  const h = await createDecomposeOriginFixture();
  h.ctx.executor.locusPorts = { ...createDefaultLocusPorts(), findHoldingCheckout: async () => ({ kind: "none" as const }) };
  await h.seed(recordReferences["work-item/notes"](h.primary.reference.owner), `# Origin notes\n\n## Findings\n\n${note}\n`);
  const fresh = await prepareDecomposePreflight(h.ctx, "origin");
  if (fresh.status === "refused") throw new Error(JSON.stringify(fresh));
  const map = completeCutMapFixture(fresh.result.machine);
  for (const allocation of map.authoring.sourceAllocations) {
    const locator = map.machine.sourceUnits.find(unit => unit.sourceId === allocation.sourceId)?.sourceLocator;
    if (locator?.kind === "section") allocation.disposition = locator.headingSource === "Findings" ? findings : scope;
    else if (locator?.artifact === "notes-origin.md") allocation.disposition = drop;
  }
  const draft = async () => {
    const member = lifecycleSuccess(await readWorkUnit(h.store, "member-a"));
    return lifecycleSuccess(await h.store.read({ reference: recordReferences["work-item/draft"](member.reference.owner) }));
  };
  return { ...h, map, draft, execute: () => runStoreDecomposeAdditive(h.ctx, "origin", "execute", { cutMap: map, cutMapPath: "cut.json" }) };
}

it("refuses two sections sent to one heading, and splits once each has its own", async () => {
  const h = await split(heading("Scope"), heading("Scope"));
  const before = lifecycleSuccess(await h.store.version());
  expect(await h.execute()).toMatchObject({ status: "refused", reason: "shared-target-heading", class: "recoverable",
    locus: expect.stringMatching(/^authoring\.sourceAllocations\.\d\.disposition\.targetLocator$/u),
    message: expect.stringContaining('are both sent to "## Scope" in draft-member-a.md.') });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect((await (await split(heading("Scope"), heading("Findings"))).execute()).status).toBe("ok");
});

it("sends a stored split with a shared heading to a revision", async () => {
  const h = await split(heading("Scope"), heading("Findings"));
  expect((await h.execute()).status).toBe("ok");
  const acquired = await acquireDecomposeTerminal(h.ctx, "origin");
  if (acquired.status === "refused") throw new Error(JSON.stringify(acquired));
  for (const allocation of acquired.result.map.authoring.sourceAllocations) {
    if (allocation.disposition.kind === "target" && allocation.disposition.targetLocator.kind === "section") allocation.disposition = heading("Scope");
  }
  expect(await checkDecomposeConservation(h.ctx, acquired.result)).toMatchObject({ status: "refused", reason: "shared-target-heading",
    remedy: { argv: ["arc", "decompose", "origin", "--revise"] } });
});

it("refuses to finish over a heading that holds only the origin's copied text, and carries the text once it is written", async () => {
  const h = await split(heading("Scope", "member-b"), heading("Scope"));
  expect((await h.execute()).status).toBe("ok");
  const before = lifecycleSuccess(await h.store.version());
  expect(await runStoreDecomposeFinish(h.ctx, "origin")).toMatchObject({ status: "refused", reason: "section-text-missing", class: "recoverable",
    message: '"## Findings" in notes-origin.md was sent to "## Scope" in draft-member-a.md, which holds no text from it yet.',
    remedy: { text: expect.stringMatching(/arc save.*arc decompose origin --finish.*arc decompose origin --revise/u) } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  const copy = await h.draft();
  await h.handEdit(copy, copy.content.replace("Owned work.", note));
  const preview = await runStoreDecomposeFinish(h.ctx, "origin");
  if (preview.status === "refused" || preview.result.kind !== "preview") throw new Error(JSON.stringify(preview));
  expect(await runStoreDecomposeFinish(h.ctx, "origin", { applyAuthority: preview.result.applyAuthority }))
    .toMatchObject({ status: "ok", result: { kind: "applied" } });
  expect((await h.draft()).content).toContain(note);
});

it("refuses to finish while a new heading is empty", async () => {
  const h = await split(heading("Scope"), heading("Findings"));
  expect((await h.execute()).status).toBe("ok");
  const copy = await h.draft();
  const empty = await h.handEdit(copy, `${copy.content}\n## Findings\n`);
  expect(await runStoreDecomposeFinish(h.ctx, "origin")).toMatchObject({ status: "refused", reason: "section-text-missing" });
  await h.handEdit(empty, `${empty.content}\nRewritten for this member.\n`);
  expect(await runStoreDecomposeFinish(h.ctx, "origin")).toMatchObject({ status: "ok", result: { kind: "preview" } });
});

/** take a file's first section, with the file it is in */
function first(content: string): ScannedSection {
  const scan = scanV3DecomposeContent("draft-origin.md", new TextEncoder().encode(content));
  const unit = scan.status === "scanned" ? scan.units.find(candidate => candidate.locator.kind === "section") : undefined;
  if (scan.status !== "scanned" || unit === undefined) throw new Error("Expected a section.");
  return { units: scan.units, unit };
}

const copied = "# Draft\n\n## Scope\n\nOwned work.\n\n### Limits\n\nTen a day.\n\n## Later\n\nOther work.\n";
it.each([
  ["the copy is unchanged", copied, false],
  ["a subsection of the copy was only removed", "# Draft\n\n## Scope\n\nOwned work.\n\n## Later\n\nNew words.\n", false],
  ["the text is rewritten", copied.replace("Owned work.", "New words."), true],
  ["the text is under a new subheading", copied.replace("### Limits", "### Findings\n\nNew words.\n\n### Limits"), true],
  ["only the heading is left", "# Draft\n\n## Scope\n\n## Later\n\nOther work.\n", false],
  ["only an underlined heading is left", "# Draft\n\nScope\n-----\n\n## Later\n\nOther work.\n", false],
  ["only an underlined heading is left, with Windows line endings", "# Draft\r\n\r\nScope\r\n-----\r\n", false],
] as const)("reads the target when %s", (_case, target, arrived) => {
  const source = first(`# Notes\n\n## Findings\n\n${note}\n`);
  expect(sectionArrived(source, first(target), first(copied))).toBe(arrived);
});

it("asks for no text from a section that had none, or that stays under its own copied heading", () => {
  expect(sectionArrived(first("# Notes\n\n## Findings\n"), first(copied), first(copied))).toBe(true);
  expect(sectionArrived(first(copied), first(copied))).toBe(true);
});

it("names each kind of section", () => {
  expect(describeSection({ artifact: "notes-origin.md", kind: "preamble" })).toBe("the opening of notes-origin.md");
  expect(describeSection({ artifact: "data-origin.json", kind: "whole-file" })).toBe("data-origin.json");
});
