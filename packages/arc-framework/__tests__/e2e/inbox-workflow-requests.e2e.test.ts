import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, it } from "vitest";

import { EntryEditResultSchema } from "../../src/lib/inbox/edit.js";
import { ProjectInboxResultSchema } from "../../src/lib/inbox/project-inbox.js";
import { ProjectReviewResultSchema } from "../../src/lib/inbox/project-review.js";
import { ErrandQueueResultSchema } from "../../src/lib/inbox/queue.js";
import { RouteSetResultSchema } from "../../src/lib/inbox/route-request.js";
import { EntrySplitResultSchema } from "../../src/lib/inbox/split.js";
import { InboxTriageResultSchema } from "../../src/lib/inbox/triage.js";
import {
  capture, ERRAND_TIMEOUT_MS, errandQueue, errandRepository, listCapture, personalInbox, projectInbox, resultJson,
  type ErrandRepository,
} from "../helpers/store-errand-fixture.js";
import { runArcNoTty, runArcWithStdin } from "./helpers.js";

const drain = "drain-inbox";
const choose = "choose-errands";
const first = "11111111", second = "22222222", third = "33333333", fourth = "44444444";
const cliOptions = { env: { FORCE_COLOR: undefined } };

async function workflow(repo: ErrandRepository, name: string): Promise<string> {
  return readFile(join(repo.root, ".arc/system/workflows/arc/supplemental", `${name}.md`), "utf8");
}

function command(text: string, pattern: RegExp, values: Record<string, string> = {}): string[] {
  const example = text.match(pattern)?.[1];
  if (example === undefined) throw new Error(`Workflow command missing: ${pattern}`);
  return (example.match(/(?:<[^>]+>|[^\s<])+/gu) ?? []).map(token => values[token] ?? token);
}

function request(text: string, key: string, values: Record<string, string | null>): string {
  const example = [...text.matchAll(/```json\n([^]*?)\n```/gu)].find(([, body]) => body?.includes(`"${key}"`))?.[1];
  if (example === undefined) throw new Error(`Workflow JSON request missing: ${key}`);
  return example.replace(/"<[^>]+>"/gu, token => {
    const key = JSON.parse(token) as string;
    if (!(key in values)) throw new Error(`Unbound placeholder: ${key}`);
    return JSON.stringify(values[key]);
  });
}

function batch(entries: readonly unknown[]): string {
  return JSON.stringify({ schemaVersion: 1, entries });
}

function run(repo: ErrandRepository, args: string[], stdin?: string) {
  const argv = ["--no-input", ...args];
  return stdin === undefined ? runArcNoTty(argv, repo.root, cliOptions) : runArcWithStdin(argv, repo.root, stdin, cliOptions);
}

async function readQueue(repo: ErrandRepository, text: string) {
  const read = command(text, /`arc (errand queue --json)`/u);
  const result = ErrandQueueResultSchema.parse(resultJson(await run(repo, read)));
  if (result.state !== "listed") throw new Error(JSON.stringify(result));
  return result;
}

async function setQueue(repo: ErrandRepository, text: string, input: string, exit = 0) {
  const set = command(text, /`arc (errand queue set <file \| ->)`/u, { "<file | ->": "-" });
  return ErrandQueueResultSchema.parse(resultJson(await run(repo, set, input), exit));
}

async function route(repo: ErrandRepository, text: string, input: string, exit = 0) {
  return RouteSetResultSchema.parse(resultJson(await run(repo,
    command(text, /`arc (route --file <file \| ->)`/u, { "<file | ->": "-" }), input), exit));
}

function entryWrite(text: string, verb: "edit" | "remove"): string[] {
  const pattern = verb === "edit" ? /`arc (entry edit --file <file \| -> --json)`/u : /`arc (entry remove --file <file \| -> --json)`/u;
  return command(text, pattern, { "<file | ->": "-" });
}

async function stub(repo: ErrandRepository, text: string, slug: string): Promise<void> {
  const result = await run(repo, [
    ...command(text, /`arc (stub)`/u), slug, "--commitment", "planned", "--priority", "P2", "--class", "Light",
  ]);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
}

