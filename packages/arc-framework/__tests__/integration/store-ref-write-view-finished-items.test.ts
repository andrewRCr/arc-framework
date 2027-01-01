/** a write's checks get the store's own answers about finished items, and load from them only what an answer needs */
import { describe, expect, it } from "vitest";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences, type KindId, type LookupInput, type StoreRecord } from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import type { StoreView } from "../../src/lib/store/write-check.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

const quarter = ArchiveQuarterSchema.parse("2026-q4"), archive = `refs/arc/archive/${quarter}`;
type Primary = "work-item/meta" | "work-item/record" | "cohort/document";
type Ask = (view: StoreView) => Promise<unknown>;
interface Checked { f: RefConformanceFixture; inCheck: (ask: Ask) => Promise<{ before: unknown; after: unknown; loaded: string[] }> }

/** a store whose next write asks both of its check's views one question, naming the archived files it loaded to answer */
async function checkedStore(layout: "default" | "separate"): Promise<Checked> {
  let ask: Ask | undefined, answers: { before: unknown; after: unknown } | undefined;
  const f = await createRefFixture({ "personal/document": { check: async ({ before, after }) => {
    if (ask) answers = { before: await ask(before), after: await ask(after) };
    return [];
  } } }, layout);
  return { f, inCheck: async question => {
    const loaded = new Set<string>();
    const store = createRefStore({ ...f.ports, rawExec: async (...args) => {
      if (args[0].includes("--batch") && args[1]?.input) for (const query of new TextDecoder().decode(args[1].input).trim().split("\n")) loaded.add(query);
      return f.ports.rawExec(...args);
    } });
    const reference = f.reference("personal/document");
    ask = question;
    success(await store.write({ action: "put", expected: null, reference, content: "Asked from a check.\n", provenance: { verb: "save", lifecycleAction: "save" } }));
    ask = undefined;
    if (!answers) throw new Error("The write ran no check");
    return { ...answers, loaded: (await archivedFiles(f)).filter(({ oid }) => loaded.has(oid)).map(({ name }) => name).sort() };
  } };
}

/** every finished item's files, each under its item's name without the folder's number or UID suffix */
async function archivedFiles(f: RefConformanceFixture): Promise<{ oid: string; path: string; name: string }[]> {
  return (await capturedEntries(f, archive)).flatMap(entry => "oid" in entry ? [{ oid: entry.oid, path: entry.path,
    name: entry.path.replace(/^(?:\d+[ab]?_)?/u, "").replaceAll(/-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|-[0-9a-f]{8}(?=\/)/gu, "") }] : []);
}

/** finish one item that keeps notes, a grant and a log beside its own record where it is a work item, each item's under its own words */
async function finish(f: RefConformanceFixture, kind: Primary, name: string): Promise<StoreRecord> {
  const reference = f.reference(kind, name), content = f.content(reference);
  const active = await seed(f, reference, kind === "work-item/record" ? JSON.stringify({ ...JSON.parse(content) as object, intent: `Finish ${name}.` })
    : kind === "cohort/document" ? `${content}About ${name}.\n` : content);
  const { owner } = active.reference;
  const beside = { "work-item/notes": `Notes of ${name}.\n`, "work-item/autonomy-grant": JSON.stringify({ name }),
    "work-item/autonomy-log": `# Autonomy Log\n\n## Log\n\n<!-- ${name} -->\n` };
  if (kind !== "cohort/document") for (const [kind, content] of Object.entries(beside)) await seed(f, RecordReferenceSchema.parse({ kind, owner }), content);
  success(await f.store.write({ ...update(f, active, active.content), placement: { kind: "completed", quarter } }));
  return success(await f.store.read({ reference: active.reference }));
}

/** delete the stored content of a finished item's own record */
async function lose(f: RefConformanceFixture, record: StoreRecord): Promise<void> {
  const own = `/${expandStoredPath(record.reference).path}`, lost = (await archivedFiles(f)).find(({ path }) => path.endsWith(own));
  if (!lost) throw new Error("The finished item has no stored record");
  await removeLooseObject(f.root, lost.oid, f.gitDir);
}

const claimed = (content: string, digit: string): string => content.replace("1".repeat(32), digit.repeat(32));
const named = (kind: KindId, name: string) => RecordReferenceSchema.parse({ kind, owner: { type: kind === "cohort/document" ? "cohort" : "work-item", name } });
const bySlug = (slug: string): LookupInput => ({ kind: "slug", slug: SlugSchema.parse(slug) });
const byClaim = (slug: string, digit: string): LookupInput => ({ kind: "claim", claim: { kind: "errand", slug: SlugSchema.parse(slug), claimId: digit.repeat(32) } });

