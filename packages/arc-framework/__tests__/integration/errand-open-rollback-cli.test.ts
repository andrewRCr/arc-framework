/** A real Git ref-lock fault proves failed-open capture return and retry through actual registrations. */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it, vi } from "vitest";
import { repairCliFixture, repairCli, cliRows } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { readWorktreeMarker, resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { entry } from "../helpers/inbox-harness.js";
import { listed, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { addBareRemote } from "../helpers/integration.js";
import { scanRegisteredWorktrees } from "../../src/lib/git/worktree-roster.js";
import { ErrandOperationResultSchema } from "../../src/lib/errand/operation-result.js";
import { readRoutingReceipts } from "../../src/lib/inbox/receipts.js";
import { timeLimit } from "../helpers/time-limit.js";
async function queueEntry(f: Awaited<ReturnType<typeof repairCliFixture>>) {
  const listed = await repairCli(f, ["errand", "queue", "--json"]);
  expect(listed).toMatchObject({ exitCode: 0, result: { state: "listed" } });
  const { version } = listed.result as { version: string | null };
  const original = await cliRows(f, "project");
  expect(await repairCli(f, ["errand", "queue", "set", "-"], { stdin: JSON.stringify({ schemaVersion: 1, members: [{ inbox: "project", id: "12345678", expectedVersion: original[0]?.version }], expectedVersion: version }) }))
    .toMatchObject({ exitCode: 0, result: { state: "set", members: [{ inbox: "project", id: "12345678" }] } });
  return original;
}

it("returns the capture and retires the failed claim after actual Git provisioning fails, then opens after ref-lock repair", async () => {
  const f = await repairCliFixture(), slug = "rollback-cli";
  const original = await queueEntry(f);
  const store = f.h.context.store, batch = store.batch.bind(store);
  const lockHolder = "Existing Git ref-lock holder\n";
  // The claim batch supplies the newly minted branch before Git tries to create it.
  const claim = vi.spyOn(store, "batch").mockImplementation(async request => {
    const result = await batch(request);
    if (result.status !== "ok") return result;
    const primary = request.writes.find(write => write.reference.kind === "work-item/record" && write.expected === null);
    const branch = primary?.action === "put" ? primary.links?.branches?.[0]?.ref : undefined;
    if (branch !== undefined) {
      const lock = join(f.cwd, ".git/refs/heads", `${branch}.lock`);
      await mkdir(dirname(lock), { recursive: true });
      await writeFile(lock, lockHolder, { flag: "wx" });
    }
    return result;
  });
  const failed = await repairCli(f, ["errand", "open", slug, "--from-inbox", "project:12345678", "--json"]);
  claim.mockRestore();
  expect(failed, JSON.stringify(failed)).toMatchObject({ exitCode: 1, result: { outcome: "error", entryRecovery: { entry: "project:12345678",
    disposition: "returned", leftQueue: true }, recommendedPromptText: expect.stringContaining("queue it again with arc errand queue set") } });
  expect(failed.stdout).toContain("Entry project:12345678 is back in its inbox. It left the queue.");
  expect(failed.stdout + failed.stderr).toContain("cannot lock ref");
  const rolledBack = success(await f.h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  const record = success(await f.h.context.store.read({ reference: rolledBack.reference }));
  expect(record).toMatchObject({ placement: { kind: "completed" } });
  expect(await cliRows(f, slug)).toEqual([]);
  const retiredDescription = success(await f.h.context.store.read({ reference: recordReferences["work-item/description"](record.reference.owner) }));
  const returned = await cliRows(f, "project");
  expect(returned).toHaveLength(1);
  expect(returned[0]).toMatchObject({ id: original[0]?.id, title: original[0]?.title, fields: { Created: "2026-01-01" } });
  // the return writes the capture's fields again, which sets them a blank line below the heading
  expect(returned[0]?.raw).toBe(original[0]?.raw.replace("### **Concern**\n", "### **Concern**\n\n"));
  expect(returned[0]?.survivor).toBeUndefined();
  expect((await repairCli(f, ["errand", "queue", "--json"])).result).toMatchObject({ state: "listed", members: [] });
  const receipts = await readRoutingReceipts(f.h.context);
  if (receipts.status !== "ok") throw new Error(receipts.refusal.condition);
  const owner = record.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the retired Errand owner's UID");
  const uid = owner.uid, failedRef = `refs/heads/chore/${slug}-${uid.slice(0, 8)}`;
  const lock = join(f.cwd, ".git", `${failedRef}.lock`);
  expect(failed.stdout + failed.stderr).toContain(failedRef);
  expect(failed.stdout + failed.stderr).toContain(`${slug}-${uid.slice(0, 8)}.lock`);
  expect(failed.stdout + failed.stderr).toContain("File exists");
  expect(await readFile(lock, "utf8")).toBe(lockHolder);
  expect(receipts.result).toHaveLength(2);
  expect(receipts.result).toEqual(expect.arrayContaining([
    expect.objectContaining({ entryId: "12345678", source: { list: "project", section: "Inbox" }, destination: { list: uid, section: "Description" } }),
    expect.objectContaining({ entryId: "12345678", source: { list: uid, section: "Description" }, destination: { list: "project", section: "Inbox" } }),
  ]));
  expect(await readWorktreeMarker(f.cwd)).toEqual({ kind: "absent" });
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe("main");
  expect((await f.exec("git", ["for-each-ref", "--format=%(refname)", failedRef])).stdout).toBe("");
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(f.head);
  await rm(lock);
  await queueEntry(f);
  const offer = await repairCli(f, ["errand", "next", "--json"]);
  const { nextOffer } = offer.result as { nextOffer: { key: string; version: string } };
  const retry = await repairCli(f, ["errand", "open", slug, "--from-inbox", nextOffer.key,
    "--expected-version", nextOffer.version, "--from-offer", "--json"]);
  expect(retry, JSON.stringify(retry)).toMatchObject({ result: { outcome: "applied" } });
  expect(await cliRows(f, "project")).toEqual([]);
  expect(await cliRows(f, slug)).toMatchObject([{ id: "12345678", title: original[0]?.title, fields: { Created: "2026-01-01" } }]);
  expect(success(await f.h.context.store.read({ reference: record.reference }))).toEqual(record);
  expect(success(await f.h.context.store.read({ reference: retiredDescription.reference }))).toEqual(retiredDescription);
  const active = success(await f.h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  expect(active.reference.owner).not.toEqual(record.reference.owner);
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { kind: "errand", slug } } });
  const activeOwner = active.reference.owner;
  if (activeOwner.type !== "work-item" || activeOwner.uid === undefined) throw new Error("Expected the active Errand owner's UID");
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(`chore/${slug}-${activeOwner.uid.slice(0, 8)}`);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout).toBe(f.head);
}, timeLimit("derived43790ms"));

