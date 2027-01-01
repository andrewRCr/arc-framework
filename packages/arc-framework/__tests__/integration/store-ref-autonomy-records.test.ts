/** the stored autonomy records: each reads back as its own kind, a log two clones add to keeps both entries, and a grant
 * is stored whole or not at all */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wholeEntryGrant, wholeGrant } from "../fixtures/autonomy-grant.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { configureEngineCheckout } from "../helpers/store/projection/engine-fixture.js";
import { refSyncFixture, type RefSyncFixture } from "../helpers/store/ref-sync.js";
import { descriptionOf, errandRecord, newerBuild, newerGrant, put, sharedErrand } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { RecordReferenceSchema, recordReferences, type OwnerIdentity, type PullNotice, type RecordReference } from "../../src/lib/store/index.js";
import { readStoredAutonomyGrant, replaceAutonomyGrant, writeAutonomyGrant, writeEntryGrant, type StandingGrantRecords }
  from "../../src/lib/store/kinds/autonomy/index.js";
import { endProjection, startProjection, type ProjectionStartResult } from "../../src/lib/store/projection/engine.js";

const provenance = { verb: "user", lifecycleAction: "save" };
const logEntry = (id: string, text: string): string => `### **Stop**\n\n- _Id:_ \`${id}\`\n\n${text}\n`;
const log = (...entries: string[]): string => `# Autonomy Log\n\n## Log\n\n${entries.join("\n")}`;

/** two clones that share a work item and its log */
async function sharedLog(content: string) {
  const h = await refSyncFixture("default"), placement = { kind: "active" as const };
  const primary = success(await h.a.store.write({ action: "put", expected: null, content: makeMetaFixture("design"), placement, provenance,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "design" } }) }));
  const { owner } = primary.reference, reference = RecordReferenceSchema.parse({ kind: "work-item/autonomy-log", owner });
  success(await h.a.store.write({ action: "put", reference, expected: null, content, provenance }));
  success(await h.a.store.push());
  success(await h.b.store.pull());
  return { h, owner, reference };
}

const UNGIVEN: StandingGrantRecords = { grant: { status: "none" }, log: null };
const LOG = log(logEntry("aaaaaaaa", "Given."));
/** both records of an Errand's run as a clone reads them, which a change to the grant names */
async function standingIn({ store }: Client, owner: OwnerIdentity): Promise<StandingGrantRecords> {
  const read = await store.read({ reference: recordReferences["work-item/autonomy-log"](owner) });
  return { grant: success(await readStoredAutonomyGrant(store, owner)), log: read.status === "ok" ? read.result : null };
}

/** change the log in both clones, share the first change, and pull it into the second */
async function changeInBoth({ h, reference }: Awaited<ReturnType<typeof sharedLog>>, first: string, second: string): Promise<PullNotice[]> {
  for (const [client, content] of [[h.a, first], [h.b, second]] as const) {
    const before = success(await client.store.read({ reference }));
    success(await client.store.write({ action: "put", reference, expected: before.version, content, provenance }));
  }
  success(await h.a.store.push());
  return success(await h.b.store.pull()).pulls.flatMap(({ notices }) => notices);
}

describe("stored autonomy records", () => {
  it("keeps the entries two clones add to one log", async () => {
    const opened = logEntry("11111111", "Opened."), shared = await sharedLog(log(opened));
    const notices = await changeInBoth(shared, log(opened, logEntry("22222222", "First clone.")), log(opened, logEntry("33333333", "Second clone.")));
    const merged = success(await shared.h.b.store.read({ reference: shared.reference }));
    expect(notices.filter(({ kind }) => kind === "conflict-filed")).toEqual([]);
    expect(merged.conflicts).toEqual([]);
    expect(merged.content.match(/_Id:_ `\w+`/gu)?.sort()).toEqual(["_Id:_ `11111111`", "_Id:_ `22222222`", "_Id:_ `33333333`"]);
  });
  it("names no file when one log entry is changed in both clones", async () => {
    const shared = await sharedLog(log(logEntry("11111111", "Opened.")));
    const notices = await changeInBoth(shared, log(logEntry("11111111", "First clone.")), log(logEntry("11111111", "Second clone.")));
    const filed = notices.filter(({ kind }) => kind === "conflict-filed");
    expect(filed).toHaveLength(1);
    expect(filed[0]?.condition).toContain("entry 11111111 in work-item/autonomy-log for design");
    expect(filed[0]?.remedy.text).toMatch(/arc store conflict \S+ work-item\/conflict-record \S+ --discard/u);
    expect(filed[0]?.remedy.text).not.toMatch(/its file|arc save/u);
  });
  it("refuses a malformed log entry without naming a file, and takes the corrected log", async () => {
    const { h, reference } = await sharedLog(log(logEntry("11111111", "Opened."))), { version } = success(await h.a.store.read({ reference }));
    const write = (id: string) => h.a.store.write({ action: "put", reference, expected: version, content: log(logEntry(id, "Opened.")), provenance });
    expect(await write("xyz")).toMatchObject({ status: "refused", refusal: { code: "record-malformed", class: "recoverable",
      remedy: { text: "Correct each named entry, then retry." } } });
    success(await write("22222222"));
  });
  it("reads each grant back as its own kind and takes no text that isn't JSON", async () => {
    const { h, owner } = await sharedLog(log(logEntry("11111111", "Opened.")));
    const grants: { reference: RecordReference; content: string }[] = [
      { reference: recordReferences["work-item/autonomy-grant"](owner), content: writeAutonomyGrant(wholeGrant()) },
      { reference: RecordReferenceSchema.parse({ kind: "personal/autonomy-grant", owner: { type: "person", name: "andrew" }, key: "5e6f7a8b" }),
        content: writeEntryGrant(wholeEntryGrant()) }];
    for (const { reference, content } of grants) {
      expect(await h.a.store.write({ action: "put", reference, expected: null, content: "level: merge-ready", provenance }))
        .toMatchObject({ status: "refused", refusal: { code: "record-malformed" } });
      success(await h.a.store.write({ action: "put", reference, expected: null, content, provenance }));
    }
    success(await h.a.store.push()); success(await h.b.store.pull());
    for (const [family, grant] of [["work-item", grants[0]], ["personal", grants[1]]] as const) {
      const listed = success(await h.b.store.list({ family }));
      if (listed.status !== "complete") throw new Error(`No ${family} listing`);
      expect(listed.diagnostics).toEqual([]);
      expect(listed.records.map((record) => record.reference)).toContainEqual(grant?.reference);
    }
  });
});