it("moves entries with the drain's request and folds a stored draft before removing its source", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, drain);
  const name = "fold-home";
  const triage = command(text, /`arc (inbox personal --triage --json)`/u);
  const personal = await repo.read(personalInbox);
  await repo.put(personalInbox, `## Errand\n\n${capture("Project move", first)}\n${capture("Fold material", second)}`, personal.version);
  const draft = InboxTriageResultSchema.parse(resultJson(await run(repo, triage)));
  if (draft.state !== "read") throw new Error(draft.reason);
  const projectMove = draft.undecided.find(row => row.id === first);
  const fold = draft.undecided.find(row => row.id === second);
  if (!projectMove || !fold) throw new Error("Expected both moves in the triage");
  await stub(repo, text, name);
  const status = command(text, /`arc (status <slug> --json)`/u, { "<slug>": name });
  expect(resultJson(await run(repo, status))).toMatchObject({ scopeWindow: { window: "open" } });

  // the two sample rows deliberately use the same placeholders for different entries
  let moveRow = 0, versionRow = 0;
  const move = request(text.replaceAll("<id>", () => `<id-${++moveRow}>`)
    .replaceAll('"<version>"', () => `"<version-${++versionRow}>"`), "entries", {
    "<id-1>": first, "<id-2>": second, "<version-1>": projectMove.version, "<version-2>": fold.version,
    "<unit>": name, "<area>": "index", "<one sentence>": "Readers miss stale index rows.",
    "<decision or section>": "Index behavior",
  });
  expect(await route(repo, text, move)).toMatchObject({ state: "settled", entries: [
    { id: first, outcome: "routed" }, { id: second, outcome: "routed" },
  ] });
  const project = await listCapture(repo, "project", first);
  expect(project).toMatchObject({ fields: { Kind: "Fix", Area: "index" } });
  expect(project).not.toHaveProperty("fields.Reviewed");
  const source = await listCapture(repo, name, second);
  expect(source).toMatchObject({ fields: { Shapes: "Index behavior", Reviewed: expect.any(String) } });

  const draftPath = join(repo.root, ".arc", "backlog", "planned", name, `draft-${name}.md`);
  await writeFile(draftPath, "# Draft\n\nCapture prose for Fold material.\n");
  for (const step of [/\x60arc (check increment)\x60/u, /\x60arc (save)\x60/u]) {
    const result = await run(repo, command(text, step));
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  }
  const projection = command(text, /`arc (status --json)`/u);
  expect(resultJson(await run(repo, projection))).toMatchObject({ projection: { ok: true, value: { kind: "ready", files: [], copies: [] } } });
  expect(resultJson(await run(repo, entryWrite(text, "remove"), batch([
    { id: second, from: name, expectedVersion: source.version, as: "folded", reason: "Stored in the draft" },
  ])))).toMatchObject({ entries: [{ id: second, outcome: "removed" }] });
  const stored = await run(repo, ["view", "draft", "--for", name]);
  expect(stored.exitCode, stored.stdout + stored.stderr).toBe(0);
  expect(stored.stdout).toContain("Capture prose for Fold material.");
}, ERRAND_TIMEOUT_MS);

it("uses the version produced by a merge and leaves rows when a kept version is stale", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, drain);
  await repo.put(projectInbox, `## Inbox\n\n${capture("Keep", first)}\n${capture("Also covers it", second)}`);
  const kept = await listCapture(repo, "project", first);
  const other = await listCapture(repo, "project", second);
  const edit = entryWrite(text, "edit"), remove = entryWrite(text, "remove");
  const result = EntryEditResultSchema.parse(resultJson(await run(repo, edit, batch([{
    in: "project", id: first, expectedVersion: kept.version, decided: true, text: "Keep both observations.",
  }]))));
  const row = result.state === "settled" ? result.entries[0] : undefined;
  if (row?.outcome !== "edited") throw new Error(JSON.stringify(result));
  const removal = { id: second, from: "project", expectedVersion: other.version, as: "folded",
    reason: "Combined both observations", kept: `project:${first}` };
  expect(resultJson(await run(repo, remove, batch([{ ...removal, keptVersion: kept.version }])), 1))
    .toMatchObject({ entries: [{ id: second, outcome: "left", code: "changed-entry", foundVersion: row.version }] });
  expect(await listCapture(repo, "project", second)).toMatchObject({ version: other.version });
  expect(resultJson(await run(repo, remove, batch([{ ...removal, keptVersion: row.version }]))))
    .toMatchObject({ entries: [{ id: second, outcome: "removed" }] });
}, ERRAND_TIMEOUT_MS);

