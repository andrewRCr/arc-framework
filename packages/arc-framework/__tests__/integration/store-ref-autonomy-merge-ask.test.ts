/** the ask for a run's merge, in a real store with review's own records: which answers of review reach it, what it shows of the run, and what it refuses to ask about */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { creditedAt, readyMerge } from "../fixtures/autonomy-boundary.js";
import { answerTo, ENTRIES } from "../fixtures/autonomy-log.js";
import { runErrand, watchBatches, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { acceptRisk, MERGE_ASK_MS, nameProject, recordLook, settleFindings } from "../helpers/store/review-run.js";
import { configure, errandRecord } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { answerOnRun } from "../../src/lib/autonomy/answer.js";
import { askBoundary, type Boundary, type BoundaryAnswer, type BoundaryAnswered } from "../../src/lib/autonomy/boundary.js";
import { AutonomyBoundaryRequestSchema } from "../../src/lib/autonomy/boundary-request.js";
import { RecordReferenceSchema } from "../../src/lib/store/index.js";

const [RIDING, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const, END = "0000000f";
const ask = (errand: RunErrand, client: Client, request: object = {}, { boundary = "merge", ...changes }: { boundary?: Boundary } & NonNullable<Parameters<RunErrand["input"]>[1]> = {}): Promise<BoundaryAnswer> =>
  askBoundary(errand.input(client, changes), boundary, AutonomyBoundaryRequestSchema.parse({ schemaVersion: 1, ...request }));
function told(answer: BoundaryAnswer): BoundaryAnswered {
  if (answer.outcome !== "answered") throw new Error(`The boundary gave no answer: ${JSON.stringify(answer)}`);
  return answer;
}
const as = ["-c", "user.name=a", "-c", "user.email=a@example.com"];
const headOf = async ({ exec }: Client, ref = "HEAD"): Promise<string> => (await exec("git", ["rev-parse", ref])).stdout.trim();
async function commitFile(client: Client, name: string, text = name): Promise<string> {
  await writeFile(join(client.root, name), `${text}\n`);
  await client.exec("git", ["add", name]);
  await client.exec("git", [...as, "commit", "-q", "-m", `fix: write ${name}`]);
  return headOf(client);
}
const answer = async (errand: RunErrand, client: Client, entry: string | null | undefined, choice: string, words = "Yes.") =>
  answerOnRun(errand.input(client), { entry: entry ?? "", choice, words, changedDirection: false, surprise: null, completePass: null });
/** open another Errand on a branch of its own, with no checkout yet */
async function openOther(client: Client): Promise<string> {
  const branch = "chore/sort-exports", reference = RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: "sort-exports" } });
  success(await client.store.write({ action: "put", reference, content: errandRecord("Sort the exports.", { slug: "sort-exports", claimId: "cd".repeat(16), branch }), provenance: { verb: "user", lifecycleAction: "save" }, expected: null,
    placement: { kind: "active" }, links: { branches: [{ repository: await nameProject(client), ref: branch, linkedAs: "created", excluded: [] }] } }));
  return branch;
}
const short = (commit: string): string => `\`${commit.slice(0, 12)}\``;

/** a run with one commit on its branch, and the act-ready result of its merge. who reviews it is as given */
async function runToMerge({ sources = ["delegated-agent"] }: { sources?: readonly string[] } = {}) {
  const errand = await runErrand(), { h: { a } } = errand;
  await nameProject(a);
  await configure(a.root, { "review.standard_sources": `[${sources.join(", ")}]` });
  const grant = await errand.give(a), head = await commitFile(a, "one.txt");
  return { errand, a, head, grant, result: readyMerge(head, { sources }) };
}