it("keeps its claim when an edit brings the entry back, then opens by name after the checkout fault is fixed", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness(), slug = "survivor-retry";
  const before = await h.inbox("project", entry("12345678", "Original concern", "Original text"));
  const batch = h.context.store.batch.bind(h.context.store);
  let lock = "";
  const claim = vi.spyOn(h.context.store, "batch").mockImplementation(async request => {
    const result = await batch(request);
    const primary = request.writes.find(write => write.reference.kind === "work-item/record" && write.expected === null);
    const branch = primary?.action === "put" ? primary.links?.branches?.[0]?.ref : undefined;
    if (result.status === "ok" && branch !== undefined) {
      lock = join(f.cwd, ".git/refs/heads", `${branch}.lock`);
      await mkdir(dirname(lock), { recursive: true });
      await writeFile(lock, "Fixture lock\n");
      await saveLateEdit(h.other, before, text => text.replace("Original text", "Surviving edit"));
    }
    return result;
  });
  const failed = await repairCli(f, ["errand", "open", slug, "--from-inbox", "project:12345678"], { store: h.context.store });
  claim.mockRestore();
  const printed = failed.stdout + failed.stderr;
  expect(printed).toContain("cannot lock ref");
  expect(printed).toContain("Return entry Original concern (12345678) clashes with Original concern in project.");
  expect(printed).toContain("Errand survivor-retry keeps entry project:12345678.");
  expect(printed).not.toContain("abandon");
  const command = /`arc errand open ([^`]+)`/u.exec(printed)?.[1];
  expect(command).toBe(slug);
  expect((await listed(h.context, "project"))[0]?.raw).toContain("Surviving edit");
  expect((await listed(h.context, slug))[0]?.raw).toContain("Original text");
  const active = success(await h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  await rm(lock);
  const retry = await repairCli(f, ["errand", "open", command ?? "", "--json"], { store: h.context.store });
  expect(retry, JSON.stringify(retry)).toMatchObject({ exitCode: 0, result: { subject: { key: slug } } });
  expect(success(await h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }))).toEqual(active);
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { slug } } });
}, timeLimit("derived65685ms"));

it.each(["started", "resumed"] as const)("says why a %s Errand's checkout failed and why that could not be undone, then opens it once both are fixed", async start => {
  const f = await repairCliFixture(), slug = "undo-retry", { store } = f.h.context, batch = store.batch.bind(store);
  const key = "project:12345678";
  let lock = "";
  if (start === "started") await queueEntry(f);
  else {
    await addBareRemote(f.cwd);
    await f.exec("git", ["push", "-u", "origin", "main"]);
    expect(await repairCli(f, ["errand", "open", slug, "--from-inbox", key, "--json"])).toMatchObject({ exitCode: 0 });
    await f.exec("git", ["push", "-u", "origin", "HEAD"]);
    expect(await repairCli(f, ["errand", "leave", slug, "--state", "paused", "--json"])).toMatchObject({ exitCode: 0 });
  }
  const claim = vi.spyOn(store, "batch").mockImplementation(async request => {
    const result = await batch(request);
    const primary = request.writes.find(write => write.reference.kind === "work-item/record");
    const branch = primary?.action === "put" ? primary.links?.branches?.[0]?.ref : undefined;
    if (result.status !== "ok" || branch === undefined) return result;
    // a new branch fails on its own lock, and one that exists already on the checkout's
    lock = join(f.cwd, ".git", start === "started" ? `refs/heads/${branch}.lock` : "index.lock");
    await mkdir(dirname(lock), { recursive: true });
    await writeFile(lock, "Fixture lock\n");
    vi.spyOn(store, "pull").mockResolvedValue({ status: "ok", result: { states: [{ status: "move-incomplete",
      condition: "State was only partly pulled.", remedy: { text: "Repair the state remote." } }], pulls: [] } });
    return result;
  });
  const failed = await repairCli(f, ["errand", "open", slug, "--from-inbox", key]);
  claim.mockRestore();
  vi.spyOn(store, "pull").mockRestore();
  const reported = failed.stdout + failed.stderr;
  expect(failed.exitCode).toBe(1);
  expect(reported).toContain(start === "started" ? "cannot lock ref" : "index.lock");
  expect(reported).toContain("The start could not be undone. State was only partly pulled. Repair the state remote.");
  expect(reported).not.toContain("changed before rollback");
  if (start === "started") expect(reported).toContain(`Errand ${slug} keeps entry ${key}.`);
  expect(await cliRows(f, "project")).toEqual([]);
  expect(await cliRows(f, slug)).toMatchObject([{ id: "12345678" }]);
  await rm(lock);
  const command = start === "started" ? /`arc errand open ([^`]+)`/u.exec(reported)?.[1] : slug;
  expect(command).toBe(slug);
  const opened = await repairCli(f, ["errand", "open", command ?? "", "--json"]);
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { subject: { key: slug }, identity: { state: "open" } } });
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { slug } } });
}, timeLimit("derived65685ms"));

