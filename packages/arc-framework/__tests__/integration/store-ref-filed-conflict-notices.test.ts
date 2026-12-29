/** a pull that sets a change aside says so: which record, whose version stays, and the commands that settle it */
import { describe, expect, it } from "vitest";
import { refSyncFixture, type RefSyncFixture } from "../helpers/store/ref-sync.js";
import { retainedConflictFixture } from "../helpers/store/retained-conflicts.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { handleErrandQueue, handleErrandQueueSet } from "../../src/handlers/errand-queue.js";
import { ErrandQueueResultSchema } from "../../src/lib/inbox/queue.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { formatConflictToken } from "../../src/lib/status/conflict-token.js";
import { readStoreConflictToken } from "../../src/lib/status/store-conflict-token.js";
import { PullNoticeSchema, RecordReferenceSchema, type PullNotice, type RecordReference } from "../../src/lib/store/index.js";

const provenance = { verb: "user", lifecycleAction: "save" };
const person = { type: "person", name: "andrew" }, project = { type: "project", name: "project" };
type Filed = Extract<PullNotice, { kind: "conflict-filed" }>;

const inbox = (body: string): string => `# Inbox\n\n## Inbox\n\n### **First**\n\n- _Id:_ \`11111111\`\n\n${body}\n`;
const queue = (rank: string): string => `# Queue\n\n## Queue\n\n### **First**\n\n- _Inbox:_ \`project\`\n- _Rank:_ \`${rank}\`\n- _Id:_ \`11111111\`\n`;

/** pull into the second clone and keep the notices of the kind under test */
async function pullFiled(h: RefSyncFixture, client: "a" | "b" = "b"): Promise<{ filed: Filed[]; all: PullNotice[] }> {
  const all = success(await h[client].store.pull()).pulls.flatMap(({ notices }) => notices);
  return { all, filed: all.filter((notice): notice is Filed => notice.kind === "conflict-filed") };
}

/** save one record in the first clone, share it, and change it differently in each clone */
async function clash(h: RefSyncFixture, reference: RecordReference, [base, remote, local]: readonly [string, string, string]): Promise<void> {
  success(await h.a.store.write({ action: "put", reference, expected: null, content: base, provenance }));
  success(await h.a.store.push());
  success(await h.b.store.pull());
  for (const [client, content] of [[h.a, remote], [h.b, local]] as const) {
    const before = success(await client.store.read({ reference }));
    success(await client.store.write({ action: "put", reference, expected: before.version, content, provenance }));
  }
  success(await h.a.store.push());
}