it("runs each keep and removal in review and filters the short list by the named label", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, drain);
  const shortlist = await workflow(repo, choose);
  const withWait = capture("Had to wait", second).replace("\n\nCapture", "\n- _Waits on:_ Fixed externally\n\nCapture");
  const fix = capture("Keep", first).replace("\n\nCapture", "\n- _Kind:_ `Fix`\n- _Area:_ `index`\n\n- Capture");
  await repo.put(projectInbox, `## Inbox\n\n${fix}\n${withWait}\n${capture("Done", third)}\n${capture("Decline", fourth)}`);
  const view = command(shortlist, /`arc (inbox project --json)`/u);
  for (const [flag, value] of [["--area", "index"], ["--kind", "Fix"]] as const) {
    expect(shortlist).toContain(`\`${flag}\``);
    const listing = ProjectInboxResultSchema.parse(resultJson(await run(repo, [...view, flag, value])));
    expect(listing).toMatchObject({ entries: [{ id: first, status: "ready", wait: null, opening: null }] });
  }

  const review = command(text, /`arc (inbox project --review --json)`/u);
  const before = ProjectReviewResultSchema.parse(resultJson(await run(repo, review)));
  if (before.state !== "read") throw new Error(before.reason);
  expect(before.reports).toMatchObject({ declinedByOthers: [], waitingOnUnstarted: { count: 0 } });
  expect(before.size.bytes).toBeLessThan(before.size.maxBytes / 2);
  const version = (id: string) => before.entries.find(row => row.id === id)?.version;
  const edits = [{ id: first, in: "project", expectedVersion: version(first), decided: true, opening: "Readers miss stale rows." },
    { id: second, in: "project", expectedVersion: version(second), decided: true, clear: ["Waits on"] }];
  expect(resultJson(await run(repo, entryWrite(text, "edit"), batch(edits)))).toMatchObject({ entries: [
    { id: first, outcome: "edited" }, { id: second, outcome: "edited" },
  ] });
  const done = command(shortlist, /`arc (entry remove <id> --from project --expected-version <shown-version> --as <done \| declined> --reason <text>)`/u, {
    "<id>": third, "<shown-version>": version(third) ?? "", "<done | declined>": "done", "<text>": "Already fixed",
  });
  const removed = await run(repo, done);
  expect(removed.exitCode, removed.stdout + removed.stderr).toBe(0);
  expect(resultJson(await run(repo, entryWrite(text, "remove"), batch([{
    id: fourth, from: "project", expectedVersion: version(fourth), as: "declined", reason: "No longer needed",
  }])))).toMatchObject({ entries: [{ id: fourth, outcome: "removed" }] });

  expect(resultJson(await run(repo, review))).toMatchObject({ entries: [], setApart: [] });
  expect(await listCapture(repo, "project", first)).toMatchObject({ opening: "Readers miss stale rows.", due: false });
  expect(await listCapture(repo, "project", second)).toMatchObject({ wait: null, due: false });
}, ERRAND_TIMEOUT_MS);

it.each([drain, choose])("uses the %s queue example with displayed versions and preserves existing picks", async name => {
  const repo = await errandRepository();
  const text = await workflow(repo, name);
  const listed = await readQueue(repo, text);
  const source = await repo.read(personalInbox);
  await repo.put(personalInbox, `## Errand\n\n${capture("First choice", first)}\n${capture("Next personal", second)}`, source.version);
  await repo.put(projectInbox, `## Inbox\n\n${capture("Next shared", second)}`);
  const known = await listCapture(repo, "personal", first);
  expect(await setQueue(repo, text, JSON.stringify({ schemaVersion: 1, expectedVersion: listed.version, members: [
    { inbox: "personal", id: first, expectedVersion: known.version },
  ] }))).toMatchObject({ state: "set" });
  const inbox = name === drain ? "personal" : "project";
  const shown = await listCapture(repo, inbox, second);
  const input = (version: string | null) => request(text, "members", {
    "<queue-version>": version, "<queued-id>": first,
    ...(name === drain ? { "<new-id>": second, "<entry-version>": shown.version }
      : { "<picked-id>": second, "<shown-version>": shown.version }),
  });
  expect(await setQueue(repo, text, input(listed.version), 1)).toMatchObject({ code: "queue-changed" });
  const current = await readQueue(repo, text);
  expect(await setQueue(repo, text, input(current.version))).toMatchObject({ state: "set",
    members: [{ inbox: "personal", id: first }, { inbox, id: second }] });
  expect(await listCapture(repo, inbox, second)).toMatchObject({ version: shown.version });
  const next = command(text, /`arc-session (--errand --next)`/u);
  expect(resultJson(await run(repo, ["agenda", "session-init", ...next, "--json"]))).toMatchObject({
    steps: expect.arrayContaining([expect.objectContaining({ type: "fragment", args: {
      mode: "launch", fromInbox: `personal:${first}`, expectedVersion: known.version, fromOffer: true, isolate: false,
    } })]),
  });
}, ERRAND_TIMEOUT_MS);