it("keeps the capture with a checkout left by failed setup and runs there after repair", async () => {
  const f = await repairCliFixture(), slug = "setup-retry";
  const repair = join(f.cwd, ".git", "setup-repaired");
  const script = join(f.cwd, "setup.cjs");
  const configPath = join(f.cwd, ".arc/system/arc-config.yml");
  const config = (await readFile(configPath, "utf8"))
    .replace(/^worktree\.location_template:.*$/mu, "worktree.location_template: .arc-checkouts/{name}")
    .replace(/^worktree\.post_create:.*$/mu, "worktree.post_create: node setup.cjs");
  await writeFile(configPath, config);
  await writeFile(script, `
const fs = require("node:fs");
if (!fs.existsSync(${JSON.stringify(repair)})) {
  fs.mkdirSync(".arc/user/test-user", { recursive: true });
  fs.writeFileSync(".arc/user/test-user/personal.md", "Saved during failed setup.\\n");
  process.exitCode = 1;
}
`);
  await f.exec("git", ["add", "."]);
  await f.exec("git", ["commit", "-m", "Configure a setup that leaves personal content"]);
  await writeFile(join(f.cwd, ".git/info/exclude"), ".arc-checkouts/\n", { flag: "a" });
  const failed = await repairCli(f, ["errand", "open", slug, "--from-inbox", "project:12345678", "--isolate", "--json"]);
  const result = ErrandOperationResultSchema.parse(failed.result);
  const roster = await scanRegisteredWorktrees(f.exec);
  const path = roster.ok ? roster.worktrees.find(row => !row.primary)?.path : undefined;
  if (path === undefined) throw new Error(`No retained checkout: ${failed.stdout}`);
  expect(result).toMatchObject({ outcome: "error", error: { message: expect.stringContaining(path) },
    entryRecovery: { disposition: "retained", errand: slug, entry: "project:12345678", residue: expect.stringContaining(path) } });
  expect(await cliRows(f, "project")).toEqual([]);
  expect(await cliRows(f, slug)).toMatchObject([{ id: "12345678" }]);
  expect(await readWorktreeMarker(path)).toMatchObject({ kind: "present", marker: { provisioning: "pending" } });
  expect(result.recommendedPromptText).toContain("Errand setup-retry keeps entry project:12345678.");
  const command = /`arc errand open ([^`]+)`/u.exec(result.recommendedPromptText)?.[1]?.split(" ");
  expect(command).toEqual([slug, "--isolate"]);
  const personal = join(path, ".arc/user/test-user/personal.md");
  await rename(personal, join(f.cwd, ".git", "recovered-personal.md"));
  await writeFile(repair, "Setup repaired.\n");
  const retried = await repairCli(f, ["errand", "open", ...command ?? [], "--json"]);
  expect(retried, retried.stdout + retried.stderr).toMatchObject({ exitCode: 0, result: { allocation: { checkoutPath: path } } });
  expect(await readWorktreeMarker(path)).toMatchObject({ kind: "present", marker: { provisioning: "ready" } });
}, timeLimit("derived65685ms"));

it("replans an unqueued capture's return after an unrelated inbox write, then reopens from the printed entry", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness(), slug = "return-retry";
  const inbox = await h.inbox("project", entry("12345678", "Original concern"));
  const race = raceWrites(h.context.store, { on: "every", rival: async attempt => {
    if (attempt === 2) await saveList(h.other, inbox.reference, text => `${text}\n${entry("fedcba98", "Other capture")}\n`);
  } });
  let lock = "";
  const store = new Proxy(race.store, { get(target, key) {
    if (key !== "batch") return Reflect.get(target, key, target) as unknown;
    const invoke: typeof target.batch = async request => {
      const result = await target.batch(request);
      const primary = request.writes.find(write => write.reference.kind === "work-item/record" && write.expected === null);
      const branch = primary?.action === "put" ? primary.links?.branches?.[0]?.ref : undefined;
      if (result.status === "ok" && branch !== undefined) {
        lock = join(f.cwd, ".git/refs/heads", `${branch}.lock`);
        await mkdir(dirname(lock), { recursive: true });
        await writeFile(lock, "Fixture lock\n");
      }
      return result;
    };
    return invoke;
  } });
  const failed = await repairCli(f, ["errand", "open", slug, "--from-inbox", "project:12345678", "--json"], { store });
  expect(race.writes.map(({ landed }) => landed)).toEqual([true, false, true]);
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect(race.writes[1]?.observed.map(({ kind }) => kind)).toEqual(expect.arrayContaining([
    "work-item/record", "work-item/description", "project-inbox/inbox",
  ]));
  expect(race.writes[2]?.reads).toEqual(expect.arrayContaining(["work-item/description", "project-inbox/inbox"]));
  const result = ErrandOperationResultSchema.parse(failed.result);
  expect(result).toMatchObject({ outcome: "error", entryRecovery: { disposition: "returned", entry: "project:12345678", leftQueue: false } });
  expect(result.recommendedPromptText).not.toContain("left the queue");
  expect((await listed(h.context, "project")).map(row => row.id).sort()).toEqual(["12345678", "fedcba98"]);
  const command = /`arc errand open ([^`]+)`/u.exec(result.recommendedPromptText)?.[1]?.split(" ");
  expect(command).toEqual([slug, "--from-inbox", "project:12345678"]);
  await rm(lock);
  const retry = await repairCli(f, ["errand", "open", ...command ?? [], "--json"], { store: h.context.store });
  expect(retry, JSON.stringify(retry)).toMatchObject({ exitCode: 0, result: { subject: { key: slug } } });
  expect((await listed(h.context, "project")).map(row => row.id)).toEqual(["fedcba98"]);
}, timeLimit("derived65685ms"));