describe("the merge ask of a run", { timeout: MERGE_ASK_MS }, () => {
  it.each([["nothing riding", false], ["a decision riding", true]] as const)("is reached by each answer of review that lets a merge go ahead, and says which, with %s", async (_what, riding) => {
    const SETTLED = "**It is settled** at this head", RISK = "**You accepted its risk,**", OFF = "**Review is switched off in this project.**";
    const cases: readonly (readonly [says: string, not: readonly string[], sources: readonly string[], prepare: (errand: RunErrand, a: Client) => Promise<unknown>])[] = [
      [SETTLED, [RISK, OFF], ["delegated-agent"], recordLook], [RISK, [SETTLED, OFF], ["delegated-agent"], (_errand, a) => acceptRisk(a)],
      [`${OFF} So no review counts for this head`, [SETTLED, RISK], [], async () => Promise.resolve()], [`${OFF} One look from before still counts for this head`, [SETTLED, RISK, "no review counts"], [], recordLook]];
    for (const [says, not, sources, prepare] of cases) {
      const { errand, a, grant, head, result } = await runToMerge({ sources });
      if (sources.length === 0) await errand.give(a, { ...grant, generation: "00000002", coordinates: { ...grant.coordinates, reviewSources: [] } });
      await prepare(errand, a);
      if (riding) await errand.add(a, RIDING, { ...ENTRIES.provisional, commit: head });
      const stop = told(await ask(errand, a, { result }));
      expect(stop).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ type: "stop", kind: "merge" }], next: { command: null } });
      expect(stop.report).toContain(says);
      for (const words of not) expect(stop.report).not.toContain(words);
      expect(stop.report.includes("**To confirm or reverse**")).toBe(riding);
      expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ type: "stop", kind: "merge", boundary: "merge", head, decision: riding, request: { repository: "example/project", pullRequest: 42, base: "main", head, method: "merge" } });
    }
  });
  it("is not reached before review has settled, whatever the result says of it, and names what review needs", async () => {
    const { errand, a, head } = await runToMerge(), before = await errand.stored(a);
    // the session's result claims a settled review, and an obligation that exempts the change
    const claimed = readyMerge(head, { closure: creditedAt(head) }), terms = claimed.reviewTerms as { standardReview: object };
    const result = { ...claimed, reviewTerms: { ...terms, standardReview: { ...terms.standardReview, obligation: "exempt" } } };
    expect(await ask(errand, a, { result })).toMatchObject({ outcome: "refused", reason: "review-open", condition: expect.stringContaining("has not settled at this head"),
      remedy: { text: expect.stringContaining("arc review local prepare"), argv: ["arc", "review", "resolve", "-", "--json"] } });
    const look = await recordLook(errand, a, { findings: ["one.txt:1", "one.txt:2"] });
    expect(await ask(errand, a, { result })).toMatchObject({ reason: "review-open", remedy: { text: expect.stringContaining("arc review respond") } });
    expect(await errand.stored(a)).toEqual(before);
    await settleFindings(errand, a, look, "reject");
    expect(told(await ask(errand, a, { result })).report).toContain(`- Pass 1 by \`delegated-agent\` at ${short(head)}, complete: 2 findings.\n  - Rejected: \`one.txt:1\`\n  - Rejected: \`one.txt:2\`\n- **It is settled**`);
  });
  it("lists the whole run from where it started, past a stop that was answered, with the commits from before it", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await commitFile(a, "before.txt");
    await errand.give(a, { spanStart: await headOf(a) });
    const first = await commitFile(a, "one.txt");
    await errand.add(a, RIDING, { ...ENTRIES.gate, head: first });
    await errand.add(a, SECOND, answerTo(RIDING, "go-on", "Carry on."));
    const head = await commitFile(a, "two.txt");
    await recordLook(errand, a);
    const { report } = told(await ask(errand, a, { result: readyMerge(head) }));
    expect(report).toMatch(/\*\*Range:\*\* 2 commits after `[0-9a-f]{12}`, where the run started[\s\S]*`fix: write one\.txt`[\s\S]*`fix: write two\.txt`/u);
    expect(report).toContain("The merge also takes 1 commit of this change from before the run started.");
    expect(report).toContain(`- Stop at ${short(first)}: \`Publication waits for a person.\` Your answer, go-on: \`Carry on.\``);
  });
  it("names each base merge with the overlap it met, and puts work in flight that can't be read before the account of the run", async () => {
    const { errand, a, head: before } = await runToMerge();
    /** land one commit on the base as this clone knows it, and bring it into the branch */
    const bringBase = async (name: string) => {
      const branchHead = await headOf(a);
      await a.exec("git", ["checkout", "-q", "-B", "elsewhere", "origin/main"]);
      const baseCommit = await commitFile(a, name);
      await a.exec("git", ["update-ref", "refs/remotes/origin/main", baseCommit]);
      await a.exec("git", ["checkout", "-q", "chore/tidy-imports"]);
      await a.exec("git", [...as, "merge", "-q", "--no-ff", "-m", "merge the base", baseCommit]);
      return { baseCommit, head: branchHead };
    };
    const met = await bringBase("base-one.txt"), unlogged = await bringBase("base-two.txt"), head = await headOf(a);
    await errand.add(a, RIDING, { ...ENTRIES.baseMerge, target: met, movement: "overlapping" });
    await recordLook(errand, a);
    await openOther(a);
    const { report } = told(await ask(errand, a, { result: readyMerge(head) }));
    expect(met.head).toBe(before);
    expect(report).toContain(`**Merged into the branch**\n\n- ${short(met.baseCommit)} into ${short(met.head)}. It changed paths that this change touches too.\n- ${short(unlogged.baseCommit)} into ${short(unlogged.head)}. No entry of the run says what it met.\n\n`);
    expect(report).toMatch(/\*\*Other work in flight could not all be read,\*\*[^\n]*\n\n- `[^\n]*sort-exports[^\n]*`[\s\S]*\*\*Range:\*\*/u);
  });
  it("reads other work in its own checkout, and says so where that one can't be read", async () => {
    const { errand, a, result } = await runToMerge(), branch = await openOther(a), checkout = join(a.root, ".git", "other-checkout");
    await a.exec("git", ["worktree", "add", "-q", "-b", branch, checkout, "origin/main"]);
    await recordLook(errand, a);
    const GAP = "**Other work in flight could not all be read,**", index = (await a.exec("git", ["-C", checkout, "rev-parse", "--path-format=absolute", "--git-path", "index"])).stdout.trim();
    await writeFile(index, "no index");
    const { report } = told(await ask(errand, a, { result }));
    expect(report).toContain(GAP);
    expect(report).toMatch(/- `[^\n]*sort-exports[^\n]*`/u);
  });
  it("gives what was found with its route and routes nothing, and says what came of a reversed decision once there is something to say", async () => {
    const { errand, a, head, result } = await runToMerge();
    await errand.add(a, RIDING, { ...ENTRIES.provisional, commit: head });
    await errand.add(a, SECOND, ENTRIES.concern);
    await recordLook(errand, a);
    const wrote = watchBatches(a.store), stop = told(await ask(errand, a, { result }));
    expect(stop.report).toContain("A route is taken only once a person agrees to it.\n\n- **The linter reads each file twice.** Proposed route: the project inbox");
    expect(wrote()).toEqual([["work-item/autonomy-log"]]);
    await answer(errand, a, RIDING, "reverse", "By length.");
    expect(told(await ask(errand, a, { result })).report).toContain("**Reversed**\n\n- **The order of groups was open.** Chosen: By path. The answer: By length. Nothing has been done about it yet.");
    await errand.add(a, THIRD, { ...ENTRIES.reversalMade, reverses: RIDING });
    expect(told(await ask(errand, a, { result })).report).toContain("The answer: By length. Done: Ordered groups by length.");
  });
  it("is not put for a merge that a correction still has to come before", async () => {
    const { errand, a, head, result } = await runToMerge();
    await recordLook(errand, a);
    await errand.add(a, RIDING, { ...ENTRIES.provisional, commit: head });
    await errand.add(a, SECOND, answerTo(RIDING, "reverse"));
    expect(told(await ask(errand, a, { result }))).toMatchObject({ state: "stop", report: "", stop: { entry: null, kind: "correction-owed" }, written: [] });
  });
  it("is the same for a run that has ended", async () => {
    const { errand, a, head, grant, result } = await runToMerge();
    await errand.add(a, RIDING, { ...ENTRIES.provisional, commit: head });
    await errand.add(a, END, { ...ENTRIES.ended, grant: grant.id });
    expect(await ask(errand, a, { result })).toMatchObject({ outcome: "refused", reason: "review-open" });
    await recordLook(errand, a);
    const stop = told(await ask(errand, a, { result }));
    expect(stop).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ kind: "merge" }] });
    expect(stop.report).toMatch(/^\*\*task autonomy[\s\S]*\*\*To confirm or reverse\*\*[\s\S]*\*\*It is settled\*\* at this head/u);
  });
});

