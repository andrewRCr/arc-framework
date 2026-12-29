/** The capture gates' inbox reads answer through the registered command over real refs. */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { ProjectInboxResultSchema } from "../../src/lib/inbox/project-inbox.js";
import { ProjectReviewResultSchema } from "../../src/lib/inbox/project-review.js";
import { InboxTriageResultSchema } from "../../src/lib/inbox/triage.js";
import { localCalendarDate } from "../../src/lib/local-calendar-date.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { createKindRegistry } from "../../src/lib/store/registry.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { entryVersion } from "../../src/lib/store/kinds/entry-fields.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";
import { removalRecord, removeEntries, seedList } from "../helpers/store/removal-writes.js";
import { seed, success } from "../helpers/store/suite-tools.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { makeGitExec } from "../helpers/integration.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
const binding = vi.hoisted(() => ({ store: null as Store | null, wrap: undefined as ((handle: StoreHandle) => StoreHandle) | undefined,
  wrapStore: undefined as ((store: Store) => Store) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return {
    ...original,
    createStore: (...args: Parameters<typeof original.createStore>) => {
      if (binding.store !== null) return binding.store;
      const store = original.createStore(...args);
      return binding.wrapStore?.(store) ?? store;
    },
    createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
      if (binding.store !== null) return { store: binding.store, close: async () => undefined };
      const handle = original.createStoreHandle(...args);
      return binding.wrap?.(handle) ?? handle;
    },
  };
});

const capture = "### **Concern**\n- _Created:_ `2026-01-01`\n- WU_Target: example\n- _Id:_ `12345678`\n\nProse";

async function fixture(layout: "default" | "separate" = "default") {
  const f = await createRefFixture(createKindRegistry(PRODUCTION_REGISTRATIONS), layout), exec = makeGitExec(f.root);
  await exec("git", ["config", "arc.identity", "test-user"]);
  await mkdir(join(f.root, ".arc/system"), { recursive: true });
  await writeFile(join(f.root, ".arc/system/arc-config.yml"), "branch.base: main\nsession.remote_sync: disabled\n");
  await writeFile(join(f.root, ".gitignore"), ".arc-checkouts/\n.arc/system/.internal/\n.arc/user/\n");
  await exec("git", ["add", "."]); await exec("git", ["commit", "-m", "Configure inbox fixture"]);
  const ref = f.reference("project-registry/identity");
  success(await f.store.write({ action: "put", reference: ref, expected: null, content: f.content(ref),
    provenance: { verb: "seed", lifecycleAction: "create" } }));
  return f;
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

async function invoke(f: Fixture, args: readonly string[],
  options: { live?: boolean; traceFile?: string; wrap?: typeof binding.wrap; wrapStore?: typeof binding.wrapStore } = {}) {
  const previous = process.cwd(), exit = process.exitCode;
  const previousTrace = process.env.GIT_TRACE2_EVENT;
  const { traceFile } = options;
  const restoreTrace = () => {
    if (previousTrace === undefined) delete process.env.GIT_TRACE2_EVENT;
    else process.env.GIT_TRACE2_EVENT = previousTrace;
  };
  let stdout = "", stderr = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout += String(chunk); return true; });
  const err = vi.spyOn(process.stderr, "write").mockImplementation(chunk => { stderr += String(chunk); return true; });
  try {
    binding.store = options.live ? f.store : null; binding.wrap = options.wrap; binding.wrapStore = options.wrapStore;
    process.chdir(f.root); process.exitCode = undefined;
    await dispatchRegisteredCli(["--no-input", ...args], program => {
      if (traceFile === undefined) return;
      program.hook("preAction", () => { process.env.GIT_TRACE2_EVENT = traceFile; });
      program.hook("postAction", restoreTrace);
    });
    return { exitCode: process.exitCode ?? 0, stdout, stderr };
  } finally {
    restoreTrace(); binding.store = null; binding.wrap = undefined; binding.wrapStore = undefined; out.mockRestore(); err.mockRestore(); process.chdir(previous); process.exitCode = exit;
  }
}

async function inbox(f: Fixture, args: readonly string[]) {
  const { exitCode, stdout } = await invoke(f, ["inbox", ...args, "--json"], { live: true });
  return { exitCode, result: JSON.parse(stdout) as Record<string, unknown> };
}

