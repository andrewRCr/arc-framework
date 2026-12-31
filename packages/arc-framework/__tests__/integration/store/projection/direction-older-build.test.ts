/** a build from before the direction documents, at work in a clone that holds one, beside this build */
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecordReference } from "../../../../src/lib/store/identity.js";
import { KIND_REGISTRY } from "../../../../src/lib/store/registry.js";
import { makeGitExec } from "../../../helpers/integration.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { completeCutMapFixture } from "../../../fixtures/decompose-v4.js";
import { entryText } from "../../../helpers/direction-document.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { ADDED_KINDS, arc, cloneHelpers, loadOlder, type Build } from "../../../helpers/store/older-build.js";
import { concern, direction, edit, entry, FILE, inbox, INBOX, laid, locate, REF, text, tip } from "../../../helpers/store/projection/direction-clones.js";
import { removalRecord } from "../../../helpers/store/removal-writes.js";
import { success } from "../../../helpers/store/suite-tools.js";

afterEach(() => { vi.unstubAllEnvs(); });

const DOCUMENT = "## Ready by spring\n\n- _Id:_ `aaaaaaaa`\n\n### A shared inbox\n\n- _Id:_ `bbbbbbbb`\n- _Why here:_ A must-have.\n\n### Tidy the help\n\n- _Id:_ `cccccccc`\n";
/** the commands that a person runs from day to day */
const COMMANDS = [["status", "--json"], ["status", "--session-init", "--json"], ["inbox", "project", "--json"], ["save", "--json"], ["sync", "--json"], ["sync", "--json"]] as const;

/** two clones of a project that is set up for `arc` itself */
async function project() {
  vi.stubEnv("ARC_IN_REPO_STORE", "");
  const { command, directionClones, put, worktree } = await cloneHelpers(), h = await directionClones();
  for (const clone of [h.cloneA, h.cloneB]) {
    const git = makeGitExec(clone);
    await mkdir(join(clone, ".arc/system"), { recursive: true });
    await writeFile(join(clone, ".arc/system/arc-config.yml"), "branch.base: main\n");
    await git("git", ["add", ".arc/system/arc-config.yml", ".gitignore", ".arc/user/.npmignore"]);
    await git("git", ["commit", "-m", "Set up ARC"]);
  }
  return { h, command, put, worktree };
}

/** a project whose own checkout and one more were both laid by this build, with the document's file in each */
async function beside() {
  const { h, command, put, worktree } = await project();
  await command(h.cloneA, async store => { await put(store, inbox, concern("Concern")); await put(store, direction, DOCUMENT); });
  const linked = await worktree(h.cloneA);
  await command(linked);
  expect(await entry(linked)).toMatchObject({ kind: "record", pending: false });
  return { h, linked, command, put };
}

/** start a design unit in a clone */
async function start({ h }: Pick<Awaited<ReturnType<typeof project>>, "h">, name: string): Promise<void> {
  success(await h.a.store.write({ action: "put", reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })), expected: null,
    content: makeMetaFixture(name, { state: "Active", owner: "andrew" }), placement: { kind: "active" }, provenance: { verb: "start", lifecycleAction: "activate" } }));
}

/** the same, where the other checkout holds an edit of the document that cannot be stored */
async function besideWaiting() {
  const { h, linked, command, put } = await beside();
  await edit(linked, content => content.replace("- _Why here:_ A must-have.", "- _Work:_ no backticks"));
  await put(h.a.store, direction, DOCUMENT.replace("### Tidy the help", "### Tidy all of the help"));
  await command(linked);
  expect(await entry(linked)).toMatchObject({ kind: "record", pending: true });
  return { h, linked };
}

const inboxOf = (checkout: string) => text(checkout, INBOX);
const capture = async (checkout: string, title: string) => {
  await writeFile(join(checkout, INBOX), `${await inboxOf(checkout) ?? ""}\n### **${title}**\n- _Created:_ \`2026-01-02\`\n\nMore prose\n`);
};
/** what an answer says of the moment it was given at: the time, and that starts have been slow on this machine */
const MOMENT = [[/\d{4}-\d{2}-\d{2}T[\d:.]+Z/gu, "<time>"], [/"tripwires":\[[^\]]*\],/gu, ""]] as const;
/** run every day-to-day command, and give what each one answered but for the moment it ran at */
async function everyCommand(build: Build, checkout: string): Promise<{ command: string; exitCode: number; stdout: string; stderr: string }[]> {
  const rows = [];
  for (const argv of COMMANDS) {
    const { exitCode, stdout, stderr } = await arc(build, checkout, ...argv);
    rows.push({ command: argv.join(" "), exitCode, stdout: MOMENT.reduce((text, [said, kept]) => text.replace(said, kept), stdout), stderr });
  }
  return rows;
}

