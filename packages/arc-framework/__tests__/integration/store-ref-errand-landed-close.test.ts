/** the close of an Errand whose log holds an approval given ahead or an ending: it says what landed, in the write that retires the claim */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { HistoryEntry, RecordReference, Store, StoreRecord, StoreRefusal } from "../../src/lib/store/index.js";
import { recordReferences } from "../../src/lib/store/index.js";
import { ErrandOperationResultSchema } from "../../src/lib/errand/operation-result.js";
import { ErrandTerminalResultSchema } from "../../src/lib/errand/terminal-result.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { parseAutonomyLog, type AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { ErrandMergeResultSchema } from "../../src/scripts/integration/errand-merge.js";
import { commitOf, errandLog, foreignEntry, MERGE_ENTRIES, withLogged } from "../fixtures/merge-word-log.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { createInboxRaceHarness } from "../helpers/inbox-race.js";
import { addBareRemote } from "../helpers/integration.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { createCountingStore } from "../helpers/store/counting-store.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeTempRoot, removeGitBackedDir } from "../helpers/temp-repo.js";

const slug = "tidy-imports", ENDING = "1a2b3c4d", WORD = "4d5e6f70", LANDED = "5e6f7081";
const { ending, word } = MERGE_ENTRIES;
const provenance = { verb: "user", lifecycleAction: "save" };
const locked: StoreRefusal = { code: "lock-held", class: "recoverable", lock: "state", condition: "The store is locked.", remedy: { text: "Retry." } };

afterEach(() => vi.unstubAllEnvs());