interface TraceEvent { event: string; sid: string; argv?: string[] }

async function trace(path: string): Promise<TraceEvent[]> {
  return (await readFile(path, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as TraceEvent);
}

function ageDays(created: string): number {
  return Math.floor((Date.parse(localCalendarDate(new Date())) - Date.parse(created)) / 86_400_000);
}

it("answers a personal target clear, named with each capture's ID and version, or refused for a malformed target", async () => {
  const f = await fixture();
  await seed(f, f.reference("personal/inbox"), `## Work Unit\n${capture}\n`);
  expect(await inbox(f, ["personal", "--target", "elsewhere"])).toMatchObject({ exitCode: 0,
    result: { mode: "inbox", state: "clear", list: "personal", target: "elsewhere", entries: [] } });
  expect(await inbox(f, ["personal", "--target", "example"])).toMatchObject({ exitCode: 0,
    result: { state: "named", target: "example",
      entries: [{ id: "12345678", version: entryVersion({ section: "Work Unit", bytes: capture }), raw: capture }] } });
  expect(await inbox(f, ["personal", "--target", "Not A Slug"])).toMatchObject({ exitCode: 1,
    result: { state: "refused", code: "invalid-input", list: "personal" } });
});

it.each(["project", "work-item-one"])("refuses a target filter on the %s list", async list => {
  const f = await fixture();
  if (list !== "project") await seed(f, f.reference("work-item/meta"), makeMetaFixture(list, { owner: "test-user", state: "Active" }));
  expect(await inbox(f, [list, "--target", "example"])).toMatchObject({ exitCode: 1,
    result: { state: "refused", code: "invalid-input", list, remedy: { text: expect.stringContaining("arc inbox personal --target") } } });
});

it("accepts every selector the quick reference shows with --target", async () => {
  const reference = await readFile(new URL("../../arc/reference/QUICK-REFERENCE.template.md", import.meta.url), "utf8");
  const selectors = [...reference.matchAll(/^arc inbox (\S+) .*--target\b/gmu)]
    .flatMap(match => match[1]!.replace(/[<>]/gu, "").split("|"));
  expect(selectors).toContain("personal");
  const f = await fixture();
  await seed(f, f.reference("work-item/meta"), makeMetaFixture("work-item-one", { owner: "test-user", state: "Active" }));

  const refusals: string[] = [];
  for (const selector of selectors) {
    const list = selector === "slug" ? "work-item-one" : selector;
    const { exitCode, result } = await inbox(f, [list, "--target", "work-item-one"]);
    if (exitCode !== 0) refusals.push(`arc inbox ${list} --target work-item-one: ${result.code}`);
  }
  expect(refusals).toEqual([]);
});

it("lists a work unit's inbound entries with their pending count and oldest age", async () => {
  const f = await fixture();
  const primary = await seed(f, f.reference("work-item/meta"), makeMetaFixture("work-item-one", { owner: "test-user", state: "Active" }));
  const later = "### **Later concern**\n- _Created:_ `2026-01-05`\n- _Id:_ `87654321`\n\nProse";
  await seed(f, recordReferences["work-item/inbound"](primary.reference.owner), `## Inbound\n${capture}\n\n${later}\n`);
  const before = ageDays("2026-01-01");
  const listed = await inbox(f, ["work-item-one"]);
  expect(listed, JSON.stringify(listed.result)).toMatchObject({ exitCode: 0, result: { state: "listed", list: "work-item-one",
    entries: [{ id: "12345678" }, { id: "87654321" }], pending: { count: 2, oldestDate: "2026-01-01" } } });
  expect([before, ageDays("2026-01-01")]).toContain((listed.result.pending as { oldestAgeDays: number }).oldestAgeDays);
});

it("prints all three selectors like the live store while each uses one capture and reader", async () => {
  const f = await fixture();
  await seed(f, f.reference("personal/inbox"), `## Work Unit\n${capture}\n`);
  await seed(f, f.reference("project-inbox/inbox"), `## Inbox\n${capture}\n`);
  const primary = await seed(f, f.reference("work-item/meta"), makeMetaFixture("work-item-one", { owner: "test-user", state: "Active" }));
  await seed(f, recordReferences["work-item/inbound"](primary.reference.owner), `## Inbound\n${capture}\n`);

  for (const list of ["personal", "project", "work-item-one"]) {
    for (const format of ["json", "text"]) {
      const args = ["inbox", list, ...(format === "json" ? ["--json"] : [])];
      const expected = await invoke(f, args, { live: true });
      expect(expected.exitCode, list).toBe(0);
      expect(expected.stdout, list).toContain("Concern");
      const traceFile = join(f.root, `inbox-${list}-${format}.json`);
      expect.soft(await invoke(f, args, { traceFile }), list).toEqual(expected);
      const events = await trace(traceFile), starts = events.filter(({ event }) => event === "start");
      const readers = starts.filter(({ argv }) => argv?.includes("cat-file") && argv.includes("--batch"));
      expect.soft(starts.filter(({ argv }) => argv?.includes("for-each-ref")), list).toHaveLength(1);
      expect.soft(readers, list).toHaveLength(1);
      expect.soft(events.some(({ event, sid }) => event === "exit" && sid === readers[0]?.sid), list).toBe(true);
    }
  }
});

it("resolves the person's identity once for the entire inbox listing", async () => {
  const f = await fixture();
  await seed(f, f.reference("personal/inbox"), `## Work Unit\n${capture}\n`);
  const traceFile = join(f.root, "inbox-identity.json");
  const output = await invoke(f, ["inbox", "personal", "--json"], { traceFile });
  expect(output.exitCode).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ state: "listed", entries: [{ id: "12345678" }] });
  const events = await trace(traceFile);
  expect(events.filter(({ event, argv }) => event === "start" && argv?.includes("config")
    && (argv.includes("arc.identity") || argv.includes("user.name")))).toHaveLength(1);
});

