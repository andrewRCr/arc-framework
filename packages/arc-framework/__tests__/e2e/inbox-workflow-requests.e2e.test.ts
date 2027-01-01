import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, it } from "vitest";

import { ConfirmResultSchema } from "../../src/lib/direction/confirm.js";
import { NameCheckResultSchema } from "../../src/lib/direction/name-check.js";
import { DirectionResultSchema } from "../../src/lib/direction/result.js";
import { TidyResultSchema } from "../../src/lib/direction/tidy.js";
import { EntryEditResultSchema } from "../../src/lib/inbox/edit.js";
import { ProjectInboxResultSchema } from "../../src/lib/inbox/project-inbox.js";
import { ProjectReviewResultSchema } from "../../src/lib/inbox/project-review.js";
import { EntryRemoveResultSchema, type EntryRemovalRequest } from "../../src/lib/inbox/remove.js";
import { ErrandQueueResultSchema } from "../../src/lib/inbox/queue.js";
import { RouteResultSchema } from "../../src/lib/inbox/route.js";
import { RouteSetResultSchema } from "../../src/lib/inbox/route-request.js";
import { EntrySplitResultSchema } from "../../src/lib/inbox/split.js";
import { InboxTriageResultSchema } from "../../src/lib/inbox/triage.js";
import { InboxResultSchema, type InboxRow } from "../../src/lib/inbox/types.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { localCalendarDate } from "../../src/lib/local-calendar-date.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { splitEntryText } from "../../src/lib/store/kinds/entry-fields.js";
import { CONFLICT_VERB, directionConflict, directionReference, entryText, outcomeText } from "../helpers/direction-document.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import {
  capture, ERRAND_TIMEOUT_MS, errandQueue, errandRepository, listCapture, personalInbox, projectInbox, resultJson,
  type ErrandRepository,
} from "../helpers/store-errand-fixture.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { runArcNoTty, runArcWithStdin } from "./helpers.js";

const drain = "drain-inbox";
const choose = "choose-errands";
const first = "11111111", second = "22222222", third = "33333333", fourth = "44444444";
type WorkflowCheckout = Pick<ErrandRepository, "root">;
const cliOptions = { env: { FORCE_COLOR: undefined } };
// the longest cases run past the shared limit on a busy Windows runner
const LONG_ERRAND_TIMEOUT_MS = 180_000;

async function workflow(repo: WorkflowCheckout, name: string): Promise<string> {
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

function run(repo: WorkflowCheckout, args: string[], stdin?: string) {
  const argv = ["--no-input", ...args];
  return stdin === undefined ? runArcNoTty(argv, repo.root, cliOptions) : runArcWithStdin(argv, repo.root, stdin, cliOptions);
}

async function readQueue(repo: WorkflowCheckout, text: string) {
  const read = command(text, /`arc (errand queue --json)`/u);
  const result = ErrandQueueResultSchema.parse(resultJson(await run(repo, read)));
  if (result.state !== "listed") throw new Error(JSON.stringify(result));
  return result;
}

async function setQueue(repo: WorkflowCheckout, text: string, input: string, exit = 0) {
  const set = command(text, /`arc (errand queue set <file \| ->)`/u, { "<file | ->": "-" });
  return ErrandQueueResultSchema.parse(resultJson(await run(repo, set, input), exit));
}

async function route(repo: WorkflowCheckout, text: string, input: string, exit = 0) {
  return RouteSetResultSchema.parse(resultJson(await run(repo,
    command(text, /`arc (route --file <file \| ->)`/u, { "<file | ->": "-" }), input), exit));
}

function entryWrite(text: string, verb: "edit" | "remove"): string[] {
  const pattern = verb === "edit" ? /`arc (entry edit --file <file \| -> --json)`/u : /`arc (entry remove --file <file \| -> --json)`/u;
  return command(text, pattern, { "<file | ->": "-" });
}

async function stub(repo: WorkflowCheckout, text: string, slug: string): Promise<void> {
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
  expect(resultJson(await run(repo, namedStart(text, "gone", `project:${third}`)), 1)).toMatchObject({ outcome: "refused", reason: "entry-gone" });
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

const oldDate = "2020-01-01";
const priorReview = "2020-02-01";
const today = (): string => localCalendarDate(new Date());
const opening = "Readers miss stale index rows.";
const labels = { Kind: "Fix", Area: "index" };
const capturer = { "Captured by": "test-user" };

function datedCapture(title: string, id: string, fields: Record<string, string> = {}): string {
  return capture(title, id).replace("2026-01-01", oldDate).replace("\n\nCapture", () =>
    `${Object.entries({ ...capturer, ...fields }).map(([key, value]) => `\n- _${key}:_ \`${value}\``).join("")}\n\nCapture`);
}

async function triageRead(repo: WorkflowCheckout, guide: string) {
  const result = InboxTriageResultSchema.parse(resultJson(await run(repo, command(guide, /`arc (inbox personal --triage --json)`/u))));
  if (result.state !== "read") throw new Error(result.reason);
  return result;
}

async function reviewRead(repo: WorkflowCheckout, guide: string) {
  const result = ProjectReviewResultSchema.parse(resultJson(await run(repo, command(guide, /`arc (inbox project --review --json)`/u))));
  if (result.state !== "read") throw new Error(result.reason);
  return result;
}

async function entriesIn(repo: WorkflowCheckout, guide: string, list: string) {
  const args = list === "project" ? command(guide, /`arc (inbox project --json)`/u)
    : command(guide, /`arc (inbox <list> --json)`/u, { "<list>": list });
  const json = resultJson(await run(repo, args));
  const result = list === "project" ? ProjectInboxResultSchema.parse(json) : InboxResultSchema.parse(json);
  if (result.state === "refused") throw new Error(result.reason);
  return result.entries;
}

function byId<T extends { id?: string | undefined }>(rows: readonly T[], id: string): T {
  const row = rows.find(candidate => candidate.id === id);
  if (row === undefined) throw new Error(`Missing ${id} among ${rows.map(item => item.id).join(", ")}`);
  return row;
}

function expectEntry(row: Pick<InboxRow, "id" | "title" | "fields" | "raw">, expected: {
  id: string; title: string; prose: string; created: string; reviewed?: string; fields: Record<string, string>;
}): void {
  expect(row).toMatchObject({ id: expected.id, title: expected.title, fields: { Created: expected.created, ...expected.fields } });
  expect(row.fields.Reviewed).toBe(expected.reviewed);
  expect(splitEntryText(row.raw).text.trim()).toBe(expected.prose);
}

async function removeEntries(repo: WorkflowCheckout, guide: string, entries: EntryRemovalRequest[], exit = 0) {
  return EntryRemoveResultSchema.parse(resultJson(await run(repo, entryWrite(guide, "remove"), batch(entries)), exit));
}

async function queuePicks(repo: WorkflowCheckout, guide: string, picks: Pick<InboxRow, "id" | "version">[]) {
  const queue = await readQueue(repo, guide);
  expect(await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: queue.version,
    members: [...queue.members.map(({ inbox, id }) => ({ inbox, id })),
      ...picks.map(({ id, version }) => ({ inbox: "project", id, expectedVersion: version }))] }))).toMatchObject({ state: "set" });
}

/** the start of an agreed next Errand, at the version it was shown at */
function pickedStart(guide: string, slug: string, key: string, version: string): string[] {
  return command(guide, /`arc (errand open <slug> --from-inbox <personal\|project>:<id> --expected-version <version> --json)`/u,
    { "<slug>": slug, "<personal|project>:<id>": key, "<version>": version });
}

/** the same start for an entry that the person only named, which takes no version */
function namedStart(guide: string, slug: string, key: string): string[] {
  expect(guide.replace(/\s+/gu, " ")).toContain("or no version for one the person only named");
  const unseen = "unseen";
  return pickedStart(guide, slug, key, unseen).filter(argument => argument !== "--expected-version" && argument !== unseen);
}

it.each(["full", "partial"] as const)("carries a capture through choosing, starting, abandoning and a review under %s protection", async protection => {
  const repo = await errandRepository(protection);
  const guide = await workflow(repo, drain), choosing = await workflow(repo, choose), running = await workflow(repo, "run-errand");
  const captureMethod = await readFile(join(repo.root, ".arc/system/methods/route-discovered-work.md"), "utf8");
  const intake = command(captureMethod, /`arc (route --to personal --section <"Work Unit" \| Errand>)`/u, {
    '<"Work Unit" | Errand>': "Errand",
  });
  const title = "Restore index rows", prose = "Index records vanish after refresh.";
  const captured = RouteResultSchema.parse(resultJson(await run(repo, intake, `### **${title}**\n\n${prose}\n`)));
  if (captured.state !== "routed") throw new Error(JSON.stringify(captured));
  const id = captured.entryId;
  const currentPersonal = await repo.read(personalInbox);
  const todayCapture = byId((await triageRead(repo, guide)).undecided, id);
  expectEntry(todayCapture, { id, title, prose, created: today(), fields: {} });
  expect(todayCapture.fields).not.toHaveProperty("Captured by");

  // seed the same capture as a historical entry to exercise age-based review with the real clock
  await repo.put(personalInbox, currentPersonal.content.replace(todayCapture.fields.Created ?? "", oldDate), currentPersonal.version);
  const historical = byId((await triageRead(repo, guide)).undecided, id);
  const original = { id, title, created: oldDate };
  expectEntry(historical, { ...original, prose, fields: {} });
  // all four record questions are no, and triage places this Errand without an answer
  expect(await route(repo, guide, batch([{ id, from: "personal", expectedVersion: historical.version, to: "project",
    kind: "Fix", area: "index", opening }]))).toMatchObject({ entries: [{ id, outcome: "routed" }] });
  expect((await triageRead(repo, guide)).undecided).toEqual([]);
  const placed = { ...original, prose: `${opening}\n\n${prose}`, fields: { ...labels, ...capturer } };
  const shown = byId(await entriesIn(repo, choosing, "project"), id);
  expectEntry(shown, placed);
  await queuePicks(repo, choosing, [shown]);
  const otherTitle = "Keep search fast";
  const beforeOther = await repo.read(projectInbox);
  await repo.put(projectInbox, `${beforeOther.content.trimEnd()}\n\n${datedCapture(otherTitle, second)}`, beforeOther.version);
  const other = byId(await entriesIn(repo, choosing, "project"), second);
  await queuePicks(repo, choosing, [other]);
  expect((await readQueue(repo, choosing)).members.map(row => row.id)).toEqual([id, second]);
  expect(byId(await entriesIn(repo, choosing, "project"), id)).toMatchObject({ version: shown.version, raw: shown.raw });
  expect((await reviewRead(repo, guide)).entries.map(row => row.id)).not.toContain(id);

  const next = command(choosing, /`arc-session (--errand --next)`/u);
  expect(resultJson(await run(repo, ["agenda", "session-init", ...next, "--json"]))).toMatchObject({
    steps: expect.arrayContaining([expect.objectContaining({ type: "fragment",
      args: { mode: "launch", fromInbox: `project:${id}`, expectedVersion: shown.version, fromOffer: true, isolate: false },
    })]),
  });
  const slug = "restore-index-rows";
  const open = command(running, /`arc (errand open <slug> --from-inbox <nextOffer.key> --expected-version <nextOffer.version> --from-offer --json)`/u,
    { "<slug>": slug, "<nextOffer.key>": `project:${id}`, "<nextOffer.version>": shown.version });
  expect(resultJson(await run(repo, open))).toMatchObject({ outcome: "applied",
    identity: protection === "full" ? { originEntry: `project:${id}` } : null });
  expect((await readQueue(repo, choosing)).members.map(row => row.id)).toEqual([second]);
  const during = await entriesIn(repo, choosing, "project");
  if (protection === "full") {
    expect(during.map(row => row.id)).toEqual([second]);
    const description = await entriesIn(repo, running, slug);
    expect(description).toHaveLength(1);
    expectEntry(byId(description, id), placed);
  } else {
    expectEntry(byId(during, id), placed);
    expect(byId(during, id)).toMatchObject({ version: shown.version, setApart: [{ kind: "in-flight", errand: slug }] });
  }
  const openReview = await reviewRead(repo, guide);
  expect(openReview.entries).toEqual([]);
  expect(openReview.setApart.map(row => row.id)).toEqual(protection === "full" ? [] : [id]);

  const abandon = command(running, /`arc (errand abandon <slug> --json)`/u, { "<slug>": slug });
  expect(resultJson(await run(repo, abandon))).toMatchObject({ outcome: "applied", operation: "errand-abandon" });
  expect((await readQueue(repo, choosing)).members.map(row => row.id)).toEqual([second]);
  expectEntry(byId(await entriesIn(repo, choosing, "project"), id), placed);
  const due = await reviewRead(repo, guide);
  expect(due).toMatchObject({ entries: [{ id, group: "long-overdue", pastRemovals: [] }], setApart: [],
    reports: { movement: { arrived: 1, left: 0, comparedWith: { version: "first" } }, declinedByOthers: [], waitingOnUnstarted: { count: 0 } } });
  const pending = byId(due.entries, id);
  expectEntry(pending, placed);

  // the person keeps the still-reproducible defect
  expect(resultJson(await run(repo, entryWrite(guide, "edit"), batch([
    { id, in: "project", expectedVersion: pending.version, decided: true },
  ])))).toMatchObject({ entries: [{ id, outcome: "edited" }] });
  const kept = byId(await entriesIn(repo, choosing, "project"), id);
  expectEntry(kept, { ...placed, reviewed: today() });
  expect(await reviewRead(repo, guide)).toMatchObject({ entries: [], setApart: [] });

  if (protection === "partial") {
    const finalSlug = "verify-restored-index";
    expect(resultJson(await run(repo, namedStart(running, finalSlug, `project:${id}`))))
      .toMatchObject({ outcome: "applied" });
    expectEntry(byId(await entriesIn(repo, choosing, "project"), id), { ...placed, reviewed: today() });
    await writeFile(join(repo.root, "index-regression.txt"), "Index rows remain after refresh.\n");
    await repo.git(["add", "index-regression.txt"]);
    await repo.git(["commit", "-m", "Record the index regression check"]);
    await repo.git(["push", "origin", "main"]);
    const close = command(running, /`arc (errand close <slug> --json)`/u, { "<slug>": finalSlug });
    expect(resultJson(await run(repo, close))).toMatchObject({ outcome: "applied", operation: "errand-close",
      settlement: { disposition: "removed", originEntry: `project:${id}` } });
  } else {
    // at the next choosing pass the person confirms the repair already covers it
    const remove = command(choosing, /`arc (entry remove <id> --from project --expected-version <shown-version> --as <done \| declined> --reason <text>)`/u,
      { "<id>": id, "<shown-version>": kept.version, "<done | declined>": "done", "<text>": "The refresh repair covers it" });
    const result = await run(repo, remove);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  }
  expect(await entriesIn(repo, choosing, "project")).toMatchObject([{ id: second, version: other.version, raw: other.raw }]);
  expect((await readQueue(repo, choosing)).members.map(row => row.id)).toEqual([second]);
  const history = await run(repo, command(running, /`arc (entry removals <id>)`/u, { "<id>": id }));
  expect(history.stdout).toContain(protection === "partial" ? "verify-restored-index" : "The refresh repair covers it");
}, LONG_ERRAND_TIMEOUT_MS);

