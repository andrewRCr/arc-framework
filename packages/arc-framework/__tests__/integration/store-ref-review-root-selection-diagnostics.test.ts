/** a refused review read names the selector only when the selector's own content is what stopped it */
import { expect, it } from "vitest";
import { competingReviewRoots } from "../helpers/store/competing-review-roots.js";
import { success } from "../helpers/store/suite-tools.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef, type PlantTreeEntry } from "../helpers/store/ref-plant.js";
import { runReviewRootRepair } from "../../src/lib/store/review-root-repair.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { ArchiveQuarterSchema, canonicalize } from "../../src/lib/kernel/index.js";
import { timeLimit } from "../helpers/time-limit.js";

const quarter = ArchiveQuarterSchema.parse("2026-q4"), archive = `refs/arc/archive/${quarter}`;
const unparseable = "unparseable selector JSON";

/** a producer whose competing roots are settled by a stored selector, for a live or a completed owner */
async function selectedRoot(completed = false) {
  const f = await competingReviewRoots("default"), now = () => "2026-11-03T10:00:00Z";
  const request = { schemaVersion: 1, operation: "preview", workItem: f.owner, producerId: f.outcome.attemptId };
  const preview = success(await runReviewRootRepair({ store: f.b.store, now, request }));
  if (preview.state !== "preview-ready") throw new Error("Expected a complete initial inventory");
  success(await runReviewRootRepair({ store: f.b.store, now, request: { ...request, operation: "apply", basis: preview.basis,
    selectedRoot: f.fix.value.dispositionSet.dispositionSetId, decidedBy: "andrew", reason: "Continue the approved fix." } }));
  const selector = preview.basis.selector.reference, home = expandStoredPath(selector);
  if (completed) {
    const meta = success(await f.b.store.read({ reference: recordReferences["work-item/meta"](f.owner) }));
    success(await f.b.store.write({ action: "put", reference: meta.reference, expected: meta.version, content: meta.content,
      placement: { kind: "completed", quarter }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
  }
  const ref = completed ? archive : home.ref, saved = await capturedEntries(f.b, ref);
  const root = saved.find(entry => entry.path.endsWith(home.metadataPath))?.path.slice(0, -home.metadataPath.length);
  if (root === undefined) throw new Error("The owner's tree holds no metadata");
  const parent = (await f.b.git(["rev-parse", ref])).stdout.trim();
  const { evidence, responses } = f.nativeB, producer = f.outcome.attemptId;
  return { selector, path: `${root}${home.path}`, metadataPath: `${root}${home.metadataPath}`, root, ref,
    /** commit one deliberate change to the owner's stored entries */
    damage: async (change: (entries: readonly PlantTreeEntry[]) => readonly PlantTreeEntry[]) => {
      await plantRef(f.b.root, ref, change(saved), { parents: [parent], gitDir: f.b.gitDir });
    },
    metadata: async () => JSON.parse((await f.b.git(["show", `${ref}:${root}${home.metadataPath}`])).stdout) as
      { primary?: unknown },
    point: [() => evidence.readDispositionRecord(producer), () => responses.read(producer, "authority")],
    aggregate: [() => evidence.listDispositionRecords(), () => responses.list()] };
}

function replace(path: string, content: string) {
  return (entries: readonly PlantTreeEntry[]): PlantTreeEntry[] =>
    entries.map(entry => entry.path === path ? { path, content } : entry);
}

/** drop the producer's outcome and responses, whose own reads would refuse before the selector's */
function selectorAlone(entries: readonly PlantTreeEntry[]): PlantTreeEntry[] {
  return entries.filter(entry => !/(?:^|\/)review\/(?:evidence|outcome)-/u.test(entry.path));
}

const restores = (selector: object) => ({ refusal: { code: "record-malformed", class: "recoverable", reference: selector,
  remedy: { text: `Restore the exact selector content at ${JSON.stringify(selector)} before previewing root selection.` } } });

it("names an archived owner's malformed selector from every read", async () => {
  const f = await selectedRoot(true);
  await f.damage(replace(f.path, unparseable));
  for (const read of [...f.point, ...f.aggregate]) await expect(read()).rejects.toMatchObject(restores(f.selector));
}, timeLimit("derived147790ms"));

it.each(["a live", "an archived"] as const)("gives no selector advice for %s selector filed one folder too deep", async owner => {
  const f = await selectedRoot(owner === "an archived");
  const nested = f.path.replace("root-selection-", "root-selection-extra/");
  await f.damage(entries => entries.map(entry => entry.path === f.path ? { path: nested, content: unparseable } : entry));
  for (const read of f.aggregate) {
    const error: unknown = await read().then(() => null, (reason: unknown) => reason);
    expect(error).toMatchObject({ refusal: { code: "record-malformed", rule: "review.listing-incomplete",
      remedy: { text: expect.stringContaining(nested) } } });
    expect(error).not.toHaveProperty("refusal.reference");
  }
}, timeLimit("derived147790ms"));

it("keeps a refused read's own remedy when owner metadata lacks placement and the selector is intact", async () => {
  const f = await selectedRoot(), metadata = await f.metadata();
  delete metadata.primary;
  await f.damage(entries => selectorAlone(replace(f.metadataPath, canonicalize(metadata))(entries)));
  for (const read of [...f.point, ...f.aggregate]) {
    await expect(read()).rejects.toMatchObject({ refusal: { code: "record-malformed",
      condition: expect.stringContaining("require placement"),
      remedy: { text: expect.not.stringContaining("Restore the exact selector content") } } });
  }
}, timeLimit("derived147790ms"));

it("keeps an unreadable sibling conflict's own remedy beside malformed selector content", async () => {
  const f = await selectedRoot();
  // a point read lets valid JSON of the wrong shape through to the conflict check, and a listing does not
  await f.damage(entries => [...selectorAlone(replace(f.path, "{}")(entries)),
    { path: `${f.root}review/conflicts/broken.json`, content: "{}" }]);
  for (const read of f.point) {
    await expect(read()).rejects.toMatchObject({ refusal: { code: "record-malformed", rule: "store.conflict-evidence",
      reference: f.selector, remedy: { text: expect.stringContaining("Restore the original conflict objects") } } });
  }
}, timeLimit("derived147790ms"));

it("gives no selector advice for a malformed live entry whose path reads like an archived selector's", async () => {
  const f = await selectedRoot(), lookalike = `${archive}:01_\u0001example/${f.path}`;
  // the control character keeps the store from admitting the path as an ordinary companion file
  await f.damage(entries => [...entries, { path: lookalike, content: unparseable }]);
  for (const read of [...f.point, ...f.aggregate]) {
    await expect(read()).rejects.toMatchObject({ refusal: { rule: "review.listing-incomplete",
      remedy: { text: expect.stringContaining(lookalike) } } });
  }
}, timeLimit("derived147790ms"));