it("records a route's actor from the identity configured when it writes, not when it opened", async () => {
  const f = await fixture(), exec = makeGitExec(f.root);
  await seed(f, f.reference("project-inbox/inbox"), `## Inbox\n${capture}\n`);
  const reconfigure = async () => { await exec("git", ["config", "arc.identity", "other-user"]); };
  const wrapStore = (store: Store): Store => ({ ...store,
    write: async input => { await reconfigure(); return store.write(input); },
    batch: async input => { await reconfigure(); return store.batch(input); } });
  const output = await invoke(f, ["route", "12345678", "--from", "project", "--expected-version",
    entryVersion({ section: "Inbox", bytes: capture }), "--to", "project"], { wrapStore });
  expect(JSON.parse(output.stdout)).toMatchObject({ state: "routed", destination: { list: "project" } });
  expect((await exec("git", ["log", "-1", "--format=%(trailers:key=Arc-Actor,valueonly)", "refs/arc/project/inbox"])).stdout).toMatch(/^other-user@/u);
});

it("reads the destination from the live store when printing a route template", async () => {
  const f = await fixture();
  await seed(f, f.reference("personal/inbox"), `## Work Unit\n${capture}\n`);
  const sessions: DecodeEvent["session"][] = [];
  const observe = (event: unknown) => { sessions.push((event as DecodeEvent).session); };
  decodeChannel.subscribe(observe);
  try {
    const output = await invoke(f, ["route", "--to", "personal", "--section", "Errand", "--template"]);
    expect(output.exitCode).toBe(0);
    expect(JSON.parse(output.stdout)).toMatchObject({ mode: "route", state: "template" });
    expect(new Set(sessions)).toEqual(new Set([null]));
  } finally {
    decodeChannel.unsubscribe(observe);
  }
});

it.each(["default", "separate"] as const)("stops an inbox listing across a move from %s and lists the new inbox on a rerun", async layout => {
  const f = await fixture(layout), args = ["inbox", "personal", "--json"];
  const first = await invoke(f, args, {
    wrap: handle => ({ ...handle, store: { ...handle.store, read: async (input) => {
      const result = await handle.store.read(input);
      success(await handle.store.version());
      await moveReadStore(f.root, makeGitExec(f.root), layout);
      await seed(f, f.reference("personal/inbox"), `## Work Unit\n${capture}\n`);
      return result;
    } } }),
  });
  expect.soft(first.exitCode).toBe(1);
  expect.soft(JSON.parse(first.stdout)).toMatchObject({ state: "refused", code: "store-moved", list: "personal",
    reason: expect.stringMatching(/location moved/iu), remedy: { text: expect.stringMatching(/run the command again/iu) } });
  const rerun = await invoke(f, args);
  expect(rerun.exitCode).toBe(0);
  expect(JSON.parse(rerun.stdout)).toMatchObject({ state: "listed", entries: [{ id: "12345678" }] });
});