it("carries the dates and capturer through a backlog list and labels the entry in the project inbox", async () => {
  const repo = await errandRepository();
  const guide = await workflow(repo, drain);
  const unit = "index-planning", title = "Index policy";
  await stub(repo, guide, unit);
  const seed = datedCapture(title, first, { ...labels, "Waits on": "Previous format", Reviewed: priorReview })
    .replace("`Previous format`", "Previous format");
  await repo.put(personalInbox, `## Work Unit\n\n${seed}`, (await repo.read(personalInbox)).version);
  const initial = byId((await triageRead(repo, guide)).undecided, first);
  const original = { id: first, title, created: oldDate, reviewed: priorReview, prose: `Capture prose for ${title}.` };
  expectEntry(initial, { ...original, fields: { ...capturer, ...labels, "Waits on": "Previous format" } });

  // the policy can wait for the planned index work without changing current reports
  expect(await route(repo, guide, batch([{ id: first, from: "personal", expectedVersion: initial.version, to: unit, shapes: "Index policy" }])))
    .toMatchObject({ entries: [{ id: first, outcome: "routed" }] });
  expect((await triageRead(repo, guide)).undecided).toEqual([]);
  const inbound = byId(await entriesIn(repo, guide, unit), first);
  expectEntry(inbound, { ...original, fields: { ...capturer, Shapes: "Index policy" } });
  for (const field of ["Kind", "Area", "Waits on"]) expect(inbound.fields).not.toHaveProperty(field);
  const waiting = await reviewRead(repo, guide);
  expect(waiting.reports.waitingOnUnstarted).toMatchObject({ count: 1, oldestDate: priorReview, oldestAgeDays: expect.any(Number) });

  // the person takes up backlog re-triage and answers that this is an Errand, since the unit held it as part of its design
  expect(await route(repo, guide, batch([{ id: first, from: unit, expectedVersion: inbound.version, to: "project",
    kind: "Improve", area: "index", waitsOn: "Next index format", decided: true }]))).toMatchObject({ entries: [{ id: first, outcome: "routed" }] });
  expect(await entriesIn(repo, guide, unit)).toEqual([]);
  const project = await entriesIn(repo, guide, "project");
  expectEntry(byId(project, first), { ...original, reviewed: today(), fields: { ...capturer, Kind: "Improve", Area: "index", "Waits on": "Next index format" } });
  expect(await reviewRead(repo, guide)).toMatchObject({ entries: [], setApart: [],
    reports: { movement: { arrived: 0, left: 0, comparedWith: { version: "first" } }, waitingOnUnstarted: { count: 0 }, declinedByOthers: [] } });
  expect((await readQueue(repo, guide)).members).toEqual([]);
}, ERRAND_TIMEOUT_MS);