it("moves persisted split parts and carries a late edit only after its queue member is dropped", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, drain);
  const source = await repo.read(personalInbox);
  await repo.put(personalInbox, `## Errand\n\n${capture("Two parts", first)}`, source.version);
  const whole = await listCapture(repo, "personal", first);
  const split = command(text, /`arc (entry split <id> --in <list> --expected-version <version> --file <file \| -> --json)`/u, {
    "<id>": first, "<list>": "personal", "<version>": whole.version, "<file | ->": "-",
  });
  const parts = `${capture("First part", first)}\n${capture("Second part", second)}`;

  const moved = await route(repo, text, batch([{ id: first, from: "personal", to: "project", expectedVersion: whole.version }]));
  expect(moved).toMatchObject({ entries: [{ outcome: "routed" }] });
  expect(resultJson(await run(repo, split, parts), 1)).toMatchObject({ code: "entry-gone" });
  const home = await listCapture(repo, "project", first);
  expect(home).toMatchObject({ title: "Two parts" });

  const current = await repo.read(personalInbox);
  await repo.put(personalInbox, `## Errand\n\n${capture("A separate whole", third)}`, current.version);
  const original = await listCapture(repo, "personal", third);
  const splitParts = EntrySplitResultSchema.parse(resultJson(await run(repo,
    split.map(arg => arg === first ? third : arg === whole.version ? original.version : arg), parts.replace(first, third))));
  if (splitParts.state !== "split") throw new Error(JSON.stringify(splitParts));
  const [accepted, pending] = splitParts.entries;
  if (!accepted || !pending) throw new Error("Expected two parts");
  expect(accepted.id).toBe(third);
  expect(pending.id).toMatch(/^[0-9a-f]{8}$/u);
  const moves = [accepted, pending].map(({ id, version }, index) => ({ id, expectedVersion: version,
    from: "personal", to: index === 0 ? "project" : "missing-unit" }));
  expect(await route(repo, text, batch(moves), 1)).toMatchObject({ entries: [
    { id: accepted.id, outcome: "routed" }, { id: pending.id, outcome: "left", code: "not-found" },
  ] });
  expect(await listCapture(repo, "personal", pending.id)).toMatchObject({ version: pending.version });
  expect(await route(repo, text, batch([{ ...moves[0], to: "project" }, { ...moves[1], to: "project" }])))
    .toMatchObject({ entries: [{ id: accepted.id, outcome: "already-home" }, { id: pending.id, outcome: "routed" }] });

  const before = await repo.read(personalInbox);
  await repo.put(personalInbox, `${before.content.trimEnd()}\n\n${capture("Late edit", first)}`, before.version);
  const survivor = await listCapture(repo, "personal", first);
  await repo.put(errandQueue, `## Queue\n\n### **Late edit**\n\n- _Id:_ \`${first}\`\n- _Inbox:_ \`personal\`\n- _Rank:_ \`a0\`\n`);
  const queue = await readQueue(repo, text);
  const carry = batch([{ id: first, from: "personal", to: "project", expectedVersion: survivor.version, homeVersion: home.version }]);
  expect(await route(repo, text, carry, 1)).toMatchObject({ entries: [{ outcome: "left", code: "entry-queued" }] });
  expect(await setQueue(repo, text, JSON.stringify({ schemaVersion: 1, expectedVersion: queue.version, members: [] })))
    .toMatchObject({ state: "set" });
  expect(await route(repo, text, carry)).toMatchObject({ entries: [{ id: first, outcome: "routed", carried: "replaced" }] });
  expect(await listCapture(repo, "project", first)).toMatchObject({ title: "Late edit" });
  expect(resultJson(await run(repo, command(text, /`arc (inbox personal --triage --json)`/u))))
    .toMatchObject({ undecided: [], queue: { state: "listed", members: [] } });
}, ERRAND_TIMEOUT_MS);