type Client = RefSyncFixture["a"];

async function refresh({ root: checkout, store }: Client, rebuildProjection = false): Promise<ProjectionStartResult> {
  const started = await startProjection({ checkout, store, rebuildProjection });
  await endProjection({ checkout, store });
  return started;
}

/** the files under a checkout's `.arc`, leaving out the projection's own bookkeeping */
async function laidFiles(checkout: string): Promise<string[]> {
  const entries = await readdir(join(checkout, ".arc"), { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(checkout.length + 1).replaceAll("\\", "/"))
    .filter((path) => !path.startsWith(".arc/system/.local/") && !path.endsWith(".npmignore")).sort();
}

const errandFile = ".arc/active/in-flight/errands/tidy-imports/errand-tidy-imports.md";

describe("an Errand's stored grant", () => {
  it("is refused as a write where it does not hold every term", async () => {
    const { h, owner } = await sharedErrand();
    for (const content of ['{"level":"merge-ready"}', newerGrant(3)]) {
      expect(await h.a.store.write({ action: "put", reference: recordReferences["work-item/autonomy-grant"](owner), expected: null, content, provenance }))
        .toMatchObject({ status: "refused", refusal: { code: "record-malformed", condition: expect.stringContaining("formatVersion") } });
    }
    expect(await readStoredAutonomyGrant(h.a.store, owner)).toEqual({ status: "ok", result: { status: "none" } });
  });
  it.each([
    ["replaced it", ({ store }: Client, grant: RecordReference) => put(store, grant, writeAutonomyGrant(wholeGrant({ passCeiling: 1 }))),
      { status: "whole", grant: wholeGrant({ passCeiling: 1 }) }],
    ["removed it", async ({ store }: Client, grant: RecordReference) => success(await store.write({ action: "remove", reference: grant, provenance,
      expected: success(await store.read({ reference: grant })).version })), { status: "none" }],
    ["rewrote it with a newer build", (client: Client, grant: RecordReference) => put(newerBuild(client), grant, newerGrant(1)),
      { status: "unreadable", remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } }],
    ["added to the log alone", ({ store }: Client, grant: RecordReference) => put(store, recordReferences["work-item/autonomy-log"](grant.owner),
      log(logEntry("aaaaaaaa", "Given."), logEntry("bbbbbbbb", "Ended."))), { status: "whole", grant: wholeGrant() }],
  ] as const)("keeps what stands, and reports it, when a second clone writes after the first %s", async (_case, move, found) => {
    const { h, grant, owner, share } = await sharedErrand();
    expect(await replaceAutonomyGrant(h.a.store, owner, { grant: wholeGrant(), log: LOG, standing: UNGIVEN }, provenance)).toEqual({ status: "written" });
    await share();
    const standing = await standingIn(h.b, owner);
    expect(standing).toMatchObject({ grant: { status: "whole" }, log: { content: LOG } });
    await move(h.a, grant);
    await share();

    const before = success(await h.b.store.version());
    const lost = await replaceAutonomyGrant(h.b.store, owner, { grant: wholeGrant({ passCeiling: 9 }), log: log(logEntry("aaaaaaaa", "Given."), logEntry("cccccccc", "Given again.")), standing },
      provenance);
    expect(lost).toMatchObject({ status: "moved-on", found });
    expect(success(await h.b.store.version())).toBe(before);
    expect(success(await readStoredAutonomyGrant(h.b.store, owner))).toEqual(lost.status === "moved-on" ? lost.found : null);
  });
  it("settles the conflict that stood when it was read, and is refused over one that opened since", async () => {
    const { h, owner, share } = await sharedErrand();
    await share();
    for (const [client, passCeiling] of [[h.a, 1], [h.b, 2]] as const)
      expect(await replaceAutonomyGrant(client.store, owner, { grant: wholeGrant({ passCeiling }), log: LOG, standing: UNGIVEN }, provenance)).toEqual({ status: "written" });
    const alone = await standingIn(h.b, owner);
    success(await h.a.store.push());
    success(await h.b.store.pull());
    const clash = await standingIn(h.b, owner), change = { grant: wholeGrant({ passCeiling: 9 }), log: LOG };
    if (clash.grant.status === "none" || alone.grant.status === "none") throw new Error("The second clone lost its grant");
    expect(clash.grant.conflicts).toHaveLength(1);
    // the version that stands, named with no word of the conflict beside it
    const unseen = { ...clash, grant: { ...clash.grant, conflicts: [] } };
    for (const standing of [alone, unseen]) expect(await replaceAutonomyGrant(h.b.store, owner, { ...change, standing }, provenance)).toMatchObject({ status: "moved-on", found: clash.grant });
    expect(await standingIn(h.b, owner)).toEqual(clash);

    expect(await replaceAutonomyGrant(h.b.store, owner, { ...change, standing: clash }, provenance)).toEqual({ status: "written" });
    expect(await standingIn(h.b, owner)).toMatchObject({ grant: { status: "whole", grant: { passCeiling: 9 }, conflicts: [] } });
  });
  it("lays no file in a checkout, after a refresh or a full rebuild", async () => {
    const { h, primary, description, owner, share } = await sharedErrand();
    await configureEngineCheckout(h.cloneB);
    await share();
    expect(await refresh(h.b)).toMatchObject({ kind: "ready", applied: "rebuilt" });
    expect(await laidFiles(h.cloneB)).toEqual([errandFile]);

    expect(await replaceAutonomyGrant(h.a.store, owner, { grant: wholeGrant(), log: LOG, standing: UNGIVEN }, provenance)).toEqual({ status: "written" });
    await put(h.a.store, description, descriptionOf("Sort every import."));
    await put(h.a.store, primary, errandRecord("Sort every import."), { kind: "active" });
    await share();
    for (const [rebuild, applied] of [[false, "replayed"], [true, "rebuilt"]] as const) {
      expect(await refresh(h.b, rebuild)).toMatchObject({ kind: "ready", applied });
      expect(await laidFiles(h.cloneB)).toEqual([errandFile]);
      expect(await readFile(join(h.cloneB, errandFile), "utf8")).toContain("Sort every import.");
    }
    expect(success(await readStoredAutonomyGrant(h.b.store, owner))).toMatchObject({ status: "whole", grant: wholeGrant() });
  });
  it("stays readable around a grant that only a newer build can read", async () => {
    const { h, primary, description, grant, owner, share } = await sharedErrand(), newer = newerBuild(h.a);
    await put(newer, grant, newerGrant(3));
    await share();
    await configureEngineCheckout(h.cloneB);
    expect(await readStoredAutonomyGrant(h.b.store, owner)).toMatchObject({ status: "ok", result: { status: "unreadable",
      condition: expect.stringContaining("namedStops"), remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } } });
    const listed = success(await h.b.store.list({ family: "work-item" }));
    expect(listed).toMatchObject({ status: "complete", diagnostics: [{ kind: "malformed", key: expect.stringMatching(/^autonomy-grant-/u) }] });
    expect(listed.status === "complete" ? listed.records.map(({ reference }) => reference) : []).toEqual(expect.arrayContaining([primary, description]));
    expect(await refresh(h.b)).toMatchObject({ kind: "ready" });

    // each clone changes another record of the Errand, so the pull has both to merge around the grant
    await put(h.b.store, description, descriptionOf("Sort every import."));
    await put(newer, grant, newerGrant(4));
    await put(newer, primary, errandRecord("Sort each import."), { kind: "active" });
    success(await h.a.store.push());
    expect(success(await h.b.store.pull()).pulls).toMatchObject([{ status: "pulled", notices: [] }]);
    expect(success(await h.b.store.push()).publishes[0]).toMatchObject({ status: "pushed" });
    expect(success(await h.b.store.read({ reference: grant })).content).toContain('"passCeiling":4');
    // a refresh that gave up on the grant would rebuild the checkout's files each time
    for (const [rebuild, applied] of [[false, "replayed"], [true, "rebuilt"]] as const) {
      expect(await refresh(h.b, rebuild)).toMatchObject({ kind: "ready", applied });
      expect(await laidFiles(h.cloneB)).toEqual([errandFile]);
      expect(await readFile(join(h.cloneB, errandFile), "utf8")).toContain("Sort every import.");
    }
  });
});