it("reviews only the older triage entry that went ahead without asking", async () => {
  const repo = await errandRepository();
  const guide = await workflow(repo, drain);
  const automatic = "Restore label spelling", answered = "Decide the index owner";
  await repo.put(personalInbox, `## Errand\n\n${datedCapture(automatic, first)}\n## Work Unit\n\n${datedCapture(answered, second, { Reviewed: priorReview })}`,
    (await repo.read(personalInbox)).version);
  const initial = await triageRead(repo, guide);
  const row = (id: string) => byId(initial.undecided, id);
  const original = (id: string) => ({ id, title: row(id).title, created: oldDate, prose: `Capture prose for ${row(id).title}.`, fields: capturer });
  expectEntry(row(first), original(first));
  expectEntry(row(second), { ...original(second), reviewed: priorReview });
  const projectMove = (id: string) => ({ id, from: "personal", expectedVersion: row(id).version, to: "project", area: "index" });

  // the spelling fix is an Errand with four No answers; send it before asking about the ownership decision
  expect(await route(repo, guide, batch([{ ...projectMove(first), kind: "Fix" }])))
    .toMatchObject({ entries: [{ id: first, outcome: "routed" }] });
  expect(byId((await triageRead(repo, guide)).undecided, second)).toMatchObject({ version: row(second).version, raw: row(second).raw });
  expectEntry(byId(await entriesIn(repo, guide, "project"), first), { ...original(first), fields: { ...capturer, ...labels } });

  // the person answers that ownership belongs in the project inbox
  expect(await route(repo, guide, batch([{ ...projectMove(second), kind: "Decide", decided: true }])))
    .toMatchObject({ entries: [{ id: second, outcome: "routed" }] });
  expect((await triageRead(repo, guide)).undecided).toEqual([]);
  const project = await entriesIn(repo, guide, "project");
  expectEntry(byId(project, first), { ...original(first), fields: { ...capturer, ...labels } });
  expectEntry(byId(project, second), { ...original(second), reviewed: today(), fields: { ...capturer, Kind: "Decide", Area: "index" } });
  expect(await reviewRead(repo, guide)).toMatchObject({ entries: [{ id: first, fields: { Created: oldDate } }], setApart: [],
    reports: { movement: { arrived: 1, left: 0, comparedWith: { version: "first" } }, declinedByOthers: [], waitingOnUnstarted: { count: 0 } } });
  expect((await readQueue(repo, guide)).members).toEqual([]);
}, ERRAND_TIMEOUT_MS);

it("makes one triage ask, places the clear homes, and leaves a changed entry and all unanswered stops", async () => {
  const repo = await errandRepository("partial");
  const guide = await workflow(repo, drain), running = await workflow(repo, "run-errand");
  const unit = "index-follow-up", startedUnit = "report-pagination";
  await stub(repo, guide, unit);
  await seedWorkUnit(repo.root, startedUnit, { identity: "test-user", meta: { state: "Planning", owner: "test-user", currentWorkflow: "draft-design" } });
  const stops = [
    ["00000001", "Decision between formats"], ["00000002", "Unclear home"], ["00000003", "New unit"],
    ["00000004", "Split the immediate fix from the policy"], ["00000005", "Fold into the draft"],
    ["00000006", "Held for the next release"], ["00000007", "Decline obsolete work"],
    ["00000008", "Remove work already done"], ["00000009", "Merge duplicates"],
    ["0000000a", "Waiting for planning costs customers"], ["0000000b", "Tell the active unit"],
    ["0000000c", "Run now"], ["0000000d", "Late edit could drop routed work"],
  ] as const;
  const flight = "0000000e", queued = "0000000f", backlog = "00000010", stale = "00000011", clear = "00000012", started = "00000013";
  const personal = await repo.read(personalInbox);
  await repo.put(personalInbox, `## Errand\n\n${[
    ...stops.map(([id, title]) => datedCapture(title, id, id === "00000006" ? { Hold: "true" } : id === "0000000a" ? { WU_Target: unit } : {})),
    datedCapture("Already running", flight), datedCapture("Already picked", queued),
    datedCapture("Fix stale rows", clear), datedCapture("Changed while planning", stale),
  ].join("\n")}\n## Work Unit\n\n${datedCapture("Document indexing limits", backlog, { WU_Target: unit })}\n${datedCapture("Specify pagination bounds", started, { WU_Target: startedUnit })}`, personal.version);

  const lateId = "0000000d";
  const beforeLate = await triageRead(repo, guide);
  expect(await route(repo, guide, batch([{ id: lateId, from: "personal", expectedVersion: byId(beforeLate.undecided, lateId).version,
    to: "project", opening: "Report readers lose their index selections." }]))).toMatchObject({ entries: [{ outcome: "routed" }] });
  const afterLateMove = await repo.read(personalInbox);
  await repo.put(personalInbox, afterLateMove.content.replace("## Errand\n", `## Errand\n\n${datedCapture("Late edit could drop routed work", lateId)}`),
    afterLateMove.version);
  const beforeQueue = await triageRead(repo, guide);
  const queue = await readQueue(repo, guide);
  expect(await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: queue.version,
    members: [{ id: queued, inbox: "personal", expectedVersion: byId(beforeQueue.undecided, queued).version }] }))).toMatchObject({ state: "set" });
  expect(resultJson(await run(repo, namedStart(running, "already-running", `personal:${flight}`)))).toMatchObject({ outcome: "applied" });

  const triage = await triageRead(repo, guide);
  expect(triage.setApart).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: flight, reasons: [{ kind: "in-flight", errand: "already-running" }] }),
    expect.objectContaining({ id: queued, reasons: [{ kind: "queued" }] }),
    expect.objectContaining({ id: lateId, reasons: [{ kind: "survivor", home: { list: "project", section: "Inbox" } }] }),
  ]));
  expect(byId(triage.undecided, "00000006").fields.Hold).toBe("true");
  expect(triage.units).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: unit, entries: ["0000000a", backlog] }),
    expect.objectContaining({ name: startedUnit, entries: [started], items: [expect.objectContaining({ state: "planning" })] }),
  ]));
  const projectBefore = await entriesIn(repo, guide, "project");

  // a second session edits after the plan was read; the current text makes the original plan unclear
  expect(resultJson(await run(repo, entryWrite(guide, "edit"), batch([
    { id: stale, in: "personal", expectedVersion: byId(triage.undecided, stale).version, text: "The refresh failure spans two units." },
  ])))).toMatchObject({ entries: [{ id: stale, outcome: "edited" }] });
  for (const slug of [startedUnit, unit]) {
    expect(resultJson(await run(repo, command(guide, /unit, started or not, read `arc (status <slug> --json)`/u, { "<slug>": slug }))))
      .toMatchObject({ scopeWindow: { window: "open" } });
  }
  const move = await route(repo, guide, batch([
    { id: started, from: "personal", expectedVersion: byId(triage.undecided, started).version, to: startedUnit, shapes: "Pagination contract" },
    { id: clear, from: "personal", expectedVersion: byId(triage.undecided, clear).version, to: "project", kind: "Fix", area: "index" },
    { id: backlog, from: "personal", expectedVersion: byId(triage.undecided, backlog).version, to: unit, shapes: "Limits" },
    { id: stale, from: "personal", expectedVersion: byId(triage.undecided, stale).version, to: "project" },
  ]), 1);
  expect(move).toMatchObject({ state: "settled", entries: [
    { id: started, outcome: "routed" }, { id: clear, outcome: "routed" }, { id: backlog, outcome: "routed" },
    { id: stale, outcome: "left", code: "changed-entry", foundVersion: expect.any(String), remedy: { text: expect.stringContaining("arc inbox personal") } },
  ] });
  // the clear fix is an Errand, and the docs can wait for the backlog work without affecting readers now
  // one ask contains every other plan, including the grouped Hold and the late edit; the person leaves them all
  const after = await triageRead(repo, guide);
  const asks = [[...stops.map(([id]) => id), stale].map(id => byId([...after.undecided, ...after.setApart], id).id)];
  expect(asks).toEqual([[...stops.map(([id]) => id), stale]]);
  expect(after.undecided.map(row => row.id)).toEqual([...stops.filter(([id]) => id !== lateId).map(([id]) => id), stale]);
  expect(after.setApart).toEqual(triage.setApart.map(row => expect.objectContaining({ id: row.id, raw: row.raw, reasons: row.reasons })));
  expect(after.queue).toEqual(triage.queue);
  for (const [id] of stops.filter(([id]) => id !== lateId)) {
    expect(byId(after.undecided, id)).toMatchObject({ raw: byId(triage.undecided, id).raw, version: byId(triage.undecided, id).version });
  }
  const changed = byId(after.undecided, stale);
  expectEntry(changed, { id: stale, title: "Changed while planning", prose: "The refresh failure spans two units.", created: oldDate, fields: capturer });
  expect(move).toMatchObject({ entries: [{ id: started }, { id: clear }, { id: backlog }, { id: stale, foundVersion: changed.version }] });
  const project = await entriesIn(repo, guide, "project");
  expect(project).toMatchObject([...projectBefore.map(({ id, raw, version }) => ({ id, raw, version })), { id: clear }]);
  expectEntry(byId(project, clear), { id: clear, title: "Fix stale rows", prose: "Capture prose for Fix stale rows.", created: oldDate,
    fields: { ...capturer, ...labels } });
  expectEntry(byId(await entriesIn(repo, guide, unit), backlog), { id: backlog, title: "Document indexing limits",
    prose: "Capture prose for Document indexing limits.", created: oldDate, fields: { ...capturer, Shapes: "Limits" } });
  expectEntry(byId(await entriesIn(repo, guide, startedUnit), started), { id: started, title: "Specify pagination bounds",
    prose: "Capture prose for Specify pagination bounds.", created: oldDate, fields: { ...capturer, Shapes: "Pagination contract" } });
}, ERRAND_TIMEOUT_MS);

