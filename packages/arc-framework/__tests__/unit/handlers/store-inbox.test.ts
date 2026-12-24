/** Production adapters run the off-branch listing, mover, and queue services with explicit input sources. */
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { personal, setQueue } from "../../helpers/inbox-queue.js";
import { success, testProvenance } from "../../helpers/store/suite-tools.js";
import { handleInbox } from "../../../src/handlers/inbox.js";
import { handleRoute } from "../../../src/handlers/route.js";
import { handleErrandQueue, handleErrandQueueSet } from "../../../src/handlers/errand-queue.js";
import type { InboxHandlerPorts } from "../../../src/handlers/inbox-runtime.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { InboxResultSchema } from "../../../src/lib/inbox/types.js";
import { RouteResultSchema } from "../../../src/lib/inbox/route.js";
import { ErrandQueueResultSchema } from "../../../src/lib/inbox/queue.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../helpers/schema-assertion.js";
import { errandQueueStep, inboxListStep, inboxRemoveByIdStep, routeStep } from "../../../src/lib/store/pre-flip-steps.js";
import { handleStoreInboxRemove } from "../../../src/handlers/user-inbox-remove-store.js";

function sink() {
  let stdout = "", stderr = "", exit = -1;
  return { output: { stdout: (value: string) => { stdout += value; }, stderr: (value: string) => { stderr += value; }, exit: (code: number) => { exit = code; } }, value: () => ({ stdout, stderr, exit }) };
}

it.each([
  { name: "inbox", schema: InboxResultSchema, mode: "inbox", run: (ports: InboxHandlerPorts) => handleInbox("selected-work-item", { json: true }, undefined, ports) },
  { name: "inbox target", schema: InboxResultSchema, mode: "inbox", run: (ports: InboxHandlerPorts) => handleInbox("personal", { json: true, target: "example" }, undefined, ports) },
  { name: "route", schema: RouteResultSchema, mode: "route", run: (ports: InboxHandlerPorts) => handleRoute(undefined, { to: "personal", section: "Errand" }, undefined, ports) },
  { name: "queue listing", schema: ErrandQueueResultSchema, mode: "errand-queue", run: (ports: InboxHandlerPorts) => handleErrandQueue({ json: true }, undefined, ports) },
  { name: "queue file", schema: ErrandQueueResultSchema, mode: "errand-queue", run: (ports: InboxHandlerPorts) => handleErrandQueueSet("/absent/request.json", undefined, ports) },
  { name: "queue stdin", schema: ErrandQueueResultSchema, mode: "errand-queue", run: (ports: InboxHandlerPorts) => handleErrandQueueSet("-", undefined, ports) },
])("returns the published dormant $name result before acquiring request bytes", async ({ name, schema, mode, run }) => {
  const h = createInboxHarness(), out = sink();
  const store: Store = Object.create(h.context.store) as Store;
  Object.defineProperty(store, "capabilities", { value: { stateOffBranch: false } });
  const before = await h.context.store.version();
  const readFile = vi.fn(async () => { throw new Error("Dormant commands consume no file"); });
  const readStdin = vi.fn(async () => { throw new Error("Dormant commands consume no stdin"); });
  await run({ store, cwd: "/repo", output: out.output, readFile, readStdin });
  const result: unknown = JSON.parse(out.value().stdout);
  assertSchemaAccepts(schema, result);
  expect(result).toMatchObject({ schemaVersion: 1, mode, state: "refused", code: "unsupported" });
  const step = { inbox: inboxListStep("selected-work-item"), "inbox target": inboxListStep("personal", "example"), route: routeStep(),
    "queue listing": errandQueueStep("read") }[name] ?? errandQueueStep("set");
  expect(result).toMatchObject({ remedy: { text: step } });
  if (name === "inbox") expect(result).toMatchObject({ list: "selected-work-item" });
  expect(out.value().exit).toBe(1);
  expect(readFile).not.toHaveBeenCalled();
  expect(readStdin).not.toHaveBeenCalled();
  expect(await h.context.store.version()).toEqual(before);
});

