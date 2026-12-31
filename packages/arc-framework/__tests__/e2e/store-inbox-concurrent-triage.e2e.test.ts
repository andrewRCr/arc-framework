/** Concurrent triage, captures and isolated Errands through the built CLI. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, it } from "vitest";

import { ErrandOperationResultSchema } from "../../src/lib/errand/operation-result.js";
import { EntryEditResultSchema } from "../../src/lib/inbox/edit.js";
import { EntryRemovalsResultSchema } from "../../src/lib/inbox/past-removals.js";
import { ErrandQueueResultSchema } from "../../src/lib/inbox/queue.js";
import { EntryRemoveResultSchema } from "../../src/lib/inbox/remove.js";
import { RouteSetResultSchema } from "../../src/lib/inbox/route-request.js";
import { RouteResultSchema } from "../../src/lib/inbox/route.js";
import { InboxTriageResultSchema } from "../../src/lib/inbox/triage.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import type { EntryKind } from "../../src/lib/store/kinds/entry-configs.js";
import { splitEntryText } from "../../src/lib/store/kinds/entry-fields.js";
import { parseEntryList } from "../../src/lib/store/kinds/entry-list.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { parseInboxListing } from "../helpers/inbox-listing.js";
import {
  capture, errandRepository, personalInbox, primaryReference, projectInbox, resultJson, setProjectQueue,
} from "../helpers/store-errand-fixture.js";
import { personalRef, stateGit } from "../helpers/store-locus-inbox-fixture.js";
import { runArcNoTty, runArcWithStdin, type RunResult } from "./helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

// nine commands start at once, so each shares the machine with the others, which on Windows makes a command several times slower
const CALL_LIMIT_MS = process.platform === "win32" ? timeLimit("derived98527ms") : CALL_LIMIT;
const RUN_LIMIT_MS = process.platform === "win32" ? timeLimit("derived498789ms") : timeLimit("derived221684ms");
const crossed = "10000001", moved = "10000002", edited = "10000003", removed = ["10000004", "10000005"];
const shared = "20000001", solo = "20000002", first = "20000003", last = "20000004";
const removalReason = "Resolved in the fixture review";
const titles = new Map([[crossed, "Move and edit"], [moved, "Move alone"], [edited, "Edit alone"],
  ["10000004", "First resolved"], ["10000005", "Second resolved"], [shared, "Contested start"], [solo, "Independent start"],
  [first, "First queued keeper"], [last, "Last queued keeper"]]);
const newTitles = ["New observation", "New suggestion", "New question"];
const startRequests = [["contested-one", shared], ["contested-two", shared], ["independent", solo]] as const;

function body(title: string): string {
  return `Capture prose for ${title}.\n\nA second paragraph for ${title}.`;
}

function changedBody(title: string): string {
  return `${body(title)}\n\nThe triage decision for ${title}.`;
}

function listBytes(ids: ReadonlySet<string>, section: string): string {
  return `## ${section}\n\n${[...ids].map(id => {
    const title = titles.get(id);
    if (title === undefined) throw new Error(`No title for ${id}`);
    return capture(title, id).replace(`Capture prose for ${title}.`, body(title));
  }).join("\n")}`;
}

function entriesOf(content: string, kind: EntryKind) {
  const parsed = parseEntryList(content, kind);
  if (!parsed.success) throw new Error(parsed.error);
  return parsed.data.entries;
}

function cli(root: string, args: string[], stdin?: string): Promise<RunResult> {
  const argv = ["--no-input", ...args];
  const options = { timeout: CALL_LIMIT_MS, env: { FORCE_COLOR: undefined } };
  return stdin === undefined ? runArcNoTty(argv, root, options) : runArcWithStdin(argv, root, stdin, options);
}

async function listed(root: string, list: "personal" | "project") {
  const result = parseInboxListing(list, resultJson(await cli(root, ["inbox", list, "--json"])));
  if (result.state === "refused") throw new Error(result.reason);
  return result.entries;
}

async function queue(root: string) {
  const result = ErrandQueueResultSchema.parse(resultJson(await cli(root, ["errand", "queue", "--json"])));
  if (result.state !== "listed") throw new Error(`Cannot list queue: ${JSON.stringify(result)}`);
  return result;
}

type RequestEntry = { id: string; expectedVersion: string; from?: string; to?: string; in?: string; text?: string; as?: string; reason?: string };
type TriageRequest = { name: string; args: string[]; entries: RequestEntry[] };

function triageRequests(version: (id: string) => string): TriageRequest[] {
  return [
    { name: "move", args: ["route"], entries: [crossed, moved].map(id => ({ id, expectedVersion: version(id), from: "personal", to: "project" })) },
    { name: "edit", args: ["entry", "edit"], entries: [crossed, edited].map(id => ({
      id, expectedVersion: version(id), in: "personal", text: changedBody(titles.get(id) ?? id),
    })) },
    { name: "remove", args: ["entry", "remove"], entries: removed.map(id => ({
      id, expectedVersion: version(id), from: "personal", as: "done", reason: removalReason,
    })) },
  ];
}

async function prepareTriage(root: string, request: TriageRequest): Promise<string[]> {
  const file = join(root, ".git", `${request.name}.json`);
  await writeFile(file, JSON.stringify({ schemaVersion: 1, entries: request.entries }));
  return [...request.args, "--file", file, ...(request.name === "move" ? [] : ["--json"])];
}

async function runTriage(root: string, request: TriageRequest): Promise<RunResult> {
  return cli(root, await prepareTriage(root, request));
}

async function finishGroup<T>(runs: readonly Promise<T>[]): Promise<T[]> {
  const finished = await Promise.allSettled(runs);
  return finished.map(result => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
}

function readTriage(result: RunResult, name: string) {
  const printed = resultJson(result, result.exitCode);
  if (name !== "move") return (name === "edit" ? EntryEditResultSchema : EntryRemoveResultSchema).parse(printed);
  const settled = RouteSetResultSchema.safeParse(printed);
  if (settled.success) return settled.data;
  const refused = RouteResultSchema.parse(printed);
  if (refused.state !== "refused") throw new Error(`Unexpected move result: ${result.stdout}`);
  return refused;
}

function expectTriageExit(result: RunResult, expected: number): void {
  expect(result.exitCode, result.stdout + result.stderr).toBe(expected);
}

async function settleTriage(root: string, request: TriageRequest, initial: RunResult): Promise<string[]> {
  let result = readTriage(initial, request.name);
  const retries: string[] = [];
  if (result.state === "refused") {
    expectTriageExit(initial, 1);
    expect(result).toMatchObject({ code: "version-conflict", reason: expect.stringContaining("all 3 attempts"),
      remedy: { text: expect.stringContaining("Run the same request again") } });
    retries.push(`${request.name}: ${result.code}`);
    const repeated = await runTriage(root, request);
    result = readTriage(repeated, request.name);
    if (result.state === "refused") throw new Error(repeated.stdout + repeated.stderr);
    expectTriageExit(repeated, result.entries.some(row => row.outcome === "left") ? 1 : 0);
  } else {
    expectTriageExit(initial, result.entries.some(row => row.outcome === "left") ? 1 : 0);
  }

  expect(result.entries.map(row => row.id)).toEqual(request.entries.map(row => row.id));
  const left = result.entries.filter(row => row.outcome === "left");
  if (left.length === 0) return retries;
  const [refusal] = left;
  const [operand] = request.entries;
  expect(left.map(row => row.id)).toEqual([crossed]);
  if (refusal === undefined || operand === undefined) throw new Error("Missing refused entry");
  const list = request.name === "move" ? "personal" : "project";
  expect(refusal.reason).toContain(`personal:${crossed}`);
  expect(refusal.remedy.text).toContain(`arc inbox ${list}`);
  const current = (await listed(root, list)).find(row => row.id === crossed);
  if (current === undefined) throw new Error(`No ${crossed} in ${list}`);
  if (request.name === "move") expect(refusal).toMatchObject({ code: "changed-entry", foundVersion: current.version });
  else expect(refusal).toMatchObject({ code: "entry-gone", home: { list: "project" } });
  const retry = await runTriage(root, { ...request, entries: [{ ...operand, expectedVersion: current.version,
    ...(request.name === "edit" ? { in: "project" } : {}) }] });
  expectTriageExit(retry, 0);
  expect(readTriage(retry, request.name)).toMatchObject({ state: "settled", entries: [{
    id: crossed, outcome: request.name === "move" ? "routed" : "edited",
  }] });
  return [...retries, `${request.name}: ${refusal.code}`];
}

function startArgs([slug, id]: typeof startRequests[number]): string[] {
  return ["errand", "open", slug, "--from-inbox", `project:${id}`, "--isolate", "--json"];
}

async function retryContendedStarts(root: string, results: RunResult[], retries: string[]): Promise<RunResult[]> {
  const settled: RunResult[] = [];
  for (const [index, request] of startRequests.entries()) {
    const run = results[index];
    if (run === undefined) throw new Error(`Missing result for ${request[0]}`);
    const result = ErrandOperationResultSchema.parse(resultJson(run, run.exitCode));
    if (result.outcome === "refused" && result.reason === "version-conflict") {
      expectTriageExit(run, 1);
      expect(result).toMatchObject({ condition: expect.stringContaining("all 3 attempts"),
        remedy: { text: expect.stringContaining("Run the same request again") } });
      settled.push(await cli(root, startArgs(request)));
      retries.push(`${request[0]}: version-conflict`);
    } else {
      settled.push(run);
    }
  }
  return settled;
}

async function checkStarts(repo: Awaited<ReturnType<typeof errandRepository>>, results: RunResult[]) {
  const opened: { id: string; slug: string; title: string; raw: string }[] = [];
  const refused: { id: string; slug: string; holder: string }[] = [];
  for (const [index, [slug, id]] of startRequests.entries()) {
    const run = results[index];
    if (run === undefined) throw new Error(`Missing result for ${slug}`);
    const result = ErrandOperationResultSchema.parse(resultJson(run, run.exitCode));
    if (result.outcome === "refused") {
      expectTriageExit(run, 1);
      expect(result).toMatchObject({ reason: "entry-held", condition: expect.stringContaining(`project:${id}`),
        remedy: { text: expect.stringContaining("Continue it in") }, errand: expect.any(String) });
      if (!("errand" in result) || result.errand === undefined) throw new Error(run.stdout);
      refused.push({ id, slug, holder: result.errand });
      continue;
    }
    expectTriageExit(run, 0);
    expect(result).toMatchObject({ outcome: "applied", subject: { key: slug }, allocation: { kind: "spawned" },
      identity: { originEntry: `project:${id}` } });
    const primary = await repo.read(primaryReference(slug));
    expect(primary.placement).toEqual({ kind: "active" });
    expect(JSON.parse(primary.content)).toMatchObject({ state: "open", originEntry: `project:${id}` });
    const description = await repo.read(recordReferences["work-item/description"](primary.reference.owner));
    const entries = entriesOf(description.content, "work-item/description");
    expect(entries).toHaveLength(1);
    const [held] = entries;
    if (held === undefined) throw new Error(`No entry in ${slug}`);
    expect(held.id).toBe(id);
    opened.push({ id, slug, title: held.title, raw: held.bytes });
  }
  expect(opened.map(row => row.id).sort()).toEqual([shared, solo]);
  expect(refused).toEqual([{ id: shared, slug: expect.stringMatching(/^contested-/u), holder: opened.find(row => row.id === shared)?.slug }]);
  const [loser] = refused;
  if (loser === undefined) throw new Error("Missing refused start");
  await expect(repo.read(primaryReference(loser.slug))).rejects.toThrow(/not-found/u);
  return opened;
}

async function checkRemovalHistory(root: string) {
  const result = EntryRemovalsResultSchema.parse(resultJson(await cli(root, ["entry", "removals", ...removed, "--json"])));
  expect(result).toMatchObject({ state: "searched", notFound: [], unread: [] });
  if (result.state !== "searched") throw new Error(result.reason);
  expect(result.removals.map(({ id, title, from, kind, reason }) => ({ id, title, from: from.list, kind, reason })).sort((a, b) => a.id.localeCompare(b.id)))
    .toEqual(removed.map(id => ({ id, title: titles.get(id), from: "personal", kind: "done", reason: removalReason })));
  const removal = await stateGit(root, ["log", "-1", "--format=%H", "--grep=^Arc-Removals:", personalRef]);
  expect(removal).toMatch(/^[0-9a-f]{40,64}$/u);
  const path = "test-user/USER-INBOX.md.test-user";
  const archived = entriesOf(await stateGit(root, ["show", `${removal}^:${path}`]), "personal/inbox");
  expect(archived.filter(row => removed.includes(row.id ?? "")).map(row => [row.id, splitEntryText(row.bytes).text]))
    .toEqual(removed.map(id => [id, body(titles.get(id) ?? id)]));
}

it("keeps every entry whole while triage files, captures and full Errand starts contend in one clone", async () => {
  const repo = await errandRepository();
  const { root } = repo;
  expect(await readFile(join(root, ".arc", "system", "arc-config.yml"), "utf8")).toContain("branch.protection: full");
  const personalIds = new Set([crossed, moved, edited, ...removed]);
  const projectIds = new Set([shared, solo, first, last]);
  const personal = await repo.read(personalInbox);
  await repo.put(personalInbox, listBytes(personalIds, "Errand"), personal.version);
  await repo.put(projectInbox, listBytes(projectIds, "Inbox"));
  await setProjectQueue(repo, first, shared, last, solo);
  const before = await queue(root);
  const initial = InboxTriageResultSchema.parse(resultJson(await cli(root, ["inbox", "personal", "--triage", "--json"])));
  if (initial.state !== "read") throw new Error(initial.reason);
  // the move and edit for one entry start from the same listing so either can have to go again
  const requests = triageRequests(id => {
    const row = initial.undecided.find(candidate => candidate.id === id);
    if (row === undefined) throw new Error(`No listed basis for ${id}`);
    return row.version;
  });
  const triageCommands = await Promise.all(requests.map(request => prepareTriage(root, request)));

  const [triage, captures, starts] = await finishGroup([
    finishGroup(triageCommands.map(args => cli(root, args))),
    finishGroup(newTitles.map(title => cli(root, ["route", "--to", "project"], `### **${title}**\n\n${body(title)}\n`))),
    finishGroup(startRequests.map(request => cli(root, startArgs(request)))),
  ] as const);
  if (triage === undefined || captures === undefined || starts === undefined) throw new Error("Missing concurrent command results");

  const retries: string[] = [];
  for (const [index, request] of requests.entries()) {
    const result = triage[index];
    if (result === undefined) throw new Error(`Missing result for ${request.name}`);
    retries.push(...await settleTriage(root, request, result));
  }
  expect(retries.length).toBeGreaterThan(0);
  const opened = await checkStarts(repo, await retryContendedStarts(root, starts, retries));
  const newIds = captures.map(run => {
    const result = RouteResultSchema.parse(resultJson(run));
    if (result.state !== "routed") throw new Error(run.stdout);
    return result.entryId;
  });

  const [finalPersonal, finalProject, after] = await Promise.all([listed(root, "personal"), listed(root, "project"), queue(root)]);
  expect(after.members).toEqual(before.members.filter(row => !opened.some(entry => entry.id === row.id)));
  expect(after.conflicts).toEqual(before.conflicts);
  expect(finalPersonal.map(row => row.id)).toEqual([edited]);
  expect(finalProject.map(row => row.id).sort()).toEqual([crossed, moved, first, last, ...newIds].sort());
  const expectedTitles = new Map([...titles, ...newIds.map((id, index) => [id, newTitles[index] ?? ""] as const)]);
  const live = [...finalPersonal, ...finalProject, ...opened];
  expect(new Set(live.map(row => row.id)).size).toBe(titles.size + newTitles.length - removed.length);
  for (const row of live) {
    expect(row.title).toBe(expectedTitles.get(row.id));
    expect(splitEntryText(row.raw).text).toBe(row.id === crossed || row.id === edited ? changedBody(row.title) : body(row.title));
  }
  const worktrees = await repo.git(["worktree", "list", "--porcelain"]);
  expect(worktrees.match(/^worktree /gmu)).toHaveLength(opened.length + 1);
  expect(await repo.git(["branch", "--show-current"])).toBe("main");
  await checkRemovalHistory(root);
  console.info(`Reissued: ${retries.join(", ")}. Open Errands: ${opened.map(row => row.slug).join(", ")}.`);
}, RUN_LIMIT_MS);
