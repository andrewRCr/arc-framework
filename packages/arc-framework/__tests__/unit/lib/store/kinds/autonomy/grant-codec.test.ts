/** an Errand's grant reads back whole or not at all */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mintClaimId } from "../../../../../../src/lib/errand/identity-record.js";
import { canonicalDigest } from "../../../../../../src/lib/kernel/index.js";
import { decodeAutonomyGrant, readAutonomyGrant, writeAutonomyGrant } from "../../../../../../src/lib/store/kinds/autonomy/index.js";
import { drawEntryId, entryVersion } from "../../../../../../src/lib/store/kinds/entry-fields.js";
import { wholeGrant } from "../../../../../fixtures/autonomy-grant.js";

type Json = null | string | number | boolean | Json[] | { [member: string]: Json };
const stored = (): { [member: string]: Json } => JSON.parse(writeAutonomyGrant(wholeGrant())) as { [member: string]: Json };

/** every object in a stored grant, with the path to it */
function objectsIn(value: Json, path: readonly (string | number)[] = []): { path: readonly (string | number)[]; at: { [member: string]: Json } }[] {
  if (value === null || typeof value !== "object") return [];
  const inside = Object.entries(value).flatMap(([member, held]) => objectsIn(held, [...path, Array.isArray(value) ? Number(member) : member]));
  return Array.isArray(value) ? inside : [{ path, at: value }, ...inside];
}

/** one copy of the stored grant for each object in it, changed there by `change` */
function changedAtEachObject(change: (at: { [member: string]: Json }, member?: string) => void, eachMember = false): { name: string; content: string }[] {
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
  it("is unreadable with any one member missing, which it names, and says to update", () => {
    const missing = changedAtEachObject((at, member) => { if (member !== undefined) Reflect.deleteProperty(at, member); }, true);
    expect(missing.length).toBeGreaterThan(25);
    for (const { name, content } of missing) expect(readAutonomyGrant(content), name).toMatchObject({ status: "unreadable",
      condition: expect.stringContaining(`${name}: `), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it("is unreadable with a member this build does not know, at any depth, and says to update", () => {
    const unknown = changedAtEachObject(at => { at.stopsInside = []; });
    expect(unknown.length).toBeGreaterThan(7);
    for (const { name, content } of unknown) expect(readAutonomyGrant(content), name || "(root)").toMatchObject({ status: "unreadable",
      condition: expect.stringContaining("stopsInside"), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it("is unreadable at a newer format version", () => {
    expect(readAutonomyGrant(JSON.stringify({ ...stored(), formatVersion: 2 }))).toMatchObject({ status: "unreadable",
      condition: expect.stringContaining("formatVersion"), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it.each(["", "level: merge-ready", "null", "[]", '"merge-ready"', '{"level":"merge-ready"}'])("answers for %j without throwing", content => {
    expect(readAutonomyGrant(content)).toMatchObject({ status: "unreadable", condition: expect.stringMatching(/\S/u) });
    expect(decodeAutonomyGrant(content)).toMatchObject({ success: false, error: expect.stringMatching(/\S/u) });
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