it("keeps the entry in an Errand whose open is refused by a marker that appeared after the claim, then opens it again", async () => {
  const f = await repairCliFixture(), slug = "marker-retry", store = f.h.context.store, batch = store.batch.bind(store);
  const marker = resolveWorktreeMarkerPath(f.cwd);
  const claim = vi.spyOn(store, "batch").mockImplementation(async request => {
    const result = await batch(request);
    if (result.status === "ok" && request.writes.some(write => write.reference.kind === "work-item/record" && write.expected === null)) {
      await mkdir(dirname(marker), { recursive: true });
      await writeFile(marker, "not a marker\n");
    }
    return result;
  });
  const refused = await repairCli(f, ["errand", "open", slug, "--from-inbox", "project:12345678", "--json"]);
  claim.mockRestore();
  const result = ErrandOperationResultSchema.parse(refused.result);
  expect(result).toMatchObject({ outcome: "refused", entryRecovery: { disposition: "retained", errand: slug, entry: "project:12345678",
    residue: expect.stringContaining("malformed worktree marker") } });
  expect(await cliRows(f, "project")).toEqual([]);
  expect(await cliRows(f, slug)).toMatchObject([{ id: "12345678" }]);
  const command = /`arc errand open ([^`]+)`/u.exec(result.recommendedPromptText)?.[1];
  expect(command).toBe(slug);
  await rm(marker);
  const retried = await repairCli(f, ["errand", "open", command ?? "", "--json"]);
  expect(retried, JSON.stringify(retried)).toMatchObject({ exitCode: 0, result: { subject: { key: slug } } });
  expect(await cliRows(f, slug)).toMatchObject([{ id: "12345678" }]);
}, timeLimit("derived65685ms"));