it("runs the drain's overlap and scratch reports in the current repository", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, drain);
  const overlap = command(text, /^ +arc (errand check --target <path>\.\.\. --json)$/mu, { "<path>...": "src/index.ts" });
  expect(resultJson(await run(repo, overlap))).toMatchObject({ overlaps: [] });
  const scratch = command(text, /`arc (user reconcile-references --json)`/u);
  expect(resultJson(await run(repo, scratch))).toMatchObject({ plan: { scratch: { advisories: [] } } });
  const slug = "empty-stub";
  await stub(repo, text, slug);
  const list = command(text, /`arc (inbox <list> --json)`/u, { "<list>": slug });
  expect(resultJson(await run(repo, list))).toMatchObject({ entries: [], pending: { count: 0 } });
  const abandon = command(text, /`arc (abandon <slug>)`/u, { "<slug>": slug });
  const result = await run(repo, abandon);
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(result.stdout + result.stderr).toContain("--yes");
}, ERRAND_TIMEOUT_MS);

it("binds the planning move and its Shapes change to the approved source version", async () => {
  const repo = await errandRepository();
  const method = await readFile(join(repo.root, ".arc/system/methods/route-discovered-work.md"), "utf8");
  const planning = await readFile(join(repo.root, ".arc/system/workflows/arc/create-spec.md"), "utf8");
  const name = "planning-home";
  await stub(repo, method, name);
  const original = capture("Index checks", first);
  await repo.put(personalInbox, `## Work Unit\n\n${original}`, (await repo.read(personalInbox)).version);
  const listed = await listCapture(repo, "personal", first);
  const edit = (row: { id: string; version: string }) => command(method,
    /`arc (entry edit <id> --in <list> --expected-version <version>)`/u,
    { "<id>": row.id, "<list>": "personal", "<version>": row.version });
  expect(resultJson(await run(repo, [...edit(listed), "--shapes", "Index identity", "--json"])))
    .toMatchObject({ entries: [{ outcome: "edited" }] });
  const reviewed = await listCapture(repo, "personal", first);
  expect(reviewed).toMatchObject({ fields: { Shapes: "Index identity" } });
  expect(resultJson(await run(repo, [...edit(reviewed), "--shapes", "Index lifetime", "--json"])))
    .toMatchObject({ entries: [{ outcome: "edited" }] });
  const current = await listCapture(repo, "personal", first);
  const move = (basis: { id: string; version: string }) => command(method,
    /`arc (route <id> --from <list> --expected-version <version> --to <destination>)`/u,
    { "<id>": basis.id, "<list>": "personal", "<version>": basis.version, "<destination>": name });
  expect(method).toContain("`--shapes`");
  const stale = await run(repo, [...move(reviewed), "--shapes", "Index identity"]);
  expect(resultJson(stale, 1)).toMatchObject({ code: "changed-entry", foundVersion: current.version });
  expect(await listCapture(repo, "personal", first)).toMatchObject({ fields: { Shapes: "Index lifetime" } });
  const before = await run(repo, ["inbox", name, "--json"]);
  expect(resultJson(before)).toMatchObject({ entries: [] });

  expect(resultJson(await run(repo, [...move(current), "--shapes", "Approved lifetime"]))).toMatchObject({ state: "routed" });
  const inbound = await listCapture(repo, name, first);
  expect(inbound).toMatchObject({ fields: { Shapes: "Approved lifetime" } });
  const attempted = await run(repo, ["errand", "open", "duplicate-start", "--from-inbox", `personal:${first}`, "--json"]);
  expect(resultJson(attempted, 1)).toMatchObject({ outcome: "refused", reason: "entry-gone", home: { list: expect.any(String) } });
  const projected = join(repo.root, ".arc", "backlog", "planned", name, `draft-${name}.md`);
  await writeFile(projected, "# Draft\n\nCapture prose for Index checks.\n");
  const saved = await run(repo, command(planning, /`arc (save)`/u));
  expect(saved.exitCode, saved.stdout + saved.stderr).toBe(0);

  const remove = command(planning, /`arc (entry remove <id> --from <personal \| list>)`/u,
    { "<id>": first, "<personal | list>": name });
  for (const option of ["--expected-version", "--as", "--reason"]) expect(planning).toContain(`\`${option}\``);
  const settle = (version: string) => run(repo, [...remove, "--expected-version", version,
    "--as", "folded", "--reason", "The saved draft covers these checks", "--json"]);
  expect(resultJson(await settle(reviewed.version), 1)).toMatchObject({ entries: [{ outcome: "left", code: "changed-entry" }] });
  expect(resultJson(await settle(inbound.version))).toMatchObject({ entries: [{ outcome: "removed" }] });
  expect(resultJson(await run(repo, ["inbox", name, "--json"]))).toMatchObject({ entries: [] });
}, ERRAND_TIMEOUT_MS);