/** expect that every command ran and had nothing to report */
function expectQuiet(rows: Awaited<ReturnType<typeof everyCommand>>): void {
  expect(rows.map(({ command, exitCode, stderr }) => ({ command, exitCode, stderr }))).toEqual(COMMANDS.map(argv => ({ command: argv.join(" "), exitCode: 0, stderr: "" })));
}
/** what an older build says of a record whose kind it does not have */
const UNKNOWN = "This build has no project-vector/direction record kind.";
/** what one says that has no check for that, which names nothing */
const UNGUARDED = "Cannot read properties of undefined";
/** the document as both copies of its reason read once a person changed it */
const changed = DOCUMENT.replace("A must-have.", "Everyone asks for it.");

describe("an older build", () => {
  it("has none of the kinds that this build marks as standing outside the state token, and every other one", async () => {
    expect([...ADDED_KINDS].sort()).toEqual(["project-vector/conflict-record", "project-vector/direction", "user-vector/conflict-record", "user-vector/direction"]);
    const kinds = await loadOlder(async () => {
      const { KIND_REGISTRY, FAMILY_REGISTRY } = await import("../../../../src/lib/store/registry.js"), { RemovalRecordSchema } = await import("../../../../src/lib/store/removal-record.js");
      const { DOCUMENT_KINDS } = await import("../../../../src/lib/store/documents.js");
      const accepts = (list: RecordReference) => RemovalRecordSchema.safeParse(removalRecord(list, "bbbbbbbb")).success;
      return { registered: Object.keys(KIND_REGISTRY), documents: DOCUMENT_KINDS, families: [FAMILY_REGISTRY["project-vector"], FAMILY_REGISTRY["user-vector"]], accepts: [accepts(inbox), accepts(direction)] };
    });
    expect(kinds).toMatchObject({ documents: [], families: [{ ref: null, reserved: true }, { ref: null, reserved: true }], accepts: [true, false] });
    for (const family of kinds.families) expect(family).not.toHaveProperty("outsideToken");
    expect(kinds.registered).toEqual(Object.keys(KIND_REGISTRY).filter(kind => !(ADDED_KINDS as readonly string[]).includes(kind)));
  });

  it("runs as it did in a clone that holds a document with a conflict and a removal, and moves none of it", async () => {
    const { h, put } = await project(), git = makeGitExec(h.cloneA);
    await put(h.a.store, inbox, concern("Concern"));
    await put(h.a.store, direction, DOCUMENT);
    const { version } = success(await h.a.store.read({ reference: direction }));
    await put(h.a.store, direction, changed);
    success(await h.a.store.write({ action: "put", reference: direction, content: DOCUMENT.replace("A must-have.", "Nobody can do without."), expected: version,
      provenance: { verb: "edit", lifecycleAction: "save" } }));
    const current = success(await h.a.store.read({ reference: direction }));
    expect(current.conflicts).toHaveLength(1);
    success(await h.a.store.batch({ writes: [{ action: "put", reference: current.reference, expected: current.version, content: current.content.replace(/\n### Tidy the help[\s\S]*/u, "") }],
      provenance: { verb: "entry-remove", lifecycleAction: "remove", removals: [removalRecord(current.reference, "cccccccc")] } }));
    const held = await tip(h.cloneA);
    expect((await git("git", ["log", "-1", "--format=%B", REF])).stdout).toContain("cccccccc");
    // the clone as it was before anybody wrote the document, once its first sync has published the rest
    await git("git", ["update-ref", "-d", REF]);
    await everyCommand("older", h.cloneA);
    const before = await everyCommand("older", h.cloneA);
    expectQuiet(before);
    await git("git", ["update-ref", REF, held]);
    expect(await everyCommand("older", h.cloneA)).toEqual(before);
    expect(await tip(h.cloneA)).toBe(held);
    expect((await makeGitExec(h.origin)("git", ["for-each-ref", REF])).stdout).toBe("");
  });

  it("fetches a copy of another clone's document and makes none of its own", async () => {
    const { h, put } = await project();
    await put(h.b.store, direction, DOCUMENT);
    success(await h.b.store.push());
    const published = await tip(h.cloneB);
    expectQuiet(await everyCommand("older", h.cloneA));
    const { stdout } = await makeGitExec(h.cloneA)("git", ["for-each-ref", "--format=%(refname) %(objectname)", "refs/arc/project", "refs/arc-remotes/origin/project"]);
    expect(stdout.split("\n").filter(row => row.includes("direction"))).toEqual([`refs/arc-remotes/origin/project/direction ${published}`]);
  });

  it.each(["as it was laid", "edited"])("refreshes another checkout's other files and leaves its document, %s", async state => {
    const { h, linked } = await beside();
    if (state === "edited") await edit(linked, content => content.replace(DOCUMENT, changed));
    const before = [await text(linked), await entry(linked), await laid(linked), await tip(h.cloneA)];
    await capture(h.cloneA, "Another concern");
    expect(await arc("older", h.cloneA, "save", "--json")).toMatchObject({ exitCode: 0, stderr: "" });
    expect(await inboxOf(linked)).toContain("Another concern");
    expect([await text(linked), await entry(linked), await laid(linked), await tip(h.cloneA)]).toEqual(before);
    // the checkout's own next command, by this build, has the document as the person left it, and stores that
    expect(await arc("this", linked, "save", "--json")).toMatchObject({ exitCode: 0, stderr: "" });
    expect(await text(linked)).toContain(state === "edited" ? changed : DOCUMENT);
    expect(await tip(h.cloneA) === before[3]).toBe(state !== "edited");
  });

  it("saves beside a checkout whose document waits, names it, and leaves it alone", async () => {
    const { h, linked } = await besideWaiting();
    const before = [await text(linked), await entry(linked), await laid(linked), await tip(h.cloneA)];
    await capture(h.cloneA, "Another concern");
    expect(await arc("older", h.cloneA, "save", "--json")).toMatchObject({ exitCode: 0, stderr: expect.stringContaining(`${linked}: store.kind: ${UNKNOWN}`) });
    expect(await inboxOf(h.cloneA)).toContain("Another concern");
    expect([await text(linked), await entry(linked), await laid(linked), await tip(h.cloneA)]).toEqual(before);
    expect(await arc("this", linked, "status", "--json")).toMatchObject({ exitCode: 0 });
    expect(await inboxOf(linked)).toContain("Another concern");
    await edit(linked, content => content.replace("no backticks", "`shared-inbox`"));
    expect(await arc("this", linked, "save", "--json")).toMatchObject({ exitCode: 0, stderr: "" });
    expect(await text(linked)).toMatch(/- _Work:_ `shared-inbox`\n[\s\S]*### Tidy all of the help\n/u);
  });

  it("runs every command in a checkout whose own index holds the document, and names the file once that changed", async () => {
    const { h } = await beside(), before = [await text(h.cloneA), await tip(h.cloneA)];
    expectQuiet(await everyCommand("older", h.cloneA));
    expect([await text(h.cloneA), await tip(h.cloneA)]).toEqual(before);
    await edit(h.cloneA, content => content.replace(DOCUMENT, changed));
    await capture(h.cloneA, "Another concern");
    const [edited, held] = [await text(h.cloneA), await entry(h.cloneA)];
    for (const { command, exitCode, stderr } of await everyCommand("older", h.cloneA)) {
      expect({ command, exitCode, stderr }).toEqual({ command, exitCode: 0, stderr: expect.stringContaining(`${FILE}: store.kind: ${UNKNOWN}`) });
    }
    expect([await text(h.cloneA), await tip(h.cloneA)]).toEqual([edited, before[1]]);
    expect(await entry(h.cloneA)).toMatchObject({ kind: "record", base: held?.kind === "record" ? held.base : null });
    expect((await makeGitExec(h.cloneA)("git", ["show", "refs/arc/project/inbox:ATOMIC-INBOX.md"])).stdout).toContain("Another concern");
    // the edit is still there for this build to store
    expect(await arc("this", h.cloneA, "save", "--json")).toMatchObject({ exitCode: 0, stderr: "" });
    expect((await makeGitExec(h.cloneA)("git", ["show", `${REF}:DIRECTION.PROJECT.md`])).stdout).toContain(changed.trimEnd());
  });

  it("lands a unit and leaves its entry flagged, until a landing by this build takes that out with its own", async () => {
    const p = await project(), { h, put } = p, entries = [entryText("a0000001", "First", ["one"]), entryText("a0000002", "Second", ["two"]), entryText("a0000003", "Third", ["later"])];
    for (const name of ["one", "two"]) await start(p, name);
    await put(h.a.store, direction, entries.join(""));
    expect(await arc("older", h.cloneA, "archive", "one", "--yes")).toMatchObject({ exitCode: 0 });
    expect(success(await h.a.store.read({ reference: direction })).content).toBe(entries.join(""));
    expect((await arc("this", h.cloneA, "direction")).stdout).toMatch(/1\. First[^\n]*\n {3}`one` shipped\n {3}Flag: All of its work has shipped\./u);
    expect(await arc("this", h.cloneA, "archive", "two", "--yes")).toMatchObject({ exitCode: 0 });
    expect(success(await h.a.store.read({ reference: direction })).content).toBe(entries[2]);
    expect(await text(h.cloneA)).toMatch(/### Third/u);
    expect(await text(h.cloneA)).not.toMatch(/### (?:First|Second)/u);
  });

  it.each(["older", "this"] as const)("splits a unit and leaves the name that it retires flagged, where this build puts in the units that hold its work: %s", async build => {
    const { h, put } = await project(), owner = (name: string) => OwnerIdentitySchema.parse({ type: "work-item", name }), draft = (name: string) => recordReferences["work-item/draft"](owner(name));
    const decompose = async (as: Build, ...args: string[]) => { const { exitCode, stdout, stderr } = await arc(as, h.cloneA, "decompose", "origin", ...args); expect(exitCode, stdout + stderr).toBe(0); return JSON.parse(stdout) as Record<string, unknown>; };
    success(await h.a.store.write({ action: "put", reference: recordReferences["work-item/meta"](owner("origin")), expected: null, placement: { kind: "backlog", commitment: "planned" },
      content: makeMetaFixture("origin", { state: "Planning", currentWorkflow: null, owner: "andrew", design: ["draft-origin.md"] }), provenance: { verb: "start", lifecycleAction: "create" } }));
    await put(h.a.store, draft("origin"), "# Origin\n\n## Scope\n\nOwned work.\n");
    await put(h.a.store, direction, entryText("a0000001", "First", ["origin"]));
    const { machine } = await decompose("this", "--preflight");
    await writeFile(join(h.cloneA, "cut.json"), JSON.stringify(completeCutMapFixture(machine as Parameters<typeof completeCutMapFixture>[0])));
    await decompose("this", "--execute", "cut.json");
    const scaffold = success(await h.a.store.read({ reference: draft("member-a") }));
    await put(h.a.store, scaffold.reference, `${scaffold.content}\nOwned work, with detail of its own.\n`);
    const shown = await decompose(build, "--finish");
    if (build === "this") expect(shown).toMatchObject({ direction: { entries: [{ id: "a0000001", title: "First", before: ["origin"], after: ["member-a", "member-b"] }], notAdded: [], problems: [] } });
    await decompose(build, "--finish", "--apply", String(shown.applyAuthority));
    expect(success(await h.a.store.read({ reference: direction })).content).toContain(build === "older" ? "- _Work:_ `origin`\n" : "- _Work:_ `member-a`, `member-b`\n");
    const { stdout } = await arc("this", h.cloneA, "direction");
    if (build === "older") expect(stdout).toContain("Flag: `origin` fits no design unit.");
    else expect(stdout).not.toContain("fits no design unit");
  });

  describe("from before a build could report a record kind that it does not have", () => {
    it("saves beside a checkout whose document waits, and refreshes nothing there until that checkout's own next command", async () => {
      const { h, linked } = await besideWaiting(), before = [await text(linked), await entry(linked), await tip(h.cloneA)];
      await capture(h.cloneA, "Another concern");
      expect(await arc("unguarded", h.cloneA, "save", "--json")).toMatchObject({ exitCode: 0, stderr: expect.stringContaining(`${linked}: Fan-out failed: ${UNGUARDED}`) });
      expect(await inboxOf(h.cloneA)).toContain("Another concern");
      expect(await inboxOf(linked)).not.toContain("Another concern");
      expect([await text(linked), await entry(linked), await tip(h.cloneA)]).toEqual(before);
      expect(await arc("this", linked, "status", "--json")).toMatchObject({ exitCode: 0 });
      expect(await inboxOf(linked)).toContain("Another concern");
    });

    it("fails in a checkout whose own index holds the document once the file changed, and changes nothing", async () => {
      const { h } = await beside(), held = await tip(h.cloneA);
      expectQuiet(await everyCommand("unguarded", h.cloneA));
      await edit(h.cloneA, content => content.replace(DOCUMENT, changed));
      const edited = await text(h.cloneA);
      for (const { command, exitCode, stderr } of await everyCommand("unguarded", h.cloneA)) {
        expect({ command, exitCode, stderr }).toEqual({ command, exitCode: 1, stderr: expect.stringContaining(UNGUARDED) });
      }
      expect([await text(h.cloneA), await tip(h.cloneA)]).toEqual([edited, held]);
      // the way back to it: its own commands run again once the index and the file are gone
      await rm(join((await locate(h.cloneA)).stateDir, "index"));
      await rm(join(h.cloneA, FILE));
      expect((await everyCommand("unguarded", h.cloneA)).map(({ exitCode }) => exitCode)).toEqual(COMMANDS.map(() => 0));
    });
  });

  it("lays nothing again in its own checkout when this build saves the document beside it", async () => {
    const { h, command, put, worktree } = await project();
    await command(h.cloneA, store => put(store, inbox, concern("Concern")));
    const linked = await worktree(h.cloneA);
    expectQuiet(await everyCommand("older", linked));
    const { stateDir } = await locate(linked);
    // the index's own header is written by every command that measures something, so what it lists is compared
    const files = async () => Promise.all([...(await readdir(stateDir)).filter(name => name.startsWith("index-")).map(name => join(stateDir, name)), join(linked, INBOX)]
      .map(async path => { const { ino, mtimeNs } = await stat(path, { bigint: true }); return `${path} ${ino} ${mtimeNs}`; }));
    const before = await files();
    expect(before).toHaveLength(2);
    await mkdir(join(h.cloneA, ".arc/backlog"), { recursive: true });
    await writeFile(join(h.cloneA, FILE), DOCUMENT);
    expect(await arc("this", h.cloneA, "save", "--json")).toMatchObject({ exitCode: 0, stderr: "" });
    expect(await tip(h.cloneA)).not.toBe("");
    expect(await files()).toEqual(before);
    expectQuiet(await everyCommand("older", linked));
    expect(await files()).toEqual(before);
    expect(await text(linked)).toBeNull();
  });

  it.each(["with its file", "with its file left behind"])("takes a checkout back once its index is deleted %s, and this build then lays the document again", async state => {
    const { h } = await beside(), isLeft = state === "with its file left behind", held = await tip(h.cloneA);
    await rm(join((await locate(h.cloneA)).stateDir, "index"));
    if (!isLeft) await rm(join(h.cloneA, FILE));
    const [rebuilt, ...rest] = await everyCommand("older", h.cloneA), reported = isLeft ? expect.stringContaining(`${FILE}: withheld:`) : "";
    expect(rebuilt).toMatchObject({ exitCode: 0, stderr: expect.stringContaining("The projection index was rebuilt with none usable") });
    expect(rest.map(({ exitCode, stderr }) => ({ exitCode, stderr }))).toEqual(rest.map(() => ({ exitCode: 0, stderr: reported })));
    expect(await inboxOf(h.cloneA)).toContain("Concern");
    if (isLeft) {
      // this build cannot tell whose words those are either, and asks for the file to be deleted
      expect(await arc("this", h.cloneA, "status", "--json")).toMatchObject({ exitCode: 0, stderr: expect.stringContaining("then delete the withheld file") });
      await rm(join(h.cloneA, FILE));
    }
    expect(await arc("this", h.cloneA, "status", "--json")).toMatchObject({ exitCode: 0, stderr: "" });
    expect(await text(h.cloneA)).toContain(DOCUMENT);
    expect(await entry(h.cloneA)).toMatchObject({ kind: "record", pending: false, refused: null });
    expect(await tip(h.cloneA)).toBe(held);
  });

  it("reads why a concern left the inbox when it went into the order, which a removal says without naming the entry there", async () => {
    const { h } = await beside(), id = "12345678", { stdout } = await arc("this", h.cloneA, "inbox", "project", "--json");
    const [{ version = "" } = {}] = (JSON.parse(stdout) as { entries: { version: string }[] }).entries;
    const remove = (as: string, ...kept: readonly string[]) => arc("this", h.cloneA, "entry", "remove", id, "--from", "project", "--expected-version", version, "--as", as, "--reason", "The order has it", ...kept, "--json");
    const named = await remove("folded", "--kept", "direction:bbbbbbbb", "--kept-version", version);
    expect(named.exitCode).toBe(1);
    expect(JSON.parse(named.stdout)).toMatchObject({ entries: [{ id, outcome: "left" }] });
    expect(await inboxOf(h.cloneA)).toContain("Concern");
    expect(await remove("folded")).toMatchObject({ exitCode: 0 });
    const { exitCode, stdout: found } = await arc("older", h.cloneA, "entry", "removals", id);
    expect(exitCode).toBe(0);
    expect(found).toMatch(/^12345678 Concern\n {2}folded on [^\n]*, from project\n {2}Reason: The order has it$/mu);
  });
});