/** an Errand whose work has merged at a stand-in host as pull request 42, or one with nothing changed, and the commands that close it */
async function landedErrand({ changed = true } = {}) {
  const f = await repairCliFixture("full"), h = await createInboxRaceHarness(), { store } = h.context;
  const remote = await addBareRemote(f.cwd), git = async (...args: string[]) => (await f.exec("git", args)).stdout.trim();
  await h.inbox("project");
  const opened = await repairCli(f, ["errand", "open", slug, "--intent", "Tidy the imports", "--json"], { store });
  expect(ErrandOperationResultSchema.parse(opened.result)).toMatchObject({ outcome: "applied" });
  const { reference } = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  const { claimId, branch } = JSON.parse(success(await store.read({ reference })).content) as { claimId: string; branch: string };
  const base = await git("rev-parse", "main");
  if (changed) {
    await writeFile(join(f.cwd, "imports.ts"), "export {};\n");
    await git("add", "imports.ts");
    await git("commit", "-m", "Sort the imports");
    await git("push", "origin", branch);
  }
  const head = await git("rev-parse", "HEAD");
  const mergeCommit = await git("commit-tree", "HEAD^{tree}", "-p", base, "-p", head, "-m", "Merge the sorted imports");
  if (changed) await git("push", "origin", `${mergeCommit}:refs/heads/main`);
  // the host is found by the remote's address, and Git still reaches the local repository behind it
  await git("config", `url.${remote}.insteadOf`, "https://github.com/owner/repo.git");
  await git("remote", "set-url", "origin", "https://github.com/owner/repo.git");
  const listed = { number: 42, url: "https://github.com/owner/repo/pull/42", state: "MERGED", baseRefName: "main", headRefName: branch, headRefOid: head,
    reviewDecision: "APPROVED", mergeCommit: { oid: mergeCommit } };
  const pull = { number: 42, merged: true, merge_commit_sha: mergeCommit, base: { ref: "main" }, head: { ref: branch, sha: head } };
  const bin = await makeTempRoot("arc-landed-host-bin-");
  onTestFinished(() => removeGitBackedDir(bin));
  // like the host's own command, it lists only the fields it is asked for
  vi.stubEnv("PATH", await writeFakeProgram(bin, "gh", { runtime: "node", basePath: process.env.PATH ?? "", body: `
    const args = process.argv.slice(2), listed = ${JSON.stringify(changed ? [listed] : [])};
    const fields = (args[args.indexOf("--json") + 1] ?? "").split(",");
    if (args[0] === "pr" && args[1] === "list") console.log(JSON.stringify(listed.map(each => Object.fromEntries(fields.map(field => [field, each[field]])))));
    else if (args[0] === "api" && args[1] === "repos/owner/repo/pulls/42") console.log(${JSON.stringify(JSON.stringify(pull))});
    else { console.error("unexpected host invocation: " + args.join(" ")); process.exitCode = 1; }
  ` }));
  const identity = { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` };
  const target = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: branch, headSha: head };
  const merge = async (request: object, through: Store) => ErrandMergeResultSchema.parse((await repairCli(f, ["errand", "merge", slug, "-", "--json"],
    { store: through, stdin: JSON.stringify({ schemaVersion: 1, identity, approvedTarget: target, lane: "reviewed", ...request }) })).result);
  const log = recordReferences["work-item/autonomy-log"](reference.owner);
  const held = async (record: RecordReference): Promise<StoreRecord | null> => {
    const read = await store.read({ reference: record });
    return read.status === "refused" && read.refusal.code === "not-found" ? null : success(read);
  };
  return {
    store, other: h.other, log, git: async (...args: string[]) => (await h.fixture.ports.exec("git", args)).stdout.trim(),
    landed: { type: "close", landed: { repository: "owner/repo", pullRequest: 42, head, mergeCommit } } satisfies AutonomyEntry,
    /** the commands that can close the landed Errand, each through the store given */
    ways: {
      "arc errand merge, on an approval given ahead": (through: Store = store) => merge({ kind: "given-ahead" }, through),
      "arc errand merge, approved by a person": (through: Store = store) =>
        merge({ mergeMethod: { method: "merge", policyFingerprint: `sha256:${"d".repeat(64)}` } }, through),
      "arc errand close": async (through: Store = store) =>
        // naming the generation lets the same command finish a close from the primary checkout, where the first one left off
        ErrandTerminalResultSchema.parse((await repairCli(f, ["errand", "close", slug, "--confirm-foreign-generation", identity.generation, "--json"],
          { store: through })).result),
    },
    put: async (content: string, session: Store = store) => success(await session.write({ action: "put", reference: log,
      expected: (await held(log))?.version ?? null, content, provenance })),
    primary: async () => success(await store.read({ reference })),
    held: () => held(log),
    /** the landings the log holds, each without the ID it was given */
    landings: async () => parseAutonomyLog((await held(log))?.content ?? null).entries.flatMap(entry => entry.type === "close" ? [{ type: entry.type, landed: entry.landed }] : []),
  };
}
type Landed = Awaited<ReturnType<typeof landedErrand>>;
type Way = keyof Landed["ways"];
const closed = { "arc errand merge, on an approval given ahead": { state: "merged", nextAction: "complete", close: { state: "closed", outcome: "applied" } },
  "arc errand merge, approved by a person": { state: "merged", nextAction: "complete", close: { state: "closed", outcome: "applied" } },
  "arc errand close": { outcome: "applied" } } as const satisfies Record<Way, object>;
const standing = errandLog([ENDING, ending], [WORD, { ...word, endings: [ENDING] }]), ended = errandLog([ENDING, ending]);

/** the batch that stored one version of a record */
function batchOf(version: HistoryEntry | undefined): string | undefined {
  return version !== undefined && "batchId" in version.provenance ? version.provenance.batchId : undefined;
}

/** a store that lets a test act as the write that retires the claim is made: after the pull before it, just before it, or in its place */
function atRetirement(store: Store, { pulled, write }: { pulled?: () => Promise<unknown>; write?: () => Promise<StoreRefusal | undefined> }): Store {
  let awaiting = false;
  const batch: Store["batch"] = async input => {
    const retiring = input.writes.some(each => each.action === "put" && each.placement?.kind === "completed");
    const refusal = retiring ? await write?.() : undefined;
    if (refusal !== undefined) return { status: "refused", refusal };
    const written = await store.batch(input);
    awaiting = true;
    return written;
  };
  const pull: Store["pull"] = async input => {
    const result = await store.pull(input);
    if (awaiting) await pulled?.();
    return result;
  };
  return new Proxy(store, { get(from, key) {
    if (key === "batch") return batch;
    if (key === "pull") return pull;
    const value: unknown = Reflect.get(from, key, from);
    return typeof value === "function" ? value.bind(from) : value;
  } });
}

describe("the close of a landed Errand whose log holds an approval or an ending", () => {
  it.each([["arc errand merge, on an approval given ahead", standing], ["arc errand merge, approved by a person", ended], ["arc errand close", ended]] as const)(
    "%s leaves what landed in the archived log, stored with the end of the claim", async (way, log) => {
      const f = await landedErrand();
      await f.put(log);
      expect(await f.ways[way]()).toMatchObject(closed[way]);
      const primary = await f.primary(), held = await f.held();
      expect(primary.placement?.kind).toBe("completed");
      expect(held?.content.startsWith(log)).toBe(true);
      expect(await f.landings()).toEqual([f.landed]);
      const [[retired], [logged]] = [success(await f.store.history({ reference: primary.reference })), success(await f.store.history({ reference: f.log }))];
      expect(logged?.version).toBe(held?.version);
      expect(retired?.provenance).toMatchObject({ batchId: expect.any(String), lifecycleAction: "retire" });
      expect(logged?.provenance).toMatchObject({ batchId: batchOf(retired) });
      const archived = (await f.git("for-each-ref", "--format=%(refname)", "refs/arc/archive")).split("\n");
      expect(archived).toHaveLength(1);
      const copy = (await f.git("ls-tree", "-r", "--name-only", archived[0] ?? "")).split("\n").filter(path => path.includes("autonomy-log"));
      expect(copy).toHaveLength(1);
      expect(`${await f.git("show", `${archived[0]}:${copy[0]}`)}\n`).toBe(held?.content);
      // a run after the close finds nothing left to close, and adds nothing
      expect(await f.ways[way]()).toMatchObject(way === "arc errand close" ? { outcome: "idempotent" } : { close: { state: "closed", outcome: "idempotent" } });
      expect(await f.held()).toEqual(held);
    }, 6 * CALL_LIMIT);

  it.each(["arc errand merge, approved by a person", "arc errand close"] as const)(
    "%s keeps the claim where the write is refused, and the run that finishes it leaves one entry", async way => {
      const f = await landedErrand();
      await f.put(ended);
      const refused = await f.ways[way](atRetirement(f.store, { write: async () => locked }));
      expect(refused).toMatchObject(way === "arc errand close" ? { outcome: "refused", recommendedPromptText: expect.stringContaining("The store is locked.") }
        : { state: "merged", nextAction: "retry", close: { state: "blocked", detail: expect.stringContaining("The store is locked.") } });
      expect((await f.held())?.content).toBe(ended);
      const waiting = await f.primary();
      expect(waiting.placement?.kind).toBe("active");
      expect(JSON.parse(waiting.content)).toMatchObject({ state: "awaiting-merge" });
      expect(await f.ways[way]()).toMatchObject(closed[way]);
      expect(await f.landings()).toEqual([f.landed]);
      expect((await f.primary()).placement?.kind).toBe("completed");
    }, 6 * CALL_LIMIT);

  it("goes by the log as it is after the pull of the write that retires the claim", async () => {
    const f = await landedErrand();
    expect(await f.ways["arc errand close"](atRetirement(f.store, { pulled: () => f.put(ended, f.other) }))).toMatchObject({ outcome: "applied" });
    expect((await f.held())?.content.startsWith(ended)).toBe(true);
    expect(await f.landings()).toEqual([f.landed]);
  }, 5 * CALL_LIMIT);

  it("keeps an ending that another session adds as the claim is retired", async () => {
    const f = await landedErrand(), log = withLogged(ended, WORD, ending);
    await f.put(ended);
    const racing = atRetirement(f.store, { write: async () => { await f.put(log, f.other); return undefined; } });
    expect(await f.ways["arc errand close"](racing)).toMatchObject({ outcome: "applied" });
    expect(parseAutonomyLog((await f.held())?.content ?? null).entries.filter(({ type }) => type === "merge-word").map(({ id }) => id).sort()).toEqual([ENDING, WORD]);
    expect(await f.landings()).toEqual([f.landed]);
  }, 5 * CALL_LIMIT);

  it("writes no second entry for a landing the log already holds, and one for any other", async () => {
    const f = await landedErrand(), other = { ...f.landed, landed: { ...f.landed.landed, pullRequest: 41, mergeCommit: commitOf("e") } };
    const log = errandLog([ENDING, ending], [WORD, other]);
    await f.put(log);
    expect(await f.ways["arc errand close"]()).toMatchObject({ outcome: "applied" });
    expect(await f.landings()).toEqual([other, f.landed]);
    const again = await landedErrand(), logged = errandLog([ENDING, ending], [LANDED, again.landed]);
    await again.put(logged);
    expect(await again.ways["arc errand close"]()).toMatchObject({ outcome: "applied" });
    expect((await again.held())?.content).toBe(logged);
  }, 10 * CALL_LIMIT);

  it("writes beside an entry this build does not know, and leaves that entry as it was", async () => {
    const f = await landedErrand(), log = `${ended}\n${foreignEntry(WORD, '{"type":"stop","kind":"design"}')}`;
    await f.put(log);
    expect(await f.ways["arc errand close"]()).toMatchObject({ outcome: "applied" });
    expect((await f.held())?.content.startsWith(log)).toBe(true);
    expect(await f.landings()).toEqual([f.landed]);
  }, 5 * CALL_LIMIT);
});

describe("a close that has nothing to say in a log", () => {
  it("makes no log for an Errand that has none, and looks for one once at most", async () => {
    const f = await landedErrand(), counted = createCountingStore(f.store);
    expect(await f.ways["arc errand close"](counted.store)).toMatchObject({ outcome: "applied" });
    expect(await f.held()).toBeNull();
    expect(counted.observations().filter(({ operation, input }) => operation === "read" && "reference" in input && input.reference.kind === f.log.kind)).toHaveLength(1);
  }, 5 * CALL_LIMIT);

  it("leaves the log as it was where nothing changed and nothing landed", async () => {
    const f = await landedErrand({ changed: false });
    await f.put(ended);
    expect(await f.ways["arc errand close"]()).toMatchObject({ outcome: "applied" });
    expect((await f.primary()).placement?.kind).toBe("completed");
    expect((await f.held())?.content).toBe(ended);
  }, 5 * CALL_LIMIT);

  it("leaves a log as it was where it holds no approval and no ending", async () => {
    const f = await landedErrand(), log = withLogged(null, ENDING, MERGE_ENTRIES.mergeByGrant);
    await f.put(log);
    expect(await f.ways["arc errand close"]()).toMatchObject({ outcome: "applied" });
    expect((await f.held())?.content).toBe(log);
  }, 5 * CALL_LIMIT);
});