it("reports a refused fold removal with a known inbox and without a receipt for the other unit", async () => {
  const repo = await errandRepository();
  const guide = await workflow(repo, drain);
  const draftUnit = "index-draft", otherUnit = "search-draft";
  await stub(repo, guide, draftUnit);
  await stub(repo, guide, otherUnit);
  const reviewed = { Reviewed: priorReview };
  await repo.put(personalInbox, `## Work Unit\n\n${datedCapture("Record stale rows", first, reviewed)}\n${datedCapture("Record empty results", second, reviewed)}`,
    (await repo.read(personalInbox)).version);
  const planned = await triageRead(repo, guide);
  // the person approves folding both observations into the same draft
  expect(await route(repo, guide, batch(planned.undecided.map(({ id, version }) =>
    ({ id, from: "personal", expectedVersion: version, to: draftUnit, decided: true }))))).toMatchObject({
    entries: [{ id: first, outcome: "routed" }, { id: second, outcome: "routed" }],
  });
  expect((await triageRead(repo, guide)).undecided).toEqual([]);
  const inbound = await entriesIn(repo, guide, draftUnit);
  const draft = "# Draft\n\nCapture prose for Record stale rows.\n\nCapture prose for Record empty results.\n";
  await writeFile(join(repo.root, ".arc", "backlog", "planned", draftUnit, `draft-${draftUnit}.md`), draft);
  for (const step of [/`arc (check increment)`/u, /`arc (save)`/u]) {
    const result = await run(repo, command(guide, step));
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  }
  expect(resultJson(await run(repo, command(guide, /`arc (status --json)`/u))))
    .toMatchObject({ projection: { ok: true, value: { kind: "ready", files: [], copies: [] } } });

  // another session reads those versions and files the entries before the first session's removal
  expect(await route(repo, guide, batch(inbound.map(({ id, version }) =>
    ({ id, from: draftUnit, expectedVersion: version, to: id === first ? "project" : otherUnit }))))).toMatchObject({
    entries: [{ id: first, outcome: "routed" }, { id: second, outcome: "routed" }],
  });
  const removed = await removeEntries(repo, guide, inbound.map(({ id, version }) =>
    ({ id, from: draftUnit, expectedVersion: version, as: "folded", reason: "The stored draft covers it" })), 1);
  if (removed.state !== "settled") throw new Error(JSON.stringify(removed));
  const [known, unknown] = removed.entries;
  expect(known).toMatchObject({ id: first, list: draftUnit, outcome: "left", code: "entry-gone", home: { list: "project" },
    remedy: { text: expect.stringContaining("arc inbox project") } });
  expect(unknown).toMatchObject({ id: second, list: draftUnit, outcome: "left", code: "entry-gone",
    reason: expect.stringContaining("its new home is not known"), remedy: { text: expect.stringContaining("each list it may have gone to") } });
  expect(unknown).not.toHaveProperty("home");
  expect(removed.entries.map(row => {
    if (row.outcome !== "left") throw new Error("Expected a refused removal");
    return [`draft of ${row.list}`, row.home?.list ?? "the second place is not known"];
  })).toEqual([[`draft of ${draftUnit}`, "project"], [`draft of ${draftUnit}`, "the second place is not known"]]);
  const stored = await run(repo, ["view", "draft", "--for", draftUnit]);
  expect(stored.stdout).toContain(draft.trim());
  expect(await entriesIn(repo, guide, draftUnit)).toEqual([]);
  for (const [id, list] of [[first, "project"], [second, otherUnit]] as const) {
    const before = byId(inbound, id);
    expectEntry(byId(await entriesIn(repo, guide, list), id), { id, title: before.title,
      prose: `Capture prose for ${before.title}.`, created: oldDate, reviewed: today(), fields: capturer });
  }
}, ERRAND_TIMEOUT_MS);

it("reports the two places when the other entry of a merge starts before removal", async () => {
  const repo = await errandRepository();
  const guide = await workflow(repo, drain), running = await workflow(repo, "run-errand");
  const slug = "fix-index-race";
  await repo.put(projectInbox, `## Inbox\n\n${datedCapture("Missing rows", first, labels)}\n${datedCapture("Rows lost on refresh", second, labels)}`);
  const before = await entriesIn(repo, guide, "project");
  // the person agrees that the first entry should retain both observations
  const combined = "Capture prose for Missing rows.\n\nCapture prose for Rows lost on refresh.";
  const edited = EntryEditResultSchema.parse(resultJson(await run(repo, entryWrite(guide, "edit"), batch([
    { id: first, in: "project", expectedVersion: byId(before, first).version, decided: true, text: combined },
  ]))));
  const kept = edited.state === "settled" ? edited.entries[0] : undefined;
  if (kept?.outcome !== "edited") throw new Error(JSON.stringify(edited));

  expect(resultJson(await run(repo, namedStart(running, slug, `project:${second}`)))).toMatchObject({ outcome: "applied" });
  const result = await removeEntries(repo, guide, [{ id: second, from: "project", expectedVersion: byId(before, second).version,
    as: "folded", reason: "Combined both reports", kept: `project:${first}`, keptVersion: kept.version }], 1);
  expect(result).toMatchObject({ state: "settled", entries: [{ id: second, list: "project", outcome: "left", code: "entry-held",
    errand: slug, reason: expect.stringContaining(slug), remedy: { text: expect.stringContaining(slug) } }] });
  const project = await entriesIn(repo, guide, "project");
  expect(project.map(row => row.id)).toEqual([first]);
  expectEntry(byId(project, first), { id: first, title: "Missing rows", prose: combined, created: oldDate, reviewed: today(),
    fields: { ...capturer, ...labels } });
  const description = await entriesIn(repo, running, slug);
  expect(description.map(row => row.id)).toEqual([second]);
  expectEntry(byId(description, second), { id: second, title: "Rows lost on refresh", prose: "Capture prose for Rows lost on refresh.",
    created: oldDate, fields: { ...capturer, ...labels } });
}, ERRAND_TIMEOUT_MS);