it.each(["default", "separate"] as const)("stops inbox when a reader discards a move from %s and the location returns", async layout => {
  const f = await fixture(layout);
  const first = await invoke(f, ["inbox", "personal", "--json"], {
    wrap: handle => ({ ...handle, store: { ...handle.store, read: async input => {
      const original = await handle.store.read(input);
      expect(original).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
      const moved = await moveReadStore(f.root, makeGitExec(f.root), layout);
      try {
        expect(await handle.store.version()).toMatchObject({ status: "refused", refusal: { code: "store-moved" } });
      } finally {
        await rename(moved, layout === "default" ? `${moved}-returned` : join(f.root, ".git", "arc", "store"));
      }
      expect.soft(await handle.store.read(input)).toMatchObject({ status: "refused", refusal: { code: "store-moved" } });
      return original;
    } } }),
  });
  expect.soft(first.exitCode).toBe(1);
  expect(JSON.parse(first.stdout)).toMatchObject({ state: "refused", code: "store-moved",
    provenance: { class: "recoverable", store: expect.any(String) } });
});

it("reads all that a triage plans from through the registered command", async () => {
  const f = await fixture(), unit = f.reference("work-item/meta"), { name } = unit.owner;
  await seed(f, unit, makeMetaFixture(name, { owner: "alice", state: "Active" }));
  const list = await seedList(f, "project-inbox/inbox", ["12345678"]);
  await removeEntries(f, list, [removalRecord(list.reference, "12345678", { reason: "Too small" })]);
  await seed(f, f.reference("personal/inbox"), `## Work Unit\n${capture.replace("WU_Target: example", `_WU_Target:_ \`${name}\``)}\n`);
  const { exitCode, stdout } = await invoke(f, ["inbox", "personal", "--triage", "--json"]);
  expect(exitCode).toBe(0);
  expect(assertSchemaAccepts(InboxTriageResultSchema, JSON.parse(stdout))).toMatchObject({ state: "read", undecided: [{ id: "12345678", pastRemovals: [{ from: { list: "project" }, reason: "Too small" }] }],
    setApart: [], queue: { state: "listed", version: null, members: [] }, units: [{ name, entries: ["12345678"], state: "open", items: [{ type: "work-unit", owner: "alice", ask: `arc status ${name} --json` }] }] });
  const text = await invoke(f, ["inbox", "personal", "--triage"]);
  expect(text).toMatchObject({ exitCode: 0, stdout: expect.stringMatching(/^Undecided: 1\n {2}12345678 v1:[0-9a-f]{16} Concern\n {4}Removed before: declined on /u) });
});

it("refuses a triage in its own shape when the store moved while it was read", async () => {
  const f = await fixture();
  const { exitCode, stdout } = await invoke(f, ["inbox", "personal", "--triage", "--json"], { wrap: handle => ({ ...handle, close: async () => {
    await handle.close();
    return { code: "store-moved", class: "recoverable", condition: "The store's location moved.", remedy: { text: "Run the command again." }, store: "elsewhere" };
  } }) });
  expect(exitCode).toBe(1);
  expect(assertSchemaAccepts(InboxTriageResultSchema, JSON.parse(stdout))).toMatchObject({ mode: "inbox-triage", state: "refused",
    code: "store-moved", remedy: { text: "Run the command again." } });
  const retried = await invoke(f, ["inbox", "personal", "--triage", "--json"]);
  expect(retried.exitCode).toBe(0);
  expect(assertSchemaAccepts(InboxTriageResultSchema, JSON.parse(retried.stdout))).toMatchObject({ state: "read" });
});

it("shows the project inbox with each wait looked up, narrowed by the labels given, through the registered command", async () => {
  const f = await fixture(), unit = f.reference("work-item/meta"), { name } = unit.owner;
  await seed(f, unit, makeMetaFixture(name, { owner: "alice", state: "Active" }));
  const labelled = (id: string, kind: string, wait: string): string => capture.replace("- WU_Target: example\n", `- _Kind:_ \`${kind}\`\n- _Area:_ \`Storage\`\n- _Waits on:_ \`${wait}\`\n`).replace("12345678", id);
  await seed(f, f.reference("project-inbox/inbox"), `## Inbox\n${labelled("12345678", "Fix", name)}\n\n${labelled("87654321", "Improve", "never-was")}\n`);
  const { exitCode, stdout } = await invoke(f, ["inbox", "project", "--json"]);
  expect(exitCode).toBe(0);
  expect(assertSchemaAccepts(ProjectInboxResultSchema, JSON.parse(stdout))).toMatchObject({ mode: "inbox", state: "listed", list: "project", entries: [
    { id: "12345678", status: "waiting", wait: { values: [{ value: name, state: "open", found: [{ type: "work-unit", name }] }] } },
    { id: "87654321", status: "ready", wait: { values: [{ value: "never-was", state: "over" }] } }] });
  const text = await invoke(f, ["inbox", "project", "--area", "Storage", "--kind", "Improve"]);
  expect(text).toMatchObject({ exitCode: 0, stdout: expect.stringMatching(/^Project inbox, kind Improve, area Storage: 1 entry\. 1 ready\./u) });
  expect(text.stdout).not.toContain("12345678");
  expect(await invoke(f, ["inbox", "personal", "--triage", "--kind", "Fix", "--json"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Only the whole personal inbox is triaged.") });
});

it("reads what a review asks about, in one session of the store, through the registered command", async () => {
  const f = await fixture(), list = await seedList(f, "project-inbox/inbox", ["12345678", "87654321"]), today = localCalendarDate(new Date());
  await removeEntries(f, list, [removalRecord(list.reference, "12345678", { reason: "Too small" })]);
  const others = success(await f.store.read({ reference: list.reference }));
  success(await f.store.write({ action: "put", reference: list.reference, expected: others.version, provenance: { verb: "edit", lifecycleAction: "edit" },
    content: `${others.content.replace("- _Id:_", `- _Reviewed:_ \`${today}\`\n- _Id:_`)}\n${capture.replace("- WU_Target: example", "- _Captured by:_ `test-user`")}\n` }));
  const traceFile = join(f.root, "review.json"), { exitCode, stdout } = await invoke(f, ["inbox", "project", "--review", "--json"], { traceFile });
  expect(exitCode).toBe(0);
  expect(assertSchemaAccepts(ProjectReviewResultSchema, JSON.parse(stdout))).toMatchObject({ mode: "inbox-review", state: "read", list: "project",
    entries: [{ id: "12345678", status: "ready", due: true, group: "long-overdue", pastRemovals: [{ from: { list: "project" }, reason: "Too small" }] }],
    setApart: [], reports: { movement: { comparedWith: { version: "first" } }, declinedByOthers: [], waitingOnUnstarted: { count: 0 } } });
  const starts = (await trace(traceFile)).filter(({ event }) => event === "start"), count = (...words: string[]): number => starts.filter(({ argv }) => words.every(word => argv?.includes(word))).length;
  expect([count("for-each-ref"), count("cat-file", "--batch"), count("rev-list")]).toEqual([1, 1, 4]);
  expect(await invoke(f, ["inbox", "project", "--review"])).toMatchObject({ exitCode: 0, stdout: expect.stringMatching(/^Project inbox review: 1 due\.\n\nMore than 30 days overdue, .+\n {2}\[ \] 12345678 [^]+Removed before: declined on /u) });
  expect(await invoke(f, ["inbox", "project", "--review", "--triage"])).toMatchObject({ exitCode: 1, stderr: expect.stringContaining("Use arc inbox project --review by itself, and arc inbox personal --triage for the triage.") });
});

it("refuses a review in its own shape when the store moved while it was read", async () => {
  const f = await fixture();
  const { exitCode, stdout } = await invoke(f, ["inbox", "project", "--review", "--json"], { wrap: handle => ({ ...handle, close: async () => {
    await handle.close();
    return { code: "store-moved", class: "recoverable", condition: "The store's location moved.", remedy: { text: "Run the command again." }, store: "elsewhere" };
  } }) });
  expect(exitCode).toBe(1);
  expect(assertSchemaAccepts(ProjectReviewResultSchema, JSON.parse(stdout))).toMatchObject({ mode: "inbox-review", state: "refused", code: "store-moved" });
});