describe("a merge ask put again", { timeout: MERGE_ASK_MS }, () => {
  it("is the same ask, says what it can't know without a result, and reads review as it stands by then", async () => {
    const { errand, a, head, result } = await runToMerge();
    await recordLook(errand, a);
    const stop = told(await ask(errand, a, { result, changed: "- Imports are sorted." })), again = told(await ask(errand, a, { result, changed: "- Imports are sorted." }));
    expect(stop.report).toContain("**What changed, in the session's words**\n\n- Imports are sorted.\n\n");
    // what the session says of its checks is a claim, and the host's answer stands in the ask in its place
    const checked = told(await ask(errand, a, { result, checks: [{ name: "unit", result: "passed" }] }));
    expect(checked.report).not.toMatch(/unit|Checks/u);
    expect(checked.next.text).toContain("The checks you gave are not in the report");
    expect(again).toMatchObject({ stop: stop.stop, report: stop.report, written: [] });
    expect(told(await ask(errand, a, {}, { boundary: "commit" })).report).toContain("The host's answer: not known to this call");
    // a commit made past the ask leaves it about another head, which nobody has reviewed
    const moved = await commitFile(a, "two.txt"), late = told(await ask(errand, a, { result: readyMerge(moved) }));
    expect(late.stop).toEqual(stop.stop);
    expect(late.report).toMatch(/\*\*It is open again at this head\.\*\*[\s\S]*Do you approve merging change request #42 at `[0-9a-f]{12}`[\s\S]*The branch has moved on since this was first asked/u);
    expect(late.report).toContain(`- Head: \`${head}\``);
  });
});

describe("the request a merge ask is about", { timeout: MERGE_ASK_MS }, () => {
  it("is refused where the result and this checkout differ on it, naming each difference", async () => {
    const { errand, a, head, result } = await runToMerge();
    await recordLook(errand, a);
    const before = await errand.stored(a), { stdin } = result.continuation as { stdin: { identity: object; approvedTarget: object } };
    const other = (changes: object, argv = result.continuation.argv as string[]) => ({ ...result, continuation: { ...result.continuation as object, argv, stdin: { ...stdin, ...changes } } });
    const cases: readonly (readonly [name: string, result: object])[] = [
      ["the Errand is `sort-exports` in the result and `tidy-imports` here", other({ identity: { ...stdin.identity, slug: "sort-exports", generation: `errand-v1/sort-exports/${"ab".repeat(16)}` } }, ["arc", "errand", "merge", "sort-exports", "-", "--json"])],
      ["the repository is `example/other` in the result and `example/project` here", other({ approvedTarget: { ...stdin.approvedTarget, repository: "example/other" } })],
      ["the base branch is `develop` in the result and `main` here", other({ approvedTarget: { ...stdin.approvedTarget, baseRef: "develop" } })],
      ["its branch is `chore/other` in the result and `chore/tidy-imports` here", other({ identity: { ...stdin.identity, branch: "chore/other" }, approvedTarget: { ...stdin.approvedTarget, headRef: "chore/other" } })],
      ["the command is `arc errand merge tidy-imports - --yes`", other({}, ["arc", "errand", "merge", "tidy-imports", "-", "--yes"])],
    ];
    for (const [words, given] of cases) expect(await ask(errand, a, { result: given })).toMatchObject({ outcome: "refused", reason: "result-differs", condition: expect.stringContaining(words), remedy: { argv: ["arc", "review", "resolve", "-", "--json"] } });
    expect(await ask(errand, a, { result: readyMerge(head, { method: "squash" }) })).toMatchObject({ reason: "result-differs", condition: expect.stringContaining("the merge method is `squash` in the result and `merge` here"),
      remedy: { argv: expect.arrayContaining(["merge-method", "resolve", "--base", "main"]) } });
    expect(await errand.stored(a)).toEqual(before);
    // the host's own letter case of a repository is no difference
    expect(told(await ask(errand, a, { result: other({ approvedTarget: { ...stdin.approvedTarget, repository: "Example/Project" } }) }))).toMatchObject({ stop: { kind: "merge" } });
  });
  it("is read as a command of a granted run prints it, with the generation on it", async () => {
    const { errand, a, grant, result } = await runToMerge();
    await recordLook(errand, a);
    expect(told(await ask(errand, a, { result: { ...result, autonomyGeneration: grant.generation } }))).toMatchObject({ stop: { kind: "merge" } });
  });
  it("is asked about with no call to the host, no fetch and no write but the stop", async () => {
    const { errand, a, result } = await runToMerge(), ran: string[] = [];
    await recordLook(errand, a);
    const exec: Client["exec"] = vi.fn((command, args, options) => { ran.push([command, ...args].join(" ")); return a.exec(command, args, options); }), wrote = watchBatches(a.store);
    told(await ask(errand, a, { result }, { exec }));
    expect(ran.filter(line => !line.startsWith("git ") || /^git (?:fetch|ls-remote|push|pull)\b/u.test(line))).toEqual([]);
    expect(wrote()).toEqual([["work-item/autonomy-log"]]);
  });
});