it.each([false, true])("continues to the second review batch and asks once even when size pressure persists (%s)", async sizePressure => {
  const repo = await errandRepository();
  const guide = await workflow(repo, drain);
  const rows = Array.from({ length: 12 }, (_, index) => ({
    id: (index + 1).toString(16).padStart(8, "0"), title: `Index observation ${index + 1}`,
  }));
  const content = rows.map(({ id, title }) => datedCapture(title, id, sizePressure ? { Reviewed: localCalendarDate(new Date(Date.now() - 2 * 86_400_000)), ...labels } : labels)
    + (sizePressure ? `\n${"More evidence from the indexing report. ".repeat(1200).trimEnd()}\n` : ""));
  await repo.put(projectInbox, `## Inbox\n\n${content.join("\n")}`);
  const asked: string[][] = [];
  const before = await reviewRead(repo, guide);
  expect(before.entries.map(row => row.id)).toEqual(rows.map(row => row.id));
  expect(before.entries.map(row => row.group)).toEqual(rows.map(() => sizePressure ? "not-due" : "long-overdue"));
  expect(before.size.bytes).toBe(Buffer.byteLength((await repo.read(projectInbox)).content));
  if (sizePressure) expect(before.size.bytes).toBeGreaterThan(before.size.maxBytes / 2);
  else expect(before.size.bytes).toBeLessThan(before.size.maxBytes / 2);
  expect(before.setApart).toEqual([]);
  expect(before.reports).toMatchObject({ declinedByOthers: [], waitingOnUnstarted: { count: 0 } });
  let review = before;
  const seen = new Set<string>();
  for (const index of [0, 1]) {
    const remaining = review.entries.filter(row => !seen.has(row.id));
    const next = remaining.slice(0, 10);
    expect(remaining.length - next.length).toBe(index === 0 ? 2 : 0);
    asked.push(next.map(row => row.id));
    for (const { id } of next) seen.add(id);

    // for age alone the first ten receive no answer; under size pressure the person keeps every entry
    if (sizePressure || index > 0) {
      expect(resultJson(await run(repo, entryWrite(guide, "edit"), batch(next.map(({ id, version }) =>
        ({ id, in: "project", expectedVersion: version, decided: true })))))).toMatchObject({
        entries: next.map(({ id }) => ({ id, outcome: "edited" })),
      });
    }
    review = await reviewRead(repo, guide);
  }
  expect(asked).toEqual([rows.slice(0, 10).map(row => row.id), rows.slice(10).map(row => row.id)]);
  expect(review.entries.filter(row => !seen.has(row.id))).toEqual([]);
  const after = await entriesIn(repo, guide, "project");
  expect(after.map(row => row.id)).toEqual(rows.map(row => row.id));
  for (const [index, row] of after.entries()) {
    const earlier = byId(before.entries, row.id);
    expectEntry(row, { id: earlier.id, title: earlier.title, prose: splitEntryText(earlier.raw).text.trim(), created: oldDate,
      fields: { ...capturer, ...labels }, reviewed: sizePressure || index >= 10 ? today() : undefined });
  }
  if (sizePressure) {
    expect(review.size.bytes).toBeGreaterThan(review.size.maxBytes / 2);
    expect(review.entries.map(row => row.id)).toEqual(rows.map(row => row.id));
    // a queued entry is not asked about, and still counts toward the size
    const last = byId(after, "0000000c"), queue = await readQueue(repo, guide);
    expect(await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: queue.version,
      members: [{ id: last.id, inbox: "project", expectedVersion: last.version }] }))).toMatchObject({ state: "set" });
    expect((await reviewRead(repo, guide)).entries.map(row => row.id)).not.toContain(last.id);
    const sizes = guide.replace(/\s+/gu, " ").match(/largest entries of the whole list, which `arc (inbox project --json)` gives/u)?.[1];
    if (sizes === undefined) throw new Error("Workflow command missing: the whole list");
    const whole = ProjectInboxResultSchema.parse(resultJson(await run(repo, sizes.split(" "))));
    if (whole.state !== "listed") throw new Error(JSON.stringify(whole));
    const largest = [...whole.entries].sort((one, other) => Buffer.byteLength(other.raw) - Buffer.byteLength(one.raw)).slice(0, 2);
    expect(largest.map(row => row.title)).toEqual(["Index observation 10", "Index observation 11"]);
    expect(whole.entries.map(row => row.id)).toContain(last.id);
    expect(await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: (await readQueue(repo, guide)).version, members: [] }))).toMatchObject({ state: "set" });
  } else {
    expect(review.entries.map(row => row.id)).toEqual(asked[0]);
  }
  expect((await readQueue(repo, guide)).members).toEqual([]);
}, ERRAND_TIMEOUT_MS);

it("reconciles a review keep and a start in separate clones and names the prior Errand on the next start", async () => {
  const keeper = await errandRepository();
  const guide = await workflow(keeper, drain), running = await workflow(keeper, "run-errand");
  const title = "Index misses fresh rows", prior = "first-index-repair";
  await keeper.put(projectInbox, `## Inbox\n\n${datedCapture(title, first, labels)}`);
  const sync = async (repo: WorkflowCheckout) => {
    const result = await run(repo, ["sync", "--json"]);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  };
  await sync(keeper);
  const peerRoot = join(keeper.root, ".git", "start-peer");
  await keeper.git(["clone", keeper.remote, peerRoot]);
  const starter = { root: peerRoot };
  await keeper.git(["config", "user.name", "Starting session"], peerRoot);
  await keeper.git(["config", "user.email", "starter@example.test"], peerRoot);
  await keeper.git(["config", "arc.identity", "starter"], peerRoot);
  const designated = await run(starter, ["store", "remote", "origin", "push"]);
  expect(designated.exitCode, designated.stdout + designated.stderr).toBe(0);
  await sync(starter);

  const before = byId((await reviewRead(keeper, guide)).entries, first);
  const peerBefore = byId(await entriesIn(starter, guide, "project"), first);
  expect(peerBefore).toMatchObject({ raw: before.raw, version: before.version });
  const original = { id: first, title, prose: `Capture prose for ${title}.`, created: oldDate, fields: { ...capturer, ...labels } };
  expectEntry(before, original);

  // the keeper's answer writes on one clone while the starter still sees its own original version
  expect(resultJson(await run(keeper, entryWrite(guide, "edit"), batch([
    { id: first, in: "project", expectedVersion: before.version, decided: true, opening },
  ])))).toMatchObject({ entries: [{ id: first, outcome: "edited" }] });
  const kept = { ...original, prose: `${opening}\n\n${original.prose}`, reviewed: today() };
  expectEntry(byId(await entriesIn(keeper, guide, "project"), first), kept);
  expect(resultJson(await run(starter, namedStart(running, prior, `project:${first}`))))
    .toMatchObject({ outcome: "applied", identity: { originEntry: `project:${first}` } });
  expect(await entriesIn(starter, guide, "project")).toEqual([]);
  expectEntry(byId(await entriesIn(starter, running, prior), first), original);

  await sync(starter);
  await sync(keeper);
  await sync(starter);
  for (const repo of [keeper, starter]) {
    const project = byId(await entriesIn(repo, guide, "project"), first);
    expectEntry(project, kept);
    expect(project).toMatchObject({ setApart: [{ kind: "survivor", home: { name: prior, type: "errand", state: "open" } }] });
    const review = await reviewRead(repo, guide);
    expect(review).toMatchObject({ entries: [], setApart: [{ id: first, setApart: [{ kind: "survivor" }] }] });
  }

  const close = command(running, /`arc (errand close <slug> --json)`/u, { "<slug>": prior });
  expect(resultJson(await run(starter, close))).toMatchObject({ outcome: "applied", operation: "errand-close" });
  await sync(starter);
  await sync(keeper);
  for (const repo of [keeper, starter]) {
    const project = byId(await entriesIn(repo, guide, "project"), first);
    expect(project).toMatchObject({ status: "ready", due: false });
    expect(project).not.toHaveProperty("setApart");
    expectEntry(project, kept);
    expect((await readQueue(repo, guide)).members).toEqual([]);
  }
  const next = "second-index-repair";
  expect(resultJson(await run(keeper, namedStart(running, next, `project:${first}`)))).toMatchObject({
    outcome: "applied", identity: { originEntry: `project:${first}` },
    recommendedPromptText: expect.stringContaining(`prior Errand ${prior} already ended`),
  });
  expect(await entriesIn(keeper, guide, "project")).toEqual([]);
  expectEntry(byId(await entriesIn(keeper, running, next), first), kept);
}, LONG_ERRAND_TIMEOUT_MS);