describe("notices for changes a pull sets aside", () => {
  it.each([
    { merge: "an entry", kind: "project-inbox/inbox", owner: project, texts: [inbox("base"), inbox("remote"), inbox("local")],
      subject: "entry 11111111 in project-inbox/inbox", settles: ["delete the conflict markers, then run arc save and arc sync", "arc save --resolve"] },
    { merge: "lines", kind: "personal/document", key: "scratch/plans.md", owner: person, texts: ["base\n", "remote\n", "local\n"],
      subject: "personal/document scratch/plans.md for andrew", settles: ["Edit its file", "delete the conflict markers, then run arc save and arc sync"] },
    { merge: "lines with no file", kind: "personal/document", key: "plans.md", owner: person, texts: ["base\n", "remote\n", "local\n"],
      subject: "personal/document plans.md for andrew", settles: [] },
    { merge: "an entry with no file", kind: "personal/errand-queue", owner: person, texts: [queue("a1"), queue("a0"), queue("a2")],
      subject: "entry 11111111 in personal/errand-queue for andrew", settles: ["arc errand queue --json", "arc errand queue set", "`settles`"] },
    { merge: "a whole record with no file", kind: "claims/groom", key: "draft", owner: person, texts: ['{"step":0}', '{"step":1}', '{"step":2}'],
      subject: "claims/groom draft for andrew", settles: [] },
  ])("names the record, both writers and what settles $merge", async ({ kind, key, owner, texts, subject, settles }) => {
    const h = await refSyncFixture("default"), reference = RecordReferenceSchema.parse({ kind, owner, ...key === undefined ? {} : { key } });
    await clash(h, reference, texts as [string, string, string]);
    const { filed } = await pullFiled(h);
    const merged = success(await h.b.store.read({ reference }));

    expect(filed).toHaveLength(1);
    const [notice] = filed as [Filed];
    expect(notice).toMatchObject({ record: reference, conflicts: merged.conflicts });
    expect(merged.conflicts).toHaveLength(1);
    const token = formatConflictToken(merged.conflicts[0]!), other = await h.a.ports.actor(SlugSchema.parse("andrew"));
    expect(notice.condition).toContain(`Two versions of ${subject} clashed. The one saved by ${other} at `);
    expect(notice.condition).toMatch(/stays current\. The one saved by this clone at \S+ is set aside as conflict /u);
    expect(notice.condition).toContain(token);
    expect(notice.remedy).toMatchObject({ argv: ["arc", "status", "--conflicts", token], text: expect.stringContaining(`arc status --conflicts ${token}`) });
    for (const command of settles) expect(notice.remedy.text).toContain(command);
    if (settles.length === 0) expect(notice.remedy.text).not.toMatch(/its file|arc save|--discard/u);
    expect(PullNoticeSchema.safeParse(notice).success).toBe(true);
  });

  it.each([1, 2])("follows the notice to settle %i queue conflicts by their listed IDs", async (count) => {
    const h = await refSyncFixture("default"), reference = RecordReferenceSchema.parse({ kind: "personal/errand-queue", owner: person });
    const text = (first: string, second: string): string => queue(first) + (count === 1 ? "" :
      `\n### **Second**\n\n- _Inbox:_ \`project\`\n- _Rank:_ \`${second}\`\n- _Id:_ \`22222222\`\n`);
    await clash(h, reference, [text("a1", "a4"), text("a0", "a3"), text("a2", "a5")]);
    const { filed } = await pullFiled(h);
    expect(filed).toHaveLength(1);
    const [notice] = filed as [Filed];
    expect(notice.conflicts).toHaveLength(count);
    expect(notice.remedy.text).toMatch(/arc errand queue --json.*`id`.*arc errand queue set.*`settles`/u);
    expect(notice.remedy.text).toContain("Use those IDs in place of the full conflict tokens");
    for (const conflict of notice.conflicts) expect(notice.remedy.text).toContain(formatConflictToken(conflict));

    let output = "", exit = -1;
    const ports = { cwd: h.cloneB, store: h.b.store, identity: "andrew", output: {
      stdout: (line: string): void => { output = line; }, stderr: (line: string): never => { throw new Error(line); },
      exit: (code: number): void => { exit = code; },
    } };
    await handleErrandQueue({ json: true }, undefined, ports);
    const listed = ErrandQueueResultSchema.parse(JSON.parse(output));
    expect(listed.state).toBe("listed");
    if (listed.state !== "listed") throw new Error("Expected the queue to be listed");
    const settles = listed.conflicts.map(({ id }) => id);
    expect(settles).toHaveLength(count);
    expect(settles).toEqual(expect.arrayContaining(notice.conflicts.map(({ key }) => key)));
    const members = listed.members.map(({ inbox, id }) => ({ inbox, id }));
    await handleErrandQueueSet("-", undefined, { ...ports, readStdin: async () =>
      JSON.stringify({ schemaVersion: 1, expectedVersion: listed.version, members, settles }) });
    expect(exit).toBe(0);
    expect(ErrandQueueResultSchema.parse(JSON.parse(output))).toMatchObject({ state: "set", members });
    await handleErrandQueue({ json: true }, undefined, ports);
    expect(ErrandQueueResultSchema.parse(JSON.parse(output))).toMatchObject({ state: "listed", members, conflicts: [] });
  });

  it("reports several entries of one record together, once, and says nothing when changes merge cleanly", async () => {
    const h = await refSyncFixture("default"), reference = RecordReferenceSchema.parse({ kind: "project-inbox/inbox", owner: project });
    const two = (first: string, second: string): string => `${inbox(first)}\n### **Second**\n\n- _Id:_ \`22222222\`\n\n${second}\n`;
    await clash(h, reference, [two("base", "base"), two("remote", "remote"), two("local", "local")]);
    const { filed } = await pullFiled(h);
    expect(filed).toHaveLength(1);
    expect(filed[0]!.conflicts).toHaveLength(2);
    expect(filed[0]!.condition).toContain("entries 11111111, 22222222 in project-inbox/inbox");
    for (const conflict of filed[0]!.conflicts) expect(filed[0]!.remedy.text).toContain(formatConflictToken(conflict));
    expect((await pullFiled(h)).filed).toEqual([]);
    success(await h.b.store.push());
    expect((await pullFiled(h, "a")).filed).toEqual([]);

    const clean = await refSyncFixture("default");
    await clash(clean, reference, [two("base", "base"), two("remote", "base"), two("base", "local")]);
    expect((await pullFiled(clean)).filed).toEqual([]);
  });

  it.each(["edited", "archived"] as const)("names the steps for a design unit's meta when this clone %s it", async (here) => {
    const h = await refSyncFixture("default"), active = { kind: "active" as const };
    const made = success(await h.a.store.write({ action: "put", expected: null, content: makeMetaFixture("design"), placement: active, provenance,
      reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "design" } }) }));
    success(await h.a.store.push()); success(await h.b.store.pull());
    const base = success(await h.b.store.read({ reference: made.reference }));
    success(await h.a.store.write({ action: "put", reference: made.reference, expected: base.version, content: `${base.content}\nRemote line.\n`, placement: active, provenance }));
    success(await h.b.store.write({ action: "put", reference: made.reference, expected: base.version, content: `${base.content}\nLocal line.\n`,
      ...here === "edited" ? { placement: active, provenance } : { placement: { kind: "completed" as const, quarter: ArchiveQuarterSchema.parse("2026-q4") },
        provenance: { verb: "archive", lifecycleAction: "archive" } } }));
    success(await h.a.store.push());
    const { filed } = await pullFiled(h);

    expect(filed).toHaveLength(1);
    const [notice] = filed as [Filed];
    const token = formatConflictToken(notice.conflicts[0]!), kept = success(await h.b.store.read({ reference: made.reference }));
    expect(kept.content).toContain(here === "edited" ? "Remote line." : "Local line.");
    expect(notice.condition).toMatch(here === "edited" ? /saved by this clone at \S+ is set aside/u : /saved by this clone at \S+ stays current/u);
    expect(notice.remedy.text).toContain(`arc save --resolve ${token}`);
    expect(notice.remedy.text).toContain(here === "edited" ? "In the unit's own checkout" : "The unit is archived.");
  });

  it.each(["renamed", "archived"] as const)("names the notes of a unit this clone %s so that its commands work", async (here) => {
    const h = await refSyncFixture("default"), active = { kind: "active" as const };
    const made = success(await h.a.store.write({ action: "put", expected: null, content: makeMetaFixture("design"), placement: active, provenance,
      reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "design" } }) }));
    const notes = (name: string): RecordReference => RecordReferenceSchema.parse({ kind: "work-item/notes", owner: { ...made.reference.owner, name } });
    success(await h.a.store.write({ action: "put", reference: notes("design"), expected: null, content: "base\n", provenance }));
    success(await h.a.store.push()); success(await h.b.store.pull());
    const meta = success(await h.b.store.read({ reference: made.reference })), name = here === "renamed" ? "renamed" : "design";
    const change = async (client: RefSyncFixture["a"], reference: RecordReference, content: string): Promise<void> => {
      const { version } = success(await client.store.read({ reference }));
      success(await client.store.write({ action: "put", reference, expected: version, content, provenance }));
    };
    await change(h.b, notes("design"), "local\n");
    success(await h.b.store.write({ action: "put", expected: meta.version, ...here === "renamed"
      ? { reference: RecordReferenceSchema.parse({ ...made.reference, owner: { ...made.reference.owner, name } }), content: makeMetaFixture(name), placement: active,
        provenance: { verb: "rename", lifecycleAction: "rename" } }
      : { reference: made.reference, content: meta.content, placement: { kind: "completed" as const, quarter: ArchiveQuarterSchema.parse("2026-q4") },
        provenance: { verb: "archive", lifecycleAction: "archive" } } }));
    await change(h.a, notes("design"), "remote\n");
    success(await h.a.store.push());
    const { filed } = await pullFiled(h);

    expect(filed).toHaveLength(1);
    const [notice] = filed as [Filed];
    expect(notice.condition).toContain(`Two versions of work-item/notes for ${name} clashed.`);
    const found = await readStoreConflictToken({ store: h.b.store, identity: "andrew", token: formatConflictToken(notice.conflicts[0]!) });
    expect(found).toMatchObject({ status: "ok", result: { conflicts: [expect.objectContaining({ reference: notice.conflicts[0] })] } });
    if (here === "archived") expect(notice.remedy.text).toContain("It is archived, so run arc edit on its file first");
    else expect(notice.remedy.text).not.toContain("arc edit");
  });

  it("leaves an item that ended without a readable record to its own notice", async () => {
    const h = await retainedConflictFixture("default", "abandon");
    const kinds = h.pulled.pulls.flatMap(({ notices }) => notices).map(({ kind }) => kind);
    expect(kinds).toContain("ended-with-conflicts");
    expect(kinds).not.toContain("conflict-filed");
  });
});
