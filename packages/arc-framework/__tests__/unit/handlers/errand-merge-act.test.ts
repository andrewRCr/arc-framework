/** how the merge act reads the merge command's plan and the Errand's log from one checkout, and what its result adds to the text */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { readCommandResult } from "../../../src/handlers/command-result-reading.js";
import { createErrandMergeActReads, errandMergeActFacts } from "../../../src/handlers/errand-merge-act.js";
import type { GitExec } from "../../../src/lib/git/exec.js";
import { SlugSchema } from "../../../src/lib/kernel/schema/slug.js";
import { OwnerIdentitySchema, recordReferences, type Store, type StoreRefusal } from "../../../src/lib/store/index.js";
import { machineIdPath } from "../../../src/lib/store/machine-id.js";
import { StoreRecordSchema } from "../../../src/lib/store/read.js";
import { GivenAheadMergeRequestSchema } from "../../../src/scripts/integration/errand-merge-word.js";
import { ReviewCheckoutReads } from "../../../src/scripts/review-gate/runtime/command-reads.js";
import type { ErrandMergeDraft } from "../../../src/scripts/review-gate/runtime/errand-merge-act.js";
import { CLONE, commitOf, errandLog, foreignEntry, MERGE_ENTRIES, OTHER_CLONE } from "../../fixtures/merge-word-log.js";
import { makeGitProcessError } from "../../helpers/git-exec-fake.js";
import { createReviewHarness } from "../../helpers/store/review-harness.js";
import { makeTempRoot } from "../../helpers/temp-repo.js";

const headSha = "c".repeat(40);
const claimId = "1234567890abcdef1234567890abcdef";
const draft: ErrandMergeDraft = {
  schemaVersion: 1, lane: "reviewed",
  identity: { slug: SlugSchema.parse("example"), claimId, branch: "chore/example", generation: `errand-v1/example/${claimId}` },
  approvedTarget: { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "chore/example", headSha },
};

/** a checkout whose Git answers only what a case gives, and whose base cannot be fetched */
function checkout(answers: Record<string, string>): GitExec {
  return async (command, args) => {
    const answer = Object.entries(answers).find(([start]) => [command, ...args].join(" ").startsWith(start));
    if (answer === undefined) throw makeGitProcessError({ command, args, exitCode: 1 });
    return { stdout: answer[1], stderr: "" };
  };
}

const identified = { "git config --null --get arc.identity": "test-user\0" };
const remote = (repository: string) => ({ "git config --get remote.origin.url": `https://github.com/${repository}.git\n` });

async function readPlan(answers: Record<string, string>) {
  const { store } = createReviewHarness();
  const reads = createErrandMergeActReads({ cwd: resolve("/unavailable"), exec: checkout(answers), store, projectId: async () => "project" },
    { run: async args => { throw new Error(`Unexpected GitHub request: ${args.join(" ")}`); } });
  return reads.readPlan(draft);
}

describe("reading the merge command's plan", () => {
  it("reports a moved target where the pull request is no longer the one the request names", async () => {
    expect(await readPlan({ ...identified, ...remote("owner/other") })).toEqual({ state: "target-moved", headSha,
      detail: expect.stringContaining("repository no longer matches") });
  });

  it("retries where a read behind the plan fails", async () => {
    expect(await readPlan({ ...identified, ...remote("owner/repo") })).toEqual({ state: "retry", reason: "drift-observation-failed",
      baseTipSha: null, detail: expect.stringContaining("exit 1") });
  });

  it("retries where no identity is configured, which the merge command needs", async () => {
    expect(await readPlan(remote("owner/repo"))).toEqual({ state: "retry", reason: "drift-observation-failed", baseTipSha: null,
      detail: "No ARC identity is configured." });
  });
});

