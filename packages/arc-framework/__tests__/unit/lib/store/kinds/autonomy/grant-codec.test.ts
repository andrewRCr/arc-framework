/** the grant of an Errand and the one of a queue entry each read back whole or not at all */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mintClaimId } from "../../../../../../src/lib/errand/identity-record.js";
import { canonicalDigest } from "../../../../../../src/lib/kernel/index.js";
import { decodeAutonomyGrant, decodeEntryGrant, readAutonomyGrant, readEntryGrant, writeAutonomyGrant, writeEntryGrant }
  from "../../../../../../src/lib/store/kinds/autonomy/index.js";
import { drawEntryId, entryVersion } from "../../../../../../src/lib/store/kinds/entry-fields.js";
import { wholeEntryGrant, wholeGrant } from "../../../../../fixtures/autonomy-grant.js";

type Json = null | string | number | boolean | Json[] | { [member: string]: Json };
type Stored = () => { [member: string]: Json };
const stored: Stored = () => JSON.parse(writeAutonomyGrant(wholeGrant())) as { [member: string]: Json };
const storedEntry: Stored = () => JSON.parse(writeEntryGrant(wholeEntryGrant())) as { [member: string]: Json };

/** every object in a stored grant, with the path to it */
function objectsIn(value: Json, path: readonly (string | number)[] = []): { path: readonly (string | number)[]; at: { [member: string]: Json } }[] {
  if (value === null || typeof value !== "object") return [];
  const inside = Object.entries(value).flatMap(([member, held]) => objectsIn(held, [...path, Array.isArray(value) ? Number(member) : member]));
  return Array.isArray(value) ? inside : [{ path, at: value }, ...inside];
}

/** one copy of a stored grant for each object in it, changed there by `change` */
function changedAtEachObject(stored: Stored, change: (at: { [member: string]: Json }, member?: string) => void, eachMember = false): { name: string; content: string }[] {
  return objectsIn(stored()).flatMap(({ path, at }, index) => (eachMember ? Object.keys(at) : [undefined]).map(member => {
    const copy = stored(), target = objectsIn(copy)[index];
    if (target === undefined) throw new Error("The copy lost an object");
    change(target.at, member);
    return { name: [...path, member ?? ""].join("."), content: JSON.stringify(copy) };
  }));
}

describe("an Errand's stored grant", () => {
  it("reads back with every member, its subject naming the UID and the claim", () => {
    const grant = wholeGrant(), read = readAutonomyGrant(writeAutonomyGrant(grant));
    expect(read).toEqual({ status: "whole", grant });
    expect(read).toMatchObject({ grant: { subject: { kind: "errand", uid: "00000000-0000-4000-8000-000000000001", claimId: "ab".repeat(16) } } });
  });
  it("reads back where it has no plan, entry, starting commit, chosen review source or change request", () => {
    const { coordinates } = wholeGrant();
    const grant = wholeGrant({ plan: null, source: null, spanStart: null, chosenReviewSource: null,
      coordinates: { ...coordinates, publication: { ...coordinates.publication, changeRequest: null } } });
    expect(readAutonomyGrant(writeAutonomyGrant(grant))).toEqual({ status: "whole", grant });
  });
  it("takes each value in the form its own maker gives it", () => {
    const entries = [{ entry: drawEntryId(new Set(), Math.random), version: entryVersion({ section: "Description", bytes: "### **Tidy imports**" }) }];
    const grant = { ...wholeGrant(), id: drawEntryId(new Set(), Math.random), source: entries, clone: randomUUID(), generation: drawEntryId(new Set(), Math.random),
      subject: { ...wholeGrant().subject, uid: randomUUID(), claimId: mintClaimId() },
      giver: { ...wholeGrant().giver, at: new Date().toISOString() }, confirmation: { id: canonicalDigest({ level: "merge-ready" }), text: "Run it?" } };
    expect(readAutonomyGrant(writeAutonomyGrant(grant))).toEqual({ status: "whole", grant });
  });
  it.each([["the acts in another order", ["review", "publish"]], ["one act twice", ["publish", "publish"]], ["a merge", ["publish", "review", "merge"]],
    ["no act", []]] as const)("is unreadable with %s", (_case, acts) => {
    expect(readAutonomyGrant(JSON.stringify({ ...stored(), acts }))).toMatchObject({ status: "unreadable", condition: expect.stringContaining("acts") });
  });
  it.each([[["publish"]], [["review"]]] as const)("reads back with %j alone", acts => {
    expect(readAutonomyGrant(JSON.stringify({ ...stored(), acts }))).toMatchObject({ status: "whole", grant: { acts } });
  });
  it("is unreadable where a list names one entry twice", () => {
    const { coordinates } = wholeGrant(), entry = { entry: "5e6f7a8b", version: "v1:0123456789abcdef" };
    const repeated = [{ source: [entry, { ...entry, version: "v1:fedcba9876543210" }] },
      { coordinates: { ...coordinates, concern: { ...coordinates.concern, description: [entry, entry] } } }];
    expect(repeated.map(change => readAutonomyGrant(JSON.stringify({ ...stored(), ...change })).status)).toEqual(["unreadable", "unreadable"]);
  });
  it("keeps the review sources as the project lists them, in order and with a repeat", () => {
    const grant = wholeGrant({ coordinates: { ...wholeGrant().coordinates, reviewSources: ["delegated-agent", "codex", "delegated-agent"] } });
    expect(readAutonomyGrant(writeAutonomyGrant(grant))).toEqual({ status: "whole", grant });
  });
});