it("keeps a broken queue and a gone member in the triage ask until the person settles them", async () => {
  const repo = await errandRepository();
  const guide = await workflow(repo, drain);
  await repo.put(personalInbox, `## Errand\n\n${datedCapture("First pick", first)}\n${datedCapture("Keep queued", second)}\n${datedCapture("Keep queued as well", third)}\n${datedCapture("Review later", fourth)}`,
    (await repo.read(personalInbox)).version);
  const starting = await triageRead(repo, guide);
  const initial = await readQueue(repo, guide);
  await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: initial.version,
    members: [first, second, third].map(id => ({ id, inbox: "personal", expectedVersion: byId(starting.undecided, id).version })) }));
  const healthy = await readQueue(repo, guide);
  const stored = await repo.read(errandQueue);
  const rank = byId(healthy.members, third).rank;
  await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: healthy.version,
    members: [third, first, second].map(id => ({ id, inbox: "personal" })) }));
  // a second session's retained queue write diverges from the newer order
  await repo.put(errandQueue, stored.content.replace(`\`${rank}\``, `\`${rank}5\``), stored.version);
  const conflicted = await readQueue(repo, guide);
  expect(conflicted.conflicts).toMatchObject([{ id: expect.any(String), entry: third,
    current: { inbox: "personal", title: "Keep queued as well" }, incoming: { inbox: "personal", title: "Keep queued as well" } }]);
  const beforeDamage = await repo.read(errandQueue);
  await repo.put(errandQueue, beforeDamage.content.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"), beforeDamage.version);
  const broken = await triageRead(repo, guide);
  expect(broken.queue).toMatchObject({ state: "refused", code: "record-malformed", foundVersion: expect.any(String), conflicts: conflicted.conflicts });

  // a second conflict arrives after the person answered about the first, and leaves the damaged queue at its version
  await repo.put(errandQueue, stored.content.replace(`\`${rank}\``, `\`${rank}7\``), stored.version);
  const queueCommand = command(guide, /`arc (errand queue --json)`/u);
  const stillBroken = ErrandQueueResultSchema.parse(resultJson(await run(repo, queueCommand), 1));
  if (stillBroken.state !== "refused" || broken.queue.state !== "refused") throw new Error("Expected the damaged queue");
  expect(stillBroken.foundVersion).toBe(broken.queue.foundVersion);
  const decided = conflicted.conflicts.map(({ id }) => id), unseen = (stillBroken.conflicts ?? []).filter(({ id }) => !decided.includes(id));
  expect(unseen).toHaveLength(1);
  const repair = (settles: string[]) => JSON.stringify({ schemaVersion: 1, expectedVersion: stillBroken.foundVersion, settles,
    members: [second, third, first].map(id => ({ id, inbox: "personal", expectedVersion: byId(broken.undecided, id).version })) });
  expect(await setQueue(repo, guide, repair(decided), 1)).toMatchObject({ state: "refused", code: "queue-conflicted", conflicts: unseen });

  // the person decides that one too, and the repair goes ahead before any capture is placed
  expect(await setQueue(repo, guide, repair([...decided, ...unseen.map(({ id }) => id)]))).toMatchObject({ state: "set", members: [{ id: second }, { id: third }, { id: first }] });
  const clean = await triageRead(repo, guide);
  expect(clean.queue).toMatchObject({ state: "listed", conflicts: [], members: [{ id: second }, { id: third }, { id: first }] });
  expect(clean.setApart.map(row => row.id)).toEqual([first, second, third]);
  expect(clean.undecided.map(row => row.id)).toEqual([fourth]);

  // a direct removal from the projected file is outside the queue workflow and leaves a gone member
  const source = await repo.read(personalInbox);
  const firstPick = byId(clean.setApart, first);
  await repo.put(personalInbox, source.content.replace(firstPick.raw, ""), source.version);
  const gone = await triageRead(repo, guide);
  expect(gone.queue).toMatchObject({ state: "listed", members: [{ id: second }, { id: third }, { id: first, gone: { removals: [] } }] });
  expect(gone.setApart).toMatchObject([second, third].map(id =>
    ({ id, raw: byId(clean.setApart, id).raw, reasons: [{ kind: "queued" }] })));
  expect(gone.undecided).toMatchObject([{ id: fourth, raw: byId(starting.undecided, fourth).raw }]);

  // an entry that is back when the triage is read again keeps its place, though the person had agreed to drop it
  const without = await repo.read(personalInbox);
  await repo.put(personalInbox, source.content, without.version);
  const { queue: again } = await triageRead(repo, guide);
  expect(again).toMatchObject({ state: "listed", members: [{ id: second }, { id: third }, { id: first }] });
  expect(again.state === "listed" && again.members.every(row => row.gone === undefined)).toBe(true);
  await repo.put(personalInbox, without.content, (await repo.read(personalInbox)).version);

  // the person drops the gone pick and leaves the remaining pick at the front
  const current = await readQueue(repo, guide);
  expect(await setQueue(repo, guide, JSON.stringify({ schemaVersion: 1, expectedVersion: current.version,
    members: [second, third].map(id => ({ id, inbox: "personal" })) }))).toMatchObject({ state: "set", members: [{ id: second }, { id: third }] });
  expect((await readQueue(repo, guide)).members.map(row => row.id)).toEqual([second, third]);
}, ERRAND_TIMEOUT_MS);

it("shares approved Errands at a planning gate, defers the undecided under their own IDs and leaves the gate clear", async () => {
  const repo = await errandRepository();
  const method = await readFile(join(repo.root, ".arc/system/methods/route-discovered-work.md"), "utf8");
  const planning = await readFile(join(repo.root, ".arc/system/workflows/arc/create-spec.md"), "utf8");
  const unit = "planning-gate";
  await stub(repo, method, unit);
  await repo.put(personalInbox, `## Work Unit\n\n${datedCapture("Run on its own", first)}\n${datedCapture("No home yet", second)}\n${datedCapture("Names the unit", third, { WU_Target: unit })}\n${datedCapture("Approved for later", fourth, { WU_Target: unit })}`,
    (await repo.read(personalInbox)).version);
  const guide = await workflow(repo, drain), personal = await entriesIn(repo, guide, "personal");
  expect(await route(repo, guide, batch([first, second].map(id => ({ id, from: "personal", expectedVersion: byId(personal, id).version, to: unit })))))
    .toMatchObject({ entries: [{ outcome: "routed" }, { outcome: "routed" }] });
  const inbound = await entriesIn(repo, guide, unit);
  const defer = (id: string, list: string, version: string, section: string) => run(repo, command(method,
    /`arc (route <id> --from <list> --expected-version <version> --to personal --section <"Work Unit" \| Errand>)`/u,
    { "<id>": id, "<list>": list, "<version>": version, '<"Work Unit" | Errand>': section }));
  const share = (id: string, list: string, version: string) => run(repo, [...command(method,
    /`arc (route <id> --from <list> --expected-version <version> --to project --decided)`/u,
    { "<id>": id, "<list>": list, "<version>": version }), "--kind", "Fix", "--area", "index", "--opening", "Readers miss stale rows."]);
  for (const [id, list, version] of [[first, unit, byId(inbound, first).version], [fourth, "personal", byId(personal, fourth).version]] as const) {
    expect(resultJson(await share(id, list, version))).toMatchObject({ state: "routed", entryId: id, destination: { list: "project" } });
  }
  expect(resultJson(await defer(second, unit, byId(inbound, second).version, "Work Unit"))).toMatchObject({ state: "routed", entryId: second });
  const cleared = EntryEditResultSchema.parse(resultJson(await run(repo, [...command(planning,
    /`arc (entry edit <id> --in personal --expected-version <version> --clear WU_Target)`/u,
    { "<id>": third, "<version>": byId(personal, third).version }), "--json"])));
  const row = cleared.state === "settled" ? cleared.entries[0] : undefined;
  if (row?.outcome !== "edited") throw new Error(JSON.stringify(cleared));

  const shared = await entriesIn(repo, guide, "project");
  expect(shared.map(({ id }) => id).sort()).toEqual([first, fourth]);
  for (const entry of shared) {
    expect(entry.fields).toMatchObject({ Kind: "Fix", Area: "index", Reviewed: today() });
    expect(entry.fields).not.toHaveProperty("WU_Target");
  }
  const deferred = await entriesIn(repo, guide, "personal");
  expect(deferred.map(({ id, section }) => [id, section]).sort()).toEqual([[second, "Work Unit"], [third, "Work Unit"]]);
  expect(resultJson(await run(repo, command(planning, /`arc (inbox personal --target \{name\} --json)`/u).map(argument => argument === "{name}" ? unit : argument))))
    .toMatchObject({ state: "clear" });
  expect(resultJson(await run(repo, ["inbox", unit, "--json"]))).toMatchObject({ entries: [], pending: { count: 0 } });
}, ERRAND_TIMEOUT_MS);

it.each(["full", "partial"] as const)("refuses an agreed second pick that changed after it was shown under %s protection", async protection => {
  const repo = await errandRepository(protection);
  const guide = await workflow(repo, drain), running = await workflow(repo, "run-errand");
  await repo.put(projectInbox, `## Inbox\n\n${datedCapture("First agreed fix", first)}\n${datedCapture("Second agreed fix", second)}`);
  const shown = byId(await entriesIn(repo, guide, "project"), second);
  expect(resultJson(await run(repo, namedStart(running, "first-fix", `project:${first}`)))).toMatchObject({ outcome: "applied" });
  // another session makes the second one wait before the first Errand ends
  expect(resultJson(await run(repo, entryWrite(guide, "edit"), batch([
    { id: second, in: "project", expectedVersion: shown.version, waitsOn: "A decision about the index format" },
  ])))).toMatchObject({ entries: [{ outcome: "edited" }] });
  const changed = byId(await entriesIn(repo, guide, "project"), second);
  expect(resultJson(await run(repo, command(running, /`arc (errand abandon <slug> --json)`/u, { "<slug>": "first-fix" }))))
    .toMatchObject({ outcome: "applied" });

  const refused = resultJson(await run(repo, pickedStart(running, "second-fix", `project:${second}`, shown.version)), 1);
  expect(refused).toMatchObject({ outcome: "refused", reason: "changed-entry", foundVersion: changed.version });
  expect(refused, "the start took no entry").not.toHaveProperty("entryRecovery");
  expect(byId(await entriesIn(repo, guide, "project"), second)).toMatchObject({ version: changed.version, raw: changed.raw });
  // the person sees the wait and chooses it again
  expect(resultJson(await run(repo, pickedStart(running, "second-fix", `project:${second}`, changed.version)))).toMatchObject({ outcome: "applied" });
}, ERRAND_TIMEOUT_MS);