it.each([
  { name: "inbox", mode: "inbox", state: "listed", run: (ports: InboxHandlerPorts) => handleInbox("personal", { json: true }, undefined, ports) },
  { name: "route", mode: "route", state: "routed", run: (ports: InboxHandlerPorts) => handleRoute(undefined, { to: "personal", section: "Errand" }, undefined, ports) },
  { name: "queue listing", mode: "errand-queue", state: "listed", run: (ports: InboxHandlerPorts) => handleErrandQueue({ json: true }, undefined, ports) },
  { name: "queue replacement", mode: "errand-queue", state: "set", run: (ports: InboxHandlerPorts) => handleErrandQueueSet("-", undefined,
    { ...ports, readStdin: async () => JSON.stringify({ schemaVersion: 1, members: [], expectedVersion: null }) }) },
])("preserves executable Store remedies in $name and continues after repair", async ({ mode, state, run }) => {
  const h = createInboxHarness(), out = sink(), read = h.context.store.read.bind(h.context.store);
  const remedy = { text: "Inspect and repair personal state, then retry.", argv: ["arc", "store", "fetch"] };
  const refusal = { code: "namespace-corrupt" as const, class: "terminal" as const, namespace: "personal", condition: "Personal state is unreadable.", remedy };
  const before = await h.context.store.version();
  let broken = true;
  const fault = vi.spyOn(h.context.store, "read").mockImplementation(input => broken
    ? Promise.resolve({ status: "refused", refusal }) : read(input));
  const ports: InboxHandlerPorts = { store: h.context.store, identity: "test-user", cwd: "/repo", now: h.context.now,
    output: out.output, readStdin: async () => "### **Captured**\n\nWork" };
  try {
    await run(ports);
    expect(JSON.parse(out.value().stdout)).toMatchObject({ mode, state: "refused", reason: refusal.condition, remedy });
    expect(out.value().exit).toBe(1);
    expect(await h.context.store.version()).toEqual(before);
    broken = false;
    const repaired = sink(); await run({ ...ports, output: repaired.output });
    expect(JSON.parse(repaired.value().stdout)).toMatchObject({ mode, state });
    expect(repaired.value().exit).toBe(0);
  } finally { fault.mockRestore(); }
});