describe("a merge by an approval given ahead", () => {
  const ENDING = "1a2b3c4d", WORD = "4d5e6f70", LATER = "5e6f7081";
  const { ending } = MERGE_ENTRIES, word = { ...MERGE_ENTRIES.word, head: headSha, branch: "chore/example", endings: [ENDING] };
  const standing = errandLog([ENDING, ending], [WORD, word]);
  const unknown = foreignEntry(LATER, '{"type":"stop","kind":"design"}'), malformed = foreignEntry("not-an-id", JSON.stringify(ending));
  const workItem = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
  const reference = recordReferences["work-item/autonomy-log"](workItem);
  const merge = { argv: ["arc", "errand", "merge", "example", "-", "--json"], stdin: { ...draft, kind: "given-ahead" } };

  /** a store that holds the Errand's log as the text given, with as many open conflicts as a case gives it, or refuses to read it */
  function storeWith(log: string | null | StoreRefusal, conflicts = 0): Store {
    const { store } = createReviewHarness();
    store.read = async () => {
      if (log === null) return { status: "refused", refusal: { code: "not-found", class: "recoverable", reference, condition: "No log.", remedy: { text: "Write one." } } };
      if (typeof log !== "string") return { status: "refused", refusal: log };
      return { status: "ok", result: StoreRecordSchema.parse({ reference, content: log, version: "log-v1", formatVersion: 1, placement: { kind: "active" },
        conflicts: Array.from({ length: conflicts }, (_, index) => recordReferences["work-item/conflict-record"](workItem, String(index).repeat(64))) }) };
    };
    return store;
  }

  /** ask for the merge in a checkout whose clone has an ID, with a Git and a host that answer nothing but the identity */
  async function mergeGivenAhead(store: Store, { git = identified, wrapped = false }: { git?: Record<string, string>; wrapped?: boolean } = {}) {
    const cwd = await makeTempRoot("arc-merge-act-"), id = machineIdPath(join(cwd, ".git"), "test-user"), exec = checkout(git);
    onTestFinished(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(dirname(id), { recursive: true });
    await writeFile(id, CLONE);
    const reads = wrapped ? new ReviewCheckoutReads(cwd, exec, { store }) : undefined;
    return createErrandMergeActReads({ cwd, exec, store: reads?.store ?? store, reads, projectId: async () => "project" },
      { run: async args => { throw new Error(`Unexpected GitHub request: ${args.join(" ")}`); } }).mergeGivenAhead(draft, workItem);
  }

  it("is the merge command's own request, whole, where the approval stands", async () => {
    const given = await mergeGivenAhead(storeWith(standing));
    expect(given).toEqual(merge);
    expect(GivenAheadMergeRequestSchema.parse(given?.stdin)).toEqual(given?.stdin);
  });

  it.each([
    { name: "an entry this build does not know", log: `${standing}\n${unknown}` },
    { name: "a malformed entry", log: `${standing}\n${malformed}` },
    { name: "an open conflict", log: standing, conflicts: 1 },
    { name: "no entry for an ending the approval lists", log: errandLog([WORD, word]) },
  ])("is the same where the log has $name, and the approval may still stand", async ({ log, conflicts }) => {
    expect(await mergeGivenAhead(storeWith(log, conflicts))).toEqual(merge);
  });

  it.each([
    { name: "the Errand has no log", log: null },
    { name: "the log is empty", log: "" },
    { name: "the log holds endings alone", log: errandLog([ENDING, ending]) },
    { name: "another clone wrote the approval", log: errandLog([ENDING, ending], [WORD, { ...word, clone: OTHER_CLONE }]) },
    { name: "another clone wrote an ending", log: errandLog([ENDING, { ...ending, clone: OTHER_CLONE }], [WORD, word]) },
    { name: "the person was asked since", log: errandLog([ENDING, ending], [WORD, word], [LATER, ending]) },
    { name: "the approval is for another head", log: errandLog([ENDING, ending], [WORD, { ...word, head: commitOf("9") }]) },
    { name: "the approval is for another branch", log: errandLog([ENDING, ending], [WORD, { ...word, branch: "chore/other" }]) },
    { name: "the approval is for another base branch", log: errandLog([ENDING, ending], [WORD, { ...word, base: "release" }]) },
    { name: "an unknown entry stands beside an approval for another head",
      log: `${errandLog([ENDING, ending], [WORD, { ...word, head: commitOf("9") }])}\n${unknown}` },
    { name: "a comment could hide an entry, so none of the log can be read", log: `<!-- -->\n${standing}` },
  ])("is not there where $name", async ({ log }) => {
    expect(await mergeGivenAhead(storeWith(log))).toBeNull();
  });

  const gone: StoreRefusal = { code: "state-unresolvable", class: "recoverable", condition: "The item's history is missing.",
    historyRefs: [`refs/arc/history/work/${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}`], remedy: { text: "Pull it." } };

  it("is not there where the log can't be read, which fails nothing", async () => {
    expect(await mergeGivenAhead(storeWith(gone))).toBeNull();
    const throwing = storeWith(standing);
    throwing.read = async () => { throw new Error("Git failed."); };
    expect(await mergeGivenAhead(throwing)).toBeNull();
    expect(await mergeGivenAhead(storeWith(standing), { git: {} })).toBeNull();
  });

  it("is looked for without a pull, which the command's own store would make for an ended item's history", async () => {
    const store = storeWith(gone);
    let pulls = 0;
    store.pull = async () => { pulls += 1; throw new Error("Nothing here may pull."); };
    expect(await mergeGivenAhead(store, { wrapped: true })).toBeNull();
    expect(pulls).toBe(0);
  });
});

describe("the act's text", () => {
  const ask = { state: "act-ready", nextAction: "request-approval" };

  it("shows the host's verdict, and a note only where there is one", () => {
    expect(readCommandResult({ ...ask, verdict: "allowed" }, errandMergeActFacts).text.split("\n")).toEqual(
      ["act-ready", "Host verdict: allowed", "Next: request-approval"]);
    expect(readCommandResult({ ...ask, verdict: "allowed", note: "This head's checks have not reported." }, errandMergeActFacts).text)
      .toContain("Host verdict: allowed\nNote: This head's checks have not reported.\n");
  });

  it("offers the release as a choice with its whole command", () => {
    const release = { argv: ["arc", "merge", "lock", "release", "-"], stdin: { schemaVersion: 1 }, choiceCondition: "If the approver directs it." };
    expect(readCommandResult({ state: "merge-not-ready", nextAction: "stop", detail: "A review is required.", verdict: "held", release },
      errandMergeActFacts)).toEqual({ stream: "stderr", text: ["merge-not-ready: A review is required.", "Host verdict: held",
      "Choice: If the approver directs it.", "Release: printf '%s\\n' '{\"schemaVersion\":1}' | arc merge lock release -", "Next: stop"].join("\n") });
  });

  it("adds nothing to a result that carries none of them", () => {
    expect(errandMergeActFacts({ state: "ready" })).toEqual([]);
  });
});