describe.each([
  { of: "an Errand", objects: 7, stored, read: readAutonomyGrant, decode: decodeAutonomyGrant },
  { of: "a queue entry", objects: 6, stored: storedEntry, read: (content: string) => readEntryGrant(content, "5e6f7a8b"), decode: decodeEntryGrant },
])("the stored grant of $of", ({ objects, stored, read, decode }) => {
  it("is unreadable with any one member missing, which it names, and says to update", () => {
    const missing = changedAtEachObject(stored, (at, member) => { if (member !== undefined) Reflect.deleteProperty(at, member); }, true);
    expect(missing.length).toBeGreaterThan(25);
    for (const { name, content } of missing) expect(read(content), name).toMatchObject({ status: "unreadable",
      condition: expect.stringContaining(`${name}: `), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it("is unreadable with a member this build does not know, at any depth, and says to update", () => {
    const unknown = changedAtEachObject(stored, at => { at.stopsInside = []; });
    expect(unknown.length).toBeGreaterThan(objects);
    for (const { name, content } of unknown) expect(read(content), name || "(root)").toMatchObject({ status: "unreadable",
      condition: expect.stringContaining("stopsInside"), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it("is unreadable at a newer format version", () => {
    expect(read(JSON.stringify({ ...stored(), formatVersion: 2 }))).toMatchObject({ status: "unreadable",
      condition: expect.stringContaining("formatVersion"), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it.each(["", "level: merge-ready", "null", "[]", '"merge-ready"', '{"level":"merge-ready"}'])("answers for %j without throwing", content => {
    expect(read(content)).toMatchObject({ status: "unreadable", condition: expect.stringMatching(/\S/u) });
    expect(decode(content)).toMatchObject({ success: false, error: expect.stringMatching(/\S/u) });
  });
});

describe("a queue entry's stored grant", () => {
  const entry = "5e6f7a8b", read = (changes: { [member: string]: Json }) => readEntryGrant(JSON.stringify({ ...storedEntry(), ...changes }), entry);
  const coordinatesWith = (changes: { [member: string]: Json }): { [member: string]: Json } => ({ coordinates: { ...wholeEntryGrant().coordinates, ...changes } });

  it("reads back with every member, the entry's text and the version approved", () => {
    const grant = wholeEntryGrant();
    expect(readEntryGrant(writeEntryGrant(grant), entry)).toEqual({ status: "whole", grant });
    expect(grant).toMatchObject({ source: [{ entry, version: "v1:0123456789abcdef" }], coordinates: { concern: { text: expect.stringContaining("Imports are unsorted.") } } });
  });
  it("reads back where the person chose no review source", () => {
    const grant = wholeEntryGrant({ chosenReviewSource: null });
    expect(readEntryGrant(writeEntryGrant(grant), entry)).toEqual({ status: "whole", grant });
  });
  it.each(["subject", "clone", "generation", "spanStart"] as const)("is unreadable with an Errand's %s", member => {
    expect(read({ [member]: stored()[member] ?? null })).toMatchObject({ status: "unreadable", condition: expect.stringContaining(member) });
  });
  it.each([
    ["an approved plan", "plan", { plan: "Sort each file's imports." }],
    ["a change request", "coordinates.publication.changeRequest", coordinatesWith({ publication: { ...wholeEntryGrant().coordinates.publication, changeRequest: 42 } })],
    ["the entries of a description", "coordinates.concern", coordinatesWith({ concern: { ...wholeEntryGrant().coordinates.concern, description: [] } })],
    ["no entry", "source", { source: null }], ["an empty list of entries", "source", { source: [] }],
    ["two entries", "source", { source: [...wholeEntryGrant().source, { entry: "6f7a8b9c", version: "v1:fedcba9876543210" }] }],
  ])("is unreadable with %s", (_case, member, changes) => {
    expect(read(changes)).toMatchObject({ status: "unreadable", condition: expect.stringContaining(`${member}: `) });
  });
  it("is unreadable under another entry's ID, and says to update", () => {
    expect(readEntryGrant(writeEntryGrant(wholeEntryGrant()), "6f7a8b9c")).toMatchObject({ status: "unreadable",
      condition: expect.stringMatching(/6f7a8b9c.*5e6f7a8b/u), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
});