it.each([
  { schema: InboxResultSchema, mode: "inbox", list: "personal" },
  { schema: RouteResultSchema, mode: "route" },
  { schema: ErrandQueueResultSchema, mode: "errand-queue" },
])("keeps $mode remedy objects strict while accepting text-only repairs", ({ schema, ...fields }) => {
  const value = { schemaVersion: 1, state: "refused", code: "unavailable", reason: "Unavailable", ...fields };
  assertSchemaAccepts(schema, { ...value, remedy: { text: "Repair and retry." } });
  for (const remedy of [{ text: "" }, { text: "Repair", argv: [] }, { text: "Repair", argv: [1] }, { text: "Repair", extra: true }]) {
    assertSchemaRefuses(schema, { ...value, remedy });
  }
});
describe("store entry command adapters", () => {
  it("inserts from explicit stdin, lists its ID/version, and sets/shows the qualified queue", async () => {
    const h = createInboxHarness(); const out = sink();
    // a set reads the checkout's marker, and a Git directory lets it find the checkout without starting Git
    const cwd = await mkdtemp(join(tmpdir(), "arc-queue-adapter-"));
    onTestFinished(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(join(cwd, ".git"));
    const ports: InboxHandlerPorts = { store: h.context.store, identity: "test-user", cwd, now: h.context.now, output: out.output, readStdin: async () => "### **Captured**\n\nWork" };
    await handleRoute(undefined, { to: "personal", section: "Errand" }, undefined, ports);
    expect(out.value().exit).toBe(0);
    const routed = JSON.parse(out.value().stdout) as { entryId: string };
    const listed = sink(); await handleInbox("personal", { json: true }, undefined, { ...ports, output: listed.output });
    const inbox = JSON.parse(listed.value().stdout) as { entries: { version: string }[] };
    expect(inbox).toMatchObject({ state: "listed", entries: [{ id: routed.entryId, version: expect.stringMatching(/^v1:/u) }] });
    const queue = sink(); await handleErrandQueueSet("-", undefined, { ...ports, output: queue.output, readStdin: async () => JSON.stringify({ schemaVersion: 1, members: [{ inbox: "personal", id: routed.entryId, expectedVersion: inbox.entries[0]?.version }], expectedVersion: null }) });
    expect(JSON.parse(queue.value().stdout)).toMatchObject({ state: "set", members: [{ id: routed.entryId }] });
    const show = sink(); await handleErrandQueue({ json: true }, undefined, { ...ports, output: show.output });
    expect(JSON.parse(show.value().stdout)).toMatchObject({ state: "listed", members: [{ id: routed.entryId, inbox: "personal" }] });
  });
});
it("shows a person each open conflict of the queue below its members, and in JSON", async () => {
  const h = createInboxHarness();
  await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two")].join("\n\n"));
  expect(await setQueue(h.context, personal("11111111", "22222222"))).toMatchObject({ state: "set" });
  const queue = success(await h.context.store.read({ reference: h.fixture.reference("personal/errand-queue") }));
  const rank = /_Rank:_ `([^`]+)`/u.exec(queue.content)?.[1] ?? "";
  for (const suffix of ["1", "2"]) success(await h.context.store.write({ action: "put", reference: queue.reference, expected: queue.version,
    content: queue.content.replace(`\`${rank}\``, `\`${rank}${suffix}\``), provenance: testProvenance }));
  const ports: InboxHandlerPorts = { store: h.context.store, identity: "test-user", cwd: "/repo", now: h.context.now };
  const json = sink(), text = sink();
  await handleErrandQueue({ json: true }, undefined, { ...ports, output: json.output });
  const listed = ErrandQueueResultSchema.parse(JSON.parse(json.value().stdout));
  if (listed.state !== "listed") throw new Error("Expected the queue to be listed");
  expect(listed.conflicts).toMatchObject([{ entry: "11111111", current: { rank: `${rank}1` }, incoming: { rank: `${rank}2` } }]);
  await handleErrandQueue({}, undefined, { ...ports, output: text.output });
  expect(text.value()).toEqual({ exit: 0, stderr: "", stdout: `personal:11111111 One\npersonal:22222222 Two\nConflict ${listed.conflicts[0]?.id ?? ""} is about 11111111. `
    + `The queue shows personal:11111111 One, rank ${rank}1. The other version is personal:11111111 One, rank ${rank}2.\n` });

  const conflicted = success(await h.context.store.read({ reference: queue.reference })), damaged = sink();
  success(await h.context.store.write({ action: "put", reference: queue.reference, expected: conflicted.version,
    content: conflicted.content.replace(`\`${rank}1\``, "`bad rank`"), provenance: testProvenance }));
  await handleErrandQueue({}, undefined, { ...ports, output: damaged.output });
  expect(damaged.value()).toMatchObject({ exit: 1, stdout: "", stderr: expect.stringMatching(new RegExp(`^Error \\[record-malformed\\]: .*\\nConflict ${listed.conflicts[0]?.id ?? "none"} is about 11111111\\.`, "u")) });
});
it("removes a listed entry by ID and exact version",async()=>{
 const h=createInboxHarness();await h.inbox("personal");const listed=sink();const ports:InboxHandlerPorts={store:h.context.store,identity:"test-user",cwd:"/repo",output:listed.output};
 await handleInbox("personal",{json:true},undefined,ports);const result=JSON.parse(listed.value().stdout) as {entries:{id:string;version:string}[]};const row=result.entries[0];if(!row)throw new Error("No row");
 const {handleUserInboxRemove}=await import("../../../src/handlers/user.js");const removed=sink();
 await handleUserInboxRemove({id:row.id,expectedVersion:row.version},undefined,{...ports,output:removed.output});
 expect(JSON.parse(removed.value().stdout)).toMatchObject({status:"ok",result:{disposition:"removed"}});
});

it("refuses ID removal before the flip, naming the title removal command", async () => {
  const out = sink(), store: Store = Object.create(createInboxHarness().context.store) as Store;
  Object.defineProperty(store, "capabilities", { value: { stateOffBranch: false } });
  expect(await handleStoreInboxRemove({ id: "12345678", expectedVersion: "v1:1234567890abcdef" }, undefined,
    { store, cwd: "/repo", output: out.output })).toBe(true);
  expect(out.value()).toMatchObject({ stderr: `ID removal requires stateOffBranch. ${inboxRemoveByIdStep()}\n`, exit: 1 });
});