interface Question { label: string; prepare: (f: RefConformanceFixture) => Promise<unknown>; ask: Ask; answer: unknown; loads: RegExp }

const metadataOnly = /^[^/]+\/metadata\.json$/u;
const questions: readonly Question[] = [
  { label: "a lookup of a finished design unit's name", prepare: f => finish(f, "work-item/meta", "done"), ask: view => view.lookup(bySlug("work-item-done")),
    answer: { status: "ok", result: { reference: { kind: "work-item/meta", owner: { name: "work-item-done" } } } }, loads: metadataOnly },
  { label: "a lookup of a name two finished Errands share", prepare: async f => { await finish(f, "work-item/record", "tied"); await finish(f, "work-item/record", "tied"); },
    ask: view => view.lookup(bySlug("work-item-tied")), loads: metadataOnly,
    answer: { status: "refused", refusal: { code: "ambiguous-match", tie: { liveness: "completed" }, remedy: { text: expect.stringContaining("work-item-tied") } } } },
  { label: "a lookup of a finished Errand's claim beside an open Errand with its name", loads: /^work-item-shared\/(?:metadata|errand)\.json$|\/metadata\.json$/u,
    prepare: async f => {
      const { content } = await finish(f, "work-item/record", "shared");
      await seed(f, f.reference("work-item/record", "shared"), claimed(content, "2"));
    }, ask: view => view.lookup(byClaim("work-item-shared", "1")),
    answer: { status: "ok", result: { reference: { kind: "work-item/record", owner: { name: "work-item-shared" } } } } },
  { label: "a lookup of a claim whose finished Errand lost its record", prepare: async f => { await lose(f, await finish(f, "work-item/record", "lost")); },
    ask: view => view.lookup(byClaim("work-item-lost", "1")), loads: /^work-item-lost\/(?:metadata|errand)\.json$|\/metadata\.json$/u,
    answer: { status: "refused", refusal: { code: "state-unresolvable", condition: expect.stringMatching(/^The captured claim payload [0-9a-f]+ is unavailable locally\.$/u) } } },
  { label: "a read of a finished cohort by its name", prepare: f => finish(f, "cohort/document", "done"), ask: view => view.read({ reference: named("cohort/document", "cohort-done") }),
    answer: { status: "ok", result: { reference: { owner: { name: "cohort-done" } }, placement: { kind: "completed" } } }, loads: /^cohort-cohort-done\/cohort-cohort-done\.md$|\/metadata\.json$/u },
  { label: "a read of a finished design unit's notes by its name", prepare: f => finish(f, "work-item/meta", "done"),
    ask: view => view.read({ reference: recordReferences["work-item/notes"](OwnerIdentitySchema.parse({ type: "work-item", name: "work-item-done" })) }),
    answer: { status: "ok", result: { content: "Notes of done.\n" } }, loads: /^work-item-done\/notes-work-item-done\.md$|\/metadata\.json$/u },
  { label: "a listing of finished design units", prepare: f => finish(f, "work-item/meta", "done"),
    // only the store names the version it listed
    ask: async view => ({ ...success(await view.list({ family: "work-item", kind: "work-item/meta" })), asOf: undefined }),
    answer: { status: "complete", missed: false, diagnostics: [], records: [{ reference: { kind: "work-item/meta" } }, { reference: { kind: "work-item/meta" } }] }, loads: /\/(?:meta-[a-z-]+\.md|metadata\.json)$/u },
];

describe.each(["default", "separate"] as const)("a write's checks in %s layout", layout => {
  it.each(questions)("answer $label as the store does and load no more", async ({ prepare, ask, answer, loads }) => {
    const { f, inCheck } = await checkedStore(layout);
    for (const kind of ["work-item/meta", "work-item/record", "cohort/document"] as const) await finish(f, kind, "unrelated");
    await prepare(f);
    const own = await ask(f.store);
    expect(own).toMatchObject(answer as object);

    const { before, after, loaded } = await inCheck(ask);

    expect(before).toEqual(own);
    expect(after).toEqual(own);
    expect(loaded.length).toBeGreaterThan(0);
    expect(loaded.filter(name => !loads.test(name))).toEqual([]);
  });

  it("keep their own words for a read of a finished item whose record is lost", async () => {
    const { f, inCheck } = await checkedStore(layout);
    await lose(f, await finish(f, "cohort/document", "lost"));
    const { before, after } = await inCheck(view => view.read({ reference: named("cohort/document", "cohort-lost") }));

    expect(before).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", condition: "The stored blob is not available locally",
      reference: { owner: { name: "cohort-lost" } }, remedy: { text: "Restore or fetch the missing record objects, then retry the read." } } });
    expect(after).toEqual(before);
  });
});