it("keeps a late edit whose home has no copy by adding it before the old row goes", async () => {
  const repo = await errandRepository();
  const guide = await workflow(repo, drain);
  const method = await readFile(join(repo.root, ".arc/system/methods/route-discovered-work.md"), "utf8");
  const unit = "index-home";
  await stub(repo, guide, unit);
  await repo.put(personalInbox, `## Work Unit\n\n${datedCapture("Index policy", first)}`, (await repo.read(personalInbox)).version);
  const original = byId((await triageRead(repo, guide)).undecided, first);
  expect(await route(repo, guide, batch([{ id: first, from: "personal", expectedVersion: original.version, to: unit }])))
    .toMatchObject({ entries: [{ outcome: "routed" }] });
  const folded = byId(await entriesIn(repo, guide, unit), first);
  expect(await removeEntries(repo, guide, [{ id: first, from: unit, expectedVersion: folded.version, as: "folded", reason: "Stored in the draft" }]))
    .toMatchObject({ entries: [{ outcome: "removed" }] });
  const requirement = "Rows must survive a refresh.";
  await repo.put(personalInbox, `## Work Unit\n\n${datedCapture("Index policy", first).trimEnd()}\n\n${requirement}\n`, (await repo.read(personalInbox)).version);

  const [late] = (await triageRead(repo, guide)).setApart;
  if (late === undefined || !("version" in late)) throw new Error("Expected the late edit to be set apart");
  expect(late).toMatchObject({ id: first, reasons: [{ kind: "survivor", home: { name: unit } }] });
  expect(await entriesIn(repo, guide, unit), "the home has no copy to compare").toEqual([]);
  expect(await route(repo, guide, batch([{ id: first, from: "personal", expectedVersion: late.version, to: unit }]), 1))
    .toMatchObject({ entries: [{ outcome: "left", code: "entry-moved", remedy: { text: expect.stringContaining("as a new entry") } }] });

  // the person keeps the edit
  const added = RouteResultSchema.parse(resultJson(await run(repo, command(method, /new entry with `arc (route --to <destination>)`/u, { "<destination>": unit }), late.raw)));
  if (added.state !== "routed") throw new Error(JSON.stringify(added));
  expect(added.entryId).not.toBe(first);
  const kept = byId(await entriesIn(repo, guide, unit), added.entryId);
  expect(kept.raw).toContain(requirement);
  expect(await removeEntries(repo, guide, [{ id: first, from: "personal", expectedVersion: late.version, as: "folded",
    reason: "Kept as a new entry", kept: `${unit}:${kept.id}`, keptVersion: kept.version }])).toMatchObject({ entries: [{ outcome: "removed" }] });
  expect(await triageRead(repo, guide)).toMatchObject({ undecided: [], setApart: [] });
  expect((await entriesIn(repo, guide, unit)).map(row => row.id)).toEqual([kept.id]);
}, ERRAND_TIMEOUT_MS);

it("appends only the picks that another session has not queued, and leaves a changed pick out until it is picked again", async () => {
  const repo = await errandRepository();
  const text = await workflow(repo, choose);
  await repo.put(projectInbox, `## Inbox\n\n${[first, second, third, fourth].map((id, index) => datedCapture(`Pick ${index + 1}`, id)).join("\n")}`);
  const shown = await entriesIn(repo, text, "project");
  await queuePicks(repo, text, [byId(shown, first)]);
  const queue = await readQueue(repo, text);
  const joining = (id: string) => ({ inbox: "project", id, expectedVersion: byId(shown, id).version });
  const add = (members: { inbox: string; id: string }[], picks: string[]) => [...members.map(({ inbox, id }) => ({ inbox, id })),
    ...picks.filter(id => !members.some(member => member.id === id)).map(joining)];
  const set = (version: string | null, members: unknown[], exit = 0) =>
    setQueue(repo, text, JSON.stringify({ schemaVersion: 1, expectedVersion: version, members }), exit);

  await queuePicks(repo, text, [byId(shown, second)]);
  expect(await set(queue.version, add(queue.members, [second, third]), 1)).toMatchObject({ code: "queue-changed" });
  const current = await readQueue(repo, text);
  expect(await set(current.version, [...add(current.members, []), joining(second), joining(third)], 1), "a pick that is there already stops the whole set")
    .toMatchObject({ code: "id-clash" });
  expect(await set(current.version, add(current.members, [second, third])))
    .toMatchObject({ state: "set", members: [{ id: first }, { id: second }, { id: third }] });

  // another session gives the last pick a wait after it was shown, and the person then declines it
  const source = await repo.read(projectInbox);
  await repo.put(projectInbox, source.content.replace("Capture prose for Pick 4.", "Capture prose for Pick 4, once the format is settled."), source.version);
  const latest = await readQueue(repo, text);
  expect(await set(latest.version, add(latest.members, [fourth]), 1)).toMatchObject({ code: "entries-refused",
    left: [{ id: fourth, code: "changed-entry", foundVersion: byId(await entriesIn(repo, text, "project"), fourth).version }] });
  expect((await readQueue(repo, text)).members.map(row => row.id)).toEqual([first, second, third]);
}, ERRAND_TIMEOUT_MS);

/** each direction document as the step names it, with the flag that a command about the person's own takes */
const orders = [
  { list: "project-direction", own: [] as string[], reference: directionReference },
  { list: "personal-direction", own: ["--personal"], reference: recordReferences["user-vector/direction"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" })) },
];

/** the drain's step for the order of work, without the rest of the workflow, so that no command comes from another step */
async function orderStep(repo: WorkflowCheckout): Promise<string> {
  const text = await workflow(repo, drain), start = text.indexOf("## Direction"), end = text.indexOf("## Close");
  if (start < 0 || end < start) throw new Error("The workflow has no step for the order of work");
  return text.slice(start, end);
}

async function readOrder(repo: WorkflowCheckout, step: string, own: string[]) {
  const read = command(step, own.length === 0 ? /`arc (direction --json)`/u : /`arc (direction --personal --json)`/u);
  const result = DirectionResultSchema.parse(resultJson(await run(repo, read)));
  if (result.state !== "read") throw new Error(result.reason);
  return { ...result, items: result.direction.kind !== "readable" ? []
    : result.direction.groups.flatMap(({ outcome, entries }) => [...outcome === null ? [] : [outcome], ...entries]) };
}

async function repairOrderNames(repo: WorkflowCheckout, step: string, { list, own }: { list: string; own: string[] }) {
  const before = await readOrder(repo, step, own), repairs: { id: string | null; version: string; work: string }[] = [];
  const check = own.length === 0 ? /`arc (direction check <name> --json)`/u : /`arc (direction check <name> --personal --json)`/u;
  for (const { about } of before.items.flatMap(({ flags }) => flags)) {
    if (about.kind !== "name") continue;
    const checked = NameCheckResultSchema.parse(resultJson(await run(repo, command(step, check, { "<name>": about.name }))));
    if (checked.state !== "answered" || checked.order.kind !== "readable") throw new Error(JSON.stringify(checked));
    for (const { id, version, work, conflict } of checked.order.entries) {
      if (work.after === null || conflict !== null) continue;
      repairs.push({ id, version, work: work.after.replace(/^- _Work:_ /u, "") });
    }
  }
  if (repairs.length === 0) return null;
  const edits = repairs.map(({ id, version, work }) => (JSON.parse(request(step, "work", { "<id>": id, "<version>": version, "<names>": work })) as { entries: [object] }).entries[0]);
  return EntryEditResultSchema.parse(resultJson(await run(repo, entryWrite(step, "edit"), batch(edits.map(edit => ({ ...edit, in: list }))))));
}

const metaOf = (name: string) => recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name }));
const shipped = (name: string) => ({ content: makeMetaFixture(name, { state: "Shipped", currentWorkflow: null, owner: "test-user" }),
  placement: { kind: "completed" as const, quarter: ArchiveQuarterSchema.parse("2026-q4") } });

it("passes over an order that nobody has written", async () => {
  const repo = await errandRepository(), step = await orderStep(repo);
  for (const { own } of orders) expect(await readOrder(repo, step, own)).toMatchObject({ direction: { kind: "absent" }, confirmation: { due: false } });
}, ERRAND_TIMEOUT_MS);