it("rechecks an accepted offer using the completion command and takes only that member", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, "run-errand");
  const guide = await workflow(repo, choose);
  await repo.put(projectInbox, `## Inbox\n\n${capture("Initially offered", first)}\n${capture("Reordered first", second)}\n${capture("Already done", third)}`);
  const before = await listCapture(repo, "project", first);
  const next = await listCapture(repo, "project", second);
  const set = async (order: typeof before[]) => {
    const queue = await readQueue(repo, guide);
    await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: queue.version,
      members: order.map(row => ({ inbox: "project", id: row.id, expectedVersion: row.version })) }));
  };
  const launch = (row: typeof before, slug: string) => command(text,
    /`arc (errand open <slug> --from-inbox <nextOffer.key> --expected-version <nextOffer.version> --from-offer --json)`/u,
    { "<slug>": slug, "<nextOffer.key>": `project:${row.id}`, "<nextOffer.version>": row.version });
  const done = await listCapture(repo, "project", third);
  const removed = await run(repo, ["entry", "remove", done.id, "--from", "project", "--expected-version", done.version,
    "--as", "done", "--reason", "The existing index already covers it", "--json"]);
  expect(resultJson(removed)).toMatchObject({ entries: [{ id: third, outcome: "removed" }] });
  const byName = command(text, /`arc (errand open <slug> --from-inbox <personal\|project>:<id> --json)`/u, {
    "<slug>": "gone", "<personal|project>:<id>": `project:${third}`,
  });
  expect(resultJson(await run(repo, byName), 1)).toMatchObject({ outcome: "refused", reason: "entry-gone" });
  const history = await run(repo, command(text, /`arc (entry removals <id>)`/u, { "<id>": third }));
  expect(history.exitCode, history.stdout + history.stderr).toBe(0);
  expect(history.stdout).toContain("The existing index already covers it");

  await set([before, next]);
  await set([next, before]);
  const refused = await run(repo, launch(before, "old-offer"));
  expect(resultJson(refused, 1)).toMatchObject({ outcome: "refused", reason: "offer-changed",
    currentOffer: { key: `project:${second}`, version: next.version } });
  expect((await readQueue(repo, guide)).members.map(row => row.id)).toEqual([second, first]);
  const opened = await run(repo, launch(next, "new-offer"));
  expect(resultJson(opened)).toMatchObject({ outcome: "applied", operation: "errand-open",
    allocation: { checkoutPath: repo.root }, identity: { originEntry: `project:${second}` } });
  expect((await readQueue(repo, guide)).members.map(row => row.id)).toEqual([first]);
}, ERRAND_TIMEOUT_MS);

it("links only the version the Errand compared and leaves the queued entry on refusal", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, "run-errand");
  const guide = await workflow(repo, drain);
  const direct = command(text, /`arc (errand open <slug> --intent <text> --json)`/u, {
    "<slug>": "link-capture", "<text>": "Check index updates",
  });
  expect(resultJson(await run(repo, direct))).toMatchObject({ outcome: "applied" });
  await repo.put(projectInbox, `## Inbox\n\n${capture("Before link", first)}`);
  const listed = await listCapture(repo, "project", first);
  const queue = await readQueue(repo, guide);
  await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: queue.version,
    members: [{ inbox: "project", id: first, expectedVersion: listed.version }] }));
  const source = await repo.read(projectInbox);
  await repo.put(projectInbox, source.content.replaceAll("Before link", "Revised before link"), source.version);
  const current = await listCapture(repo, "project", first);
  const link = (version: string) => command(text,
    /`arc (errand link <slug> --from-inbox <personal\|project>:<id> --expected-version <version> --json)`/u,
    { "<slug>": "link-capture", "<personal|project>:<id>": `project:${first}`, "<version>": version });
  expect(resultJson(await run(repo, link(listed.version)), 1)).toMatchObject({
    outcome: "refused", reason: "changed-entry", foundVersion: current.version,
  });
  expect((await readQueue(repo, guide)).members.map(row => row.id)).toEqual([first]);
  expect(resultJson(await run(repo, link(current.version)))).toMatchObject({
    outcome: "applied", operation: "errand-link", allocation: null, identity: { originEntry: `project:${first}` },
  });
  expect((await readQueue(repo, guide)).members).toEqual([]);
}, ERRAND_TIMEOUT_MS);
