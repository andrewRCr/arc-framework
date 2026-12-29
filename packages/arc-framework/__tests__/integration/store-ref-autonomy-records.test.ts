/** the stored autonomy records: each reads back as its own kind, and a log two clones add to keeps both entries */
import { describe, expect, it } from "vitest";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { success } from "../helpers/store/suite-tools.js";
import { RecordReferenceSchema, type PullNotice, type RecordReference } from "../../src/lib/store/index.js";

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
    const grants: RecordReference[] = [RecordReferenceSchema.parse({ kind: "work-item/autonomy-grant", owner }),
      RecordReferenceSchema.parse({ kind: "personal/autonomy-grant", owner: { type: "person", name: "andrew" }, key: "0a1b2c3d" })];
    for (const reference of grants) {
      expect(await h.a.store.write({ action: "put", reference, expected: null, content: "level: merge-ready", provenance }))
        .toMatchObject({ status: "refused", refusal: { code: "record-malformed" } });
      success(await h.a.store.write({ action: "put", reference, expected: null, content: '{"level":"merge-ready"}', provenance }));
    }
    success(await h.a.store.push()); success(await h.b.store.pull());
    for (const [family, reference] of [["work-item", grants[0]], ["personal", grants[1]]] as const) {
      const listed = success(await h.b.store.list({ family }));
      if (listed.status !== "complete") throw new Error(`No ${family} listing`);
      expect(listed.diagnostics).toEqual([]);
      expect(listed.records.map((record) => record.reference)).toContainEqual(reference);
    }
  });
});