it.each(orders)("repairs and clears $list without asking, then confirms it as shown and carries out the answers", async ({ list, own, reference }) => {
  const repo = await errandRepository(), step = await orderStep(repo), user = SlugSchema.parse("test-user");
  for (const [before, after] of [["early-name", "later-name"], ["old-part", "new-part"]] as const) {
    await stub(repo, await workflow(repo, drain), before);
    const renamed = await run(repo, ["rename", before, after]);
    expect(renamed.exitCode, renamed.stdout + renamed.stderr).toBe(0);
  }
  const part = await repo.read(metaOf("new-part"));
  await seedStore(repo.root, user, [{ reference: metaOf("first-part"), ...shipped("first-part") }, { reference: part.reference, expected: part.version, ...shipped("new-part") },
    { reference: metaOf("in-hand"), content: makeMetaFixture("in-hand", { state: "Planning", currentWorkflow: "draft-design", owner: "test-user" }), placement: { kind: "active" } }]);
  await repo.put(reference, `# Direction\n\n- _Order confirmed:_ \`unconfirmed\`\n\n${outcomeText("aaaaaaaa", "Ready by spring", "- _By:_ `2020-03-20`\n")}${
    entryText("a0000001", "Renamed work", ["later-name", "early-name", "in-hand"])}${entryText("a0000002", "Delivered under an old name", ["old-part"])}${
    entryText("a0000003", "Delivered", ["first-part"])}${entryText("a0000004", "Unknown name", ["in-hand", "nowhere"], "- _By:_ `2020-03-20`\n")}${
    outcomeText("bbbbbbbb", "Already reached", "- _Work:_ `in-hand`\n")}`);

  const other = orders.find(order => order.list !== list);
  if (other === undefined) throw new Error("Expected a second document");
  await repo.put(other.reference, entryText("c0000001", "Delivered elsewhere", ["first-part"]));

  expect(await repairOrderNames(repo, step, { list, own })).toMatchObject({ entries: [{ outcome: "edited" }, { outcome: "edited" }] });
  const repaired = (await repo.read(reference)).content;
  expect(repaired).toContain("- _Work:_ `later-name`, `in-hand`");
  expect(repaired).toContain("- _Work:_ `new-part`");
  const example = JSON.parse(request(step, "work", { "<id>": "", "<version>": "", "<names>": "" })) as { entries: [{ in: string }] };
  expect([example.entries[0].in, step]).toEqual(["project-direction", expect.stringContaining("`personal-direction`")]);

  // what has shipped, also under the name that the repair put in
  const tidied = TidyResultSchema.parse(resultJson(await run(repo, command(step, /`arc (direction tidy --json)`/u))));
  if (tidied.state !== "settled") throw new Error(tidied.reason);
  const ids = (name: string) => tidied.documents.flatMap(found => found.document === name && found.state === "tidied" ? found.removed.map(({ id }) => id) : []);
  expect([ids(list), ids(other.list)], "one run clears both documents").toEqual([["a0000002", "a0000003"], ["c0000001"]]);
  expect(await readOrder(repo, step, other.own)).toMatchObject({ direction: { kind: "absent" } });

  // what is left for the one ask, with the order as the person sees it
  const left = await readOrder(repo, step, own);
  expect(left.items.flatMap(({ id, flags }) => flags.map(({ code }) => [id, code]))).toEqual([["aaaaaaaa", "by-passed"], ["a0000004", "name-unmatched"],
    ["a0000004", "outcome-field-on-entry"], ["bbbbbbbb", "work-on-outcome"], ["bbbbbbbb", "outcome-empty"]]);
  expect(left).toMatchObject({ confirmation: { due: true, reason: "unconfirmed" }, direction: { flags: [{ code: "order-unconfirmed" }] } });
  const shown = async () => {
    const { exitCode, stdout } = await run(repo, [...command(step, /`arc (direction)`/u), ...own]);
    expect(exitCode, stdout).toBe(0);
    return /at version (\S+),/u.exec(stdout)?.[1] ?? "";
  };
  const seen = await shown(), confirm = async (version: string, exit = 0) => ConfirmResultSchema.parse(resultJson(await run(repo,
    [...command(step, /`arc (direction confirm --expected-version <version> --json)`/u, { "<version>": version }), ...own]), exit));

  // another session changes the order before the answer comes, so it is shown again before it is confirmed
  await run(repo, ["entry", "edit", "a0000001", "--in", list, "--expected-version", left.items.find(({ id }) => id === "a0000001")?.version ?? "", "--why", "It keeps coming up."]);
  expect(await confirm(seen, 1)).toMatchObject({ state: "refused", code: "changed-document" });
  expect(step).toContain("`changed-document`");
  expect(await readOrder(repo, step, own)).toMatchObject({ confirmation: { due: true } });
  const again = await shown();
  expect(again).not.toBe(seen);
  expect(await confirm(again)).toMatchObject({ state: "confirmed", date: localCalendarDate(new Date()) });

  // the person's other answers, which leave the confirmation as it is
  const version = (id: string) => left.items.find(item => item.id === id)?.version, later = "2099-03-20";
  const answered = EntryEditResultSchema.parse(resultJson(await run(repo, entryWrite(step, "edit"), batch([
    { id: "aaaaaaaa", in: list, expectedVersion: version("aaaaaaaa"), by: later, doneWhen: "Both parts are in use" },
    { id: "a0000004", in: list, expectedVersion: version("a0000004"), work: "`in-hand`", clear: ["By"], before: "a0000001" },
    { id: "bbbbbbbb", in: list, expectedVersion: version("bbbbbbbb"), clear: ["Work"] }]))));
  const reached = answered.state === "settled" ? answered.entries.at(-1) : undefined;
  if (reached?.outcome !== "edited") throw new Error(JSON.stringify(answered));
  expect(resultJson(await run(repo, entryWrite(step, "remove"), batch([{ id: "bbbbbbbb", from: list, expectedVersion: reached.version, as: "done", reason: "Reached last week" }]))))
    .toMatchObject({ entries: [{ outcome: "removed" }] });
  const place = (pattern: RegExp) => command(step, pattern, { "<direction>": list, "<outcome>": "aaaaaaaa" });
  expect((await run(repo, place(/`arc (route --to <direction> --template)`/u))).stdout).toContain("_Why here:_");
  const under = place(/`arc (route --to <direction> --under <outcome>)`/u), beside = command(step, /`(--after <id>)`/u, { "<id>": "a0000004" });
  for (const [at, title] of [[under, "Follow up"], [[...under.slice(0, 3), ...beside], "In between"]] as const) {
    const added = await run(repo, [...at], `### ${title}\n\n- _Work:_ \`later-name\`\n- _Why here:_ It builds on the first.\n`);
    expect(added.exitCode, added.stdout + added.stderr).toBe(0);
  }
  const after = await readOrder(repo, step, own);
  expect(after).toMatchObject({ confirmation: { due: false }, direction: { flags: [], orderConfirmed: localCalendarDate(new Date()) } });
  expect(after.items.map(({ title, flags }) => [title, flags])).toEqual(["Ready by spring", "Unknown name", "In between", "Renamed work", "Follow up"].map(title => [title, []]));
}, ERRAND_TIMEOUT_MS);

it("repairs a clean entry beside a conflict and checks the surviving names before tidying again", async () => {
  const repo = await errandRepository(), step = await orderStep(repo), user = SlugSchema.parse("test-user");
  const order = { list: "project-direction", own: [] };
  await stub(repo, await workflow(repo, drain), "old-meter");
  const renamed = await run(repo, ["rename", "old-meter", "new-meter"]);
  expect(renamed.exitCode, renamed.stdout + renamed.stderr).toBe(0);
  const unit = await repo.read(metaOf("new-meter"));
  await seedStore(repo.root, user, [{ reference: unit.reference, expected: unit.version, ...shipped("new-meter") }]);
  await repo.put(directionReference, entryText(first, "Disputed meter", ["old-meter"]) + entryText(second, "Clean meter", ["old-meter"]));
  const { reference } = await repo.read(directionReference);
  await seedStore(repo.root, user, [directionConflict("one", first, reference)], CONFLICT_VERB);
  const tidy = async (exit: number) => TidyResultSchema.parse(resultJson(await run(repo, command(step, /`arc (direction tidy --json)`/u)), exit));

  expect(await repairOrderNames(repo, step, order)).toMatchObject({ entries: [{ id: second, outcome: "edited" }] });
  const left = await readOrder(repo, step, order.own);
  expect(left.items).toMatchObject([{ id: first, fields: { Work: "`old-meter`" },
    flags: expect.arrayContaining([expect.objectContaining({ code: "conflict" })]) }, { id: second, fields: { Work: "`new-meter`" } }]);
  expect(await tidy(1)).toMatchObject({ documents: [{ document: order.list, state: "not-updated", code: "record-conflicted" }, { document: "personal-direction", state: "tidied" }] });
  expect(step.replace(/\s+/gu, " ")).toMatch(/Leave each entry with `work.after: null` or a conflict out of the request and include it in the ask/u);

  const viewConflict = left.items[0]?.flags.find(({ code }) => code === "conflict")?.remedy.argv;
  const token = viewConflict?.at(-1);
  if (viewConflict === undefined || token === undefined) throw new Error("Expected a command to view the conflict");
  const shown = await run(repo, viewConflict.slice(1));
  expect(shown.exitCode, shown.stdout + shown.stderr).toBe(0);
  const path = join(repo.root, ".arc/backlog/DIRECTION.PROJECT.md"), { content } = await repo.read(directionReference);
  await writeFile(path, content.replace("Disputed meter", "Settled meter"));
  for (const argv of [["save", "--resolve", token], ["sync"]]) {
    const result = await run(repo, argv);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  }
  expect(step.replace(/\s+/gu, " ")).toMatch(/Settle a conflict.*check the names still flagged on that document.*repair.*run `arc direction tidy --json` again/u);
  expect(await repairOrderNames(repo, step, order)).toMatchObject({ entries: [{ id: first, outcome: "edited" }] });
  expect(await tidy(0)).toMatchObject({ documents: [{ document: order.list, state: "tidied", removed: [{ id: first }, { id: second }] }, { document: "personal-direction", state: "tidied" }] });
  expect(await readOrder(repo, step, order.own)).toMatchObject({ direction: { kind: "absent" } });
}, ERRAND_TIMEOUT_MS);
