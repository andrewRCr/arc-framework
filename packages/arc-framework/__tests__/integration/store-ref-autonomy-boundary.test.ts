/** what a session is told at each boundary of a run, in real clones: what it may do next, what the person is asked, and what is logged */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCEPTED, readyMerge, readyPush } from "../fixtures/autonomy-boundary.js";
import { answerTo, ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { acceptRisk, MERGE_ASK_MS, recordLook } from "../helpers/store/review-run.js";
import { BOUNDARIES_MS, GIVEN, hearing, runErrand, watchBatches, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { CLONE_IDS, configure, newerBuild, newerGrant, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { answerOnRun } from "../../src/lib/autonomy/answer.js";
import { askBoundary, type Boundary, type BoundaryAnswer, type BoundaryAnswered } from "../../src/lib/autonomy/boundary.js";
import { AutonomyBoundaryRequestSchema } from "../../src/lib/autonomy/boundary-request.js";
import { endErrandGrant } from "../../src/lib/autonomy/end.js";
import { noteOnRun } from "../../src/lib/autonomy/note.js";
import { AutonomyNoteRequestSchema } from "../../src/lib/autonomy/note-request.js";
import { withGeneration } from "../../src/scripts/review-gate/core/run-fields.js";

const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const, END = "0000000f";
type Changes = Parameters<RunErrand["input"]>[1];
const ask = (errand: RunErrand, client: Client, boundary: Boundary, request: object = {}, changes?: Changes): Promise<BoundaryAnswer> =>
  askBoundary(errand.input(client, changes), boundary, AutonomyBoundaryRequestSchema.parse({ schemaVersion: 1, ...request }));
function told(answer: BoundaryAnswer): BoundaryAnswered {
  if (answer.outcome !== "answered") throw new Error(`The boundary gave no answer: ${JSON.stringify(answer)}`);
  return answer;
}
const answer = async (errand: RunErrand, client: Client, { stop }: BoundaryAnswered, choice: string, changes?: Changes) =>
  answerOnRun(errand.input(client, changes), { entry: stop?.entry ?? "", choice, words: "Yes.", changedDirection: false, surprise: null, completePass: null });
const set = ({ exec }: Client, key: string, value: string) => exec("git", ["config", key, value]);
const release = async (client: Client): Promise<void> => { await set(client, "arc.commitInterlock", "on-task-approval"); await set(client, "arc.pushInterlock", "on-workflow"); };
const headOf = async ({ exec }: Client): Promise<string> => (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
/** commit one file, and give the head that leaves */
async function commitFile(client: Client, name: string): Promise<string> {
  await writeFile(join(client.root, name), `${name}\n`);
  await client.exec("git", ["add", name]);
  await client.exec("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "commit", "-q", "-m", name]);
  return headOf(client);
}
const commandsFor = (id: string | null | undefined, ...choices: string[]) => choices.map(choice => ({ choice, command: ["arc", "autonomy", "answer", id, choice, "--words", "-"] }));
/** end the run that `give` gave */
const end = (errand: RunErrand, client: Client, id = END) => errand.entriesOf(client).then(([given]) => errand.add(client, id, { ...ENTRIES.ended, grant: given?.type === "change" ? given.grant : "" }));

describe("a stop that has no answer", { timeout: BOUNDARIES_MS }, () => {
  it("comes back as it was logged, from any boundary and in another session, and writes nothing", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const first = told(await ask(errand, a, "commit")), before = await errand.stored(a), wrote = watchBatches(a.store);
    for (const boundary of ["commit", "publish", "merge"] as const) {
      const again = told(await ask(errand, a, boundary));
      expect(again).toMatchObject({ state: "stop", stop: first.stop, written: [], next: { command: null, generation: null, waiting: first.next.waiting } });
      expect(again.report).toBe(first.report);
      expect(first.next.text.startsWith(again.next.text)).toBe(true);
    }
    expect(await errand.stored(a)).toEqual(before);
    expect(wrote()).toEqual([]);
  });
  it("is one of two that are asked one after the other", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, SECOND, { ...ENTRIES.gate, reason: "The second." });
    await errand.add(a, FIRST, { ...ENTRIES.design, reason: "The first." });
    const one = told(await ask(errand, a, "commit"));
    expect(one).toMatchObject({ stop: { entry: FIRST }, next: { text: expect.stringContaining("the log keeps its reason alone"), waiting: [{ entry: FIRST }] } });
    expect(one.report).toContain("**What stopped the run:** The first.");
    expect(one.report).toContain("**Also waiting for your answer**\n\n- **Stopped:** The second.");
    await answer(errand, a, one, "go-on");
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ stop: { entry: SECOND }, next: { waiting: [{ entry: SECOND }] } });
  });
  it("is a break-out where the level had no say in it, with what was recommended", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, { ...ENTRIES.overlap, boundary: null });
    const broke = told(await ask(errand, a, "publish"));
    expect(broke).toMatchObject({ state: "break-out", stop: { entry: FIRST, kind: "break-out" }, next: { waiting: [{ answers: commandsFor(FIRST, "go-on", "end") }] } });
    expect(broke.report).toContain("**Recommended:** Wait for the other change to land.");
  });
  it("comes back in another clone too, which says where its answer can be given", { timeout: TWO_CLONES_MS }, async () => {
    const errand = await runErrand(), { h: { a, b } } = errand;
    await errand.give(a);
    const first = told(await ask(errand, a, "commit"));
    await errand.sync();
    const there = told(await ask(errand, b, "commit"));
    expect(there).toMatchObject({ state: "stop", stop: first.stop, written: [], next: { text: expect.stringContaining(`it runs in the clone ${CLONE_IDS[0]}`) } });
    expect(await answer(errand, b, there, "approve")).toMatchObject({ outcome: "refused", reason: "other-clone" });
  });
});

describe("a log entry that this build does not know", { timeout: BOUNDARIES_MS }, () => {
  it("stops with the update and logs nothing, while a note, an answer and an end still write", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.gate);
    await put(newerBuild(a), errand.log, `${await errand.text(a) ?? ""}\n${strangeEntry(THIRD, "{\"type\":\"merge-word\"}")}`);
    const before = await errand.stored(a);
    for (const boundary of ["commit", "publish", "merge"] as const) {
      const stop = told(await ask(errand, a, boundary));
      expect(stop).toMatchObject({ state: "stop", stop: { entry: null, kind: "unread-log", reason: expect.stringContaining(THIRD) }, next: { command: null, waiting: [], generation: null }, written: [] });
      expect(stop.report).toMatch(/The run waits for an update of ARC\.[\s\S]*update this checkout's ARC CLI[\s\S]*No answer is asked of you\.$/u);
    }
    expect(await errand.stored(a)).toEqual(before);
    expect(await noteOnRun(errand.input(a), AutonomyNoteRequestSchema.parse({ schemaVersion: 1, kind: "stall", text: "The host is down." }))).toMatchObject({ outcome: "noted" });
    expect(await answerOnRun(errand.input(a), { entry: FIRST, choice: "go-on", words: "Go on.", changedDirection: false, surprise: null, completePass: null })).toMatchObject({ outcome: "answered" });
    expect(await endErrandGrant(errand.input(a))).toMatchObject({ outcome: "ended" });
  });
});

describe("a grant that releases nothing", { timeout: BOUNDARIES_MS }, () => {
  it("is suspended in one write with its stop, which offers to go on or to end", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await release(a);
    const { id } = await errand.give(a);
    await configure(a.root, { "review.standard_sources": "[codex-pr]" });
    const wrote = watchBatches(a.store), stop = told(await ask(errand, a, "commit")), entry = stop.stop?.entry;
    expect(stop).toMatchObject({ state: "stop", stop: { kind: "suspension", reason: "The grant is suspended, since this changed after it was given: who reviews it." }, next: { command: null, generation: null, waiting: [{ entry, answers: commandsFor(entry, "resume", "end") }] } });
    expect((await errand.entriesOf(a)).slice(1)).toEqual([
      expect.objectContaining({ type: "change", kind: "suspended", grant: id, verb: "arc autonomy boundary commit", coordinates: ["review-sources"] }),
      expect.objectContaining({ type: "stop", kind: "suspension", id: entry, boundary: "commit", head: errand.head, imposedBy: "arc", decision: true })]);
    expect(stop.written).toMatchObject([{ type: "change", kind: "suspended" }, { type: "stop", kind: "suspension", id: entry }]);
    expect(wrote()).toEqual([["work-item/autonomy-log"]]);
    expect(stop.report).toContain("Shall the run go on? It can, under the same grant, once what changed is put back: who reviews it. Or approve the run as things are now");
    // once it is put back, the same stop says so, and its answer lets the run go on
    await configure(a.root);
    const back = told(await ask(errand, a, "commit"));
    expect(back).toMatchObject({ stop: { entry }, written: [] });
    expect(back.report).toContain("Everything it was approved for is as it was");
    expect(await answer(errand, a, back, "resume")).toMatchObject({ outcome: "answered" });
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue" });
  });
  it("says what only the host showed where that suspended it, and that the run looks there again", async () => {
    const errand = await runErrand(), { h: { a } } = errand, { id } = await errand.give(a), reason = "Pull request #7 is from a fork.";
    await errand.add(a, FIRST, { ...ENTRIES.suspended, grant: id, coordinates: ["publication"], reason });
    const stop = told(await ask(errand, a, "publish"));
    expect(stop).toMatchObject({ state: "stop", stop: { kind: "suspension", reason: `The grant was suspended, and nobody has let the run go on since. ${reason}` }, written: [{ type: "stop" }] });
    for (const part of [reason, "as far as this clone can see. Only the host shows a change request, and the run looks there again before it publishes.", "end the run and approve a new one"]) expect(stop.report).toContain(part);
    expect(await answer(errand, a, stop, "resume")).toMatchObject({ outcome: "answered" });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force" });
  });
  it("is not suspended twice for a change that the log holds already, and a person's own setting is named as theirs", async () => {
    const errand = await runErrand(), { h: { a } } = errand, { id } = await errand.give(a);
    await errand.add(a, FIRST, { ...ENTRIES.suspended, grant: id, coordinates: ["ceiling"] });
    await configure(a.root, { "autonomy.ceiling": "task" });
    expect(told(await ask(errand, a, "publish")).written).toMatchObject([{ type: "stop", kind: "suspension" }]);
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ boundary: "publish", imposedBy: "setting" });
  });
  it("is in conflict where two versions stand, and asks for a new approval", { timeout: TWO_CLONES_MS }, async () => {
    const errand = await runErrand(), { h: { a, b }, grant } = errand;
    await errand.give(a);
    await errand.sync();
    for (const [client, passCeiling] of [[a, 5], [b, 6]] as const) await put(client.store, grant, JSON.stringify({ ...errand.grantOf(), passCeiling }));
    await errand.sync();
    const stop = told(await ask(errand, a, "commit")), entry = stop.stop?.entry;
    expect(stop).toMatchObject({ state: "stop", stop: { kind: "suspension", reason: expect.stringContaining("Two versions") }, written: [{ type: "stop", kind: "suspension" }], next: { waiting: [{ answers: commandsFor(entry, "resume", "end") }] } });
    expect(stop.report).toContain("it takes a new approval");
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ stop: { entry }, written: [] });
  });
  it("is one this build can't read, which stops with the update or an end and logs nothing", async () => {
    const errand = await runErrand(), { h: { a }, grant } = errand;
    await errand.give(a);
    await put(newerBuild(a), grant, newerGrant(7));
    const before = await errand.stored(a), stop = told(await ask(errand, a, "commit"));
    expect(stop).toMatchObject({ state: "stop", stop: { entry: null, kind: "unread-grant" }, written: [], next: { command: null, waiting: [], text: expect.stringContaining("arc autonomy set task") } });
    expect(stop.report).toContain("Shall the run wait until ARC is updated here?");
    expect(await errand.stored(a)).toEqual(before);
  });
  it("runs in another clone, which this one is told to bring it from, and no stop is logged here for what differs here", { timeout: TWO_CLONES_MS }, async () => {
    const errand = await runErrand(), { h: { a, b } } = errand;
    await errand.give(a);
    await errand.sync();
    const before = await errand.stored(b);
    for (const sources of ["[delegated-agent]", "[codex-pr]"]) {
      await configure(b.root, { "review.standard_sources": sources });
      expect(await ask(errand, b, "commit")).toMatchObject({ outcome: "refused", reason: "other-clone", remedy: { text: expect.stringMatching(/run here in this order:\n1\. git [^\n]*\n2\. arc autonomy set merge-ready --move$/u) } });
    }
    expect(await errand.stored(b)).toEqual(before);
  });
});

describe("the commit boundary", { timeout: BOUNDARIES_MS }, () => {
  it("releases a commit with its command and the generation read, logs the act first, and has nothing for the person", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await release(a);
    await errand.give(a);
    const go = told(await ask(errand, a, "commit")), [, act] = await errand.entriesOf(a);
    expect(go).toMatchObject({ state: "continue", stop: null, report: "", next: { command: { argv: ["git", "commit"] }, generation: GIVEN, waiting: [] }, written: [{ id: act?.id, type: "act", kind: "commit" }] });
    expect(act).toMatchObject({ type: "act", kind: "commit", target: { parent: head }, namedBy: "arc autonomy boundary commit", generation: GIVEN });
  });
  it("names the release wrapper where the routing does", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await release(a);
    await set(a, "arc.releaseOptedIn", "true");
    await errand.give(a);
    expect(told(await ask(errand, a, "commit")).next.command).toEqual({ argv: ["arc", "release", "commit"] });
  });
  it.each<[what: string, value: string | null, imposedBy: string, reason: string]>([
    ["a setting someone chose", "manual", "setting", "arc.commitInterlock is manual, which holds this commit."], ["one that nobody chose", null, "arc", "arc.commitInterlock is not set, which holds this commit."],
  ])("holds a commit by %s, with a stop that is logged before it is asked", async (_what, value, imposedBy, reason) => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    if (value !== null) await set(a, "arc.commitInterlock", value);
    await errand.give(a);
    const stop = told(await ask(errand, a, "commit", { changed: "Sorted.", checks: [{ name: "unit", result: "passed" }] })), entry = stop.stop?.entry;
    expect((await errand.entriesOf(a)).slice(1)).toEqual([expect.objectContaining({ id: entry, type: "stop", kind: "progress", boundary: "commit", head, level: "merge-ready", imposedBy, reason, decision: false })]);
    expect(stop).toMatchObject({ state: "stop", stop: { kind: "progress", reason }, next: { command: null, generation: null, waiting: [{ entry, answers: commandsFor(entry, "approve", "end") }] }, written: [{ id: entry }] });
    expect(stop.report).toContain("**What changed**\n\nSorted.\n\n**Checks:** 1 passed (unit)");
  });
  it("releases the same commit once it is approved, while HEAD is where the stop showed it, and asks about the next", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    const stop = told(await ask(errand, a, "commit"));
    await answer(errand, a, stop, "approve");
    for (let call = 0; call < 2; call++) expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue", next: { command: { argv: ["git", "commit"] }, generation: GIVEN } });
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ type: "act", kind: "commit", target: { parent: head } });
    const next = await commitFile(a, "one.txt"), asked = told(await ask(errand, a, "commit"));
    expect(asked).toMatchObject({ state: "stop", stop: { kind: "progress" } });
    expect(asked.stop?.entry).not.toBe(stop.stop?.entry);
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ type: "stop", head: next });
  });
  it("reads the settings at each commit, so one changed between two holds the second alone", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await release(a);
    await errand.give(a);
    expect(told(await ask(errand, a, "commit")).state).toBe("continue");
    await commitFile(a, "one.txt");
    await set(a, "arc.commitInterlock", "manual");
    const held = told(await ask(errand, a, "commit"));
    expect(held).toMatchObject({ state: "stop", stop: { reason: expect.stringContaining("arc.commitInterlock is manual") } });
    await answer(errand, a, held, "approve");
    await commitFile(a, "two.txt");
    await set(a, "arc.commitInterlock", "on-workflow");
    expect(told(await ask(errand, a, "commit")).state).toBe("continue");
  });
  it("refuses a text with a fence left open, with what closes it, and writes nothing", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const before = await errand.stored(a);
    expect(await ask(errand, a, "commit", { changed: "````text\na" })).toMatchObject({ outcome: "refused", reason: "open-text", remedy: { text: expect.stringContaining("Close it with ```` on a line of its own") } });
    expect(await errand.stored(a)).toEqual(before);
  });
});

describe("a provisional decision whose files wait with the change", { timeout: BOUNDARIES_MS }, () => {
  let edits = 0;
  const edit = async ({ root }: Client, ...names: string[]): Promise<void> => { for (const name of names) await writeFile(join(root, name), `edit ${++edits}\n`); };
  const commitOnly = async (client: Client, ...names: string[]): Promise<string> => {
    await client.exec("git", ["add", "--", ...names]);
    await client.exec("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "commit", "-q", "-m", names.join(" "), "--", ...names]);
    return headOf(client);
  };
  /** a run with its commits held, and decisions in files that are not committed yet */
  async function deciding(decisions: Readonly<Record<string, [string, ...string[]]>>, ...others: string[]) {
    const errand = await runErrand(), { h: { a } } = errand;
    await configure(a.root);
    await commitOnly(a, ".");
    await errand.give(a);
    for (const [id, files] of Object.entries(decisions)) await errand.add(a, id, { ...ENTRIES.provisionalHeld, files });
    await edit(a, ...Object.values(decisions).flat(), ...others);
    const say = (entry: string, choice: string) => answerOnRun(errand.input(a), { entry, choice, words: "Yes.", changedDirection: false, surprise: null, completePass: null });
    const approve = async (): Promise<BoundaryAnswered> => {
      const stop = told(await ask(errand, a, "commit"));
      expect(stop).toMatchObject({ state: "stop", stop: { kind: "progress" } });
      expect(await say(stop.stop?.entry ?? "", "approve")).toMatchObject({ outcome: "answered" });
      return stop;
    };
    /** ask for the next commit, which has to be released, and give what its act names */
    const released = async (): Promise<{ parent: string; decision: string | undefined; text: string }> => {
      const go = told(await ask(errand, a, "commit")), act = (await errand.entriesOf(a)).at(-1);
      expect(go).toMatchObject({ state: "continue" });
      if (act?.type !== "act" || act.kind !== "commit") throw new Error("The commit has no act");
      return { parent: act.target.parent, decision: act.decision, text: go.next.text };
    };
    const held = async (): Promise<void> => { expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "stop", stop: { kind: "progress" } }); };
    return { errand, a, say, approve, released, held };
  }

  it("is committed on its own and then the change, both on one yes, and the commit after those is asked about", async () => {
    const { errand, a, say, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }, "rest.txt"), shown = await headOf(a), stop = await approve();
    expect(stop.report).toMatch(/\*\*To confirm or reverse\*\*[\s\S]*Files: `order\.txt` \(new\)[\s\S]*\*\*What stopped the run:\*\*[\s\S]*The provisional decision in `order\.txt` goes first, in a commit of its own once it is confirmed\. The rest follows in one more commit\./u);
    expect(stop.next.waiting).toMatchObject([{ entry: stop.stop?.entry }, { entry: FIRST, answers: commandsFor(FIRST, "confirm", "reverse") }]);
    await say(FIRST, "confirm");
    // asked again on the same head, it is still that commit that comes next
    for (let call = 0; call < 2; call++) expect(await released()).toMatchObject({ parent: shown, decision: FIRST, text: expect.stringContaining(`no others: "order.txt". Then ask this boundary again`) });
    const own = await commitOnly(a, "order.txt");
    expect(await released()).toMatchObject({ parent: own, decision: undefined });
    await commitOnly(a, "rest.txt");
    await edit(a, "next.txt");
    await held();
    expect((await errand.entriesOf(a)).filter(({ type }) => type === "stop")).toHaveLength(2);
  });
  it("is one of two that take a commit each, in the order the ask lists them", async () => {
    const { a, say, approve, released, held } = await deciding({ [SECOND]: ["names.txt"], [FIRST]: ["order.txt", "groups.txt"] }, "rest.txt"), { report } = await approve();
    expect(report).toContain("The provisional decisions go first, each in a commit of its own once it is confirmed (`order.txt`, `groups.txt`; then `names.txt`). The rest follows in one more commit.");
    for (const id of [SECOND, FIRST]) await say(id, "confirm");
    expect(await released()).toMatchObject({ decision: FIRST });
    await commitOnly(a, "order.txt", "groups.txt");
    expect(await released()).toMatchObject({ decision: SECOND });
    await commitOnly(a, "names.txt");
    expect(await released()).toMatchObject({ decision: undefined });
    await commitOnly(a, "rest.txt");
    await edit(a, "next.txt");
    await held();
  });
  it("is all there was, so its commit is the change's own and the next increment is asked about", async () => {
    const { a, say, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }), { report } = await approve();
    expect(report).toContain("A yes releases one commit");
    await say(FIRST, "confirm");
    expect(await released()).toMatchObject({ decision: undefined });
    await commitOnly(a, "order.txt");
    await edit(a, "next.txt");
    await held();
  });
  it.each<[string, string[]]>([["the change's own commit was the decision's", []], ["the change's own commit came after the decision's", ["rest.txt"]]])(
    "has its files changed again by every commit, and the next is asked about: %s", async (_what, others) => {
      const { a, say, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }, ...others);
      await approve();
      await say(FIRST, "confirm");
      await released();
      await commitOnly(a, "order.txt");
      if (others.length > 0) {
        await edit(a, "order.txt");
        expect(await released()).toMatchObject({ decision: undefined });
        await commitOnly(a, "order.txt");
      }
      await edit(a, "order.txt");
      await held();
    });
  it("is from an earlier increment and committed, so a later approval takes its files as any others", async () => {
    const { a, say, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }, "rest.txt");
    await approve();
    await say(FIRST, "confirm");
    for (const name of ["order.txt", "rest.txt"]) { await released(); await commitOnly(a, name); }
    await edit(a, "order.txt", "later.txt");
    expect((await approve()).report).toContain("A yes releases one commit");
    expect(await released()).toMatchObject({ decision: undefined });
    await commitOnly(a, "order.txt");
    await held();
  });
  it("is committed when the run ends, and the yes that covered the rest still does, for that one commit", async () => {
    const { errand, a, say, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }, "rest.txt");
    await approve();
    await say(FIRST, "confirm");
    await released();
    await commitOnly(a, "order.txt");
    await end(errand, a);
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue", next: { generation: null }, written: [] });
    await commitOnly(a, "rest.txt");
    await edit(a, "next.txt");
    await held();
  });
  it("waits at the change gate of a run that ended, where no act can name it, so one commit takes it with the rest", async () => {
    const { errand, a, say, approve, held } = await deciding({ [FIRST]: ["order.txt"] }, "rest.txt");
    await end(errand, a);
    expect((await approve()).report).toContain("A yes releases its commit on top of");
    await say(FIRST, "confirm");
    const go = told(await ask(errand, a, "commit"));
    expect(go).toMatchObject({ state: "continue", written: [] });
    expect(go.next.text).toMatch(/^The commit is released on top of [0-9a-f]{40}\. Run the command with your message file and its other arguments, then go on\.$/u);
    await commitOnly(a, "order.txt");
    await held();
  });
  it("is reversed, so it has no commit of its own and its files release nothing", async () => {
    const { a, say, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }, "rest.txt");
    await approve();
    await say(FIRST, "reverse");
    expect(await released()).toMatchObject({ decision: undefined });
    await commitOnly(a, "order.txt");
    await held();
  });
  it("has no answer in the log, so the session is told to log one or make the one commit", async () => {
    const { a, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }, "rest.txt");
    await approve();
    expect(await released()).toMatchObject({ decision: undefined, text: expect.stringContaining(`The log has no answer to the provisional decision ${FIRST} ("order.txt")`) });
    await commitOnly(a, "order.txt");
    await held();
  });
  it("has a commit that took in more than its files, which ends the approval", async () => {
    const { a, say, approve, released, held } = await deciding({ [FIRST]: ["order.txt"] }, "rest.txt", "more.txt");
    await approve();
    await say(FIRST, "confirm");
    expect(await released()).toMatchObject({ decision: FIRST });
    await commitOnly(a, "order.txt", "more.txt");
    await held();
  });
});

describe("the publish boundary", { timeout: BOUNDARIES_MS }, () => {
  it("releases the publication that review found ready, with its command and the generation read, and logs nothing itself", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, result = readyPush(head);
    await release(a);
    await errand.give(a);
    const before = await errand.stored(a);
    expect(told(await ask(errand, a, "publish", { result }))).toMatchObject({ state: "continue", stop: null, report: "", written: [], next: { command: { argv: result.continuation.argv, stdin: result.continuation.stdin }, generation: GIVEN } });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("takes a result as a run prints it, and hands on the generation that it read itself", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, bare = readyPush(head), printed = withGeneration(bare, "0a0b0c0d") as typeof bare;
    await release(a);
    const grant = await errand.give(a), command = { argv: bare.continuation.argv, stdin: bare.continuation.stdin };
    expect(printed).toMatchObject({ autonomyGeneration: "0a0b0c0d", continuation: { stdin: { autonomyGeneration: "0a0b0c0d" } } });
    expect(told(await ask(errand, a, "publish", { result: printed })).next).toMatchObject({ generation: GIVEN, command: { ...command, stdin: { ...command.stdin, autonomyGeneration: GIVEN } } });
    await errand.add(a, END, { ...ENTRIES.ended, grant: grant.id });
    await answer(errand, a, told(await ask(errand, a, "publish", { result: printed })), "approve");
    const { next } = told(await ask(errand, a, "publish", { result: printed }));
    expect([next.generation, next.command]).toEqual([null, command]);
  });
  it("holds it by the push setting with its own stop, and releases it once that is approved", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, result = readyPush(head);
    await errand.give(a);
    const stop = told(await ask(errand, a, "publish", { result }));
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ type: "stop", kind: "progress", boundary: "publish", head, imposedBy: "arc", reason: "arc.pushInterlock is not set, which holds this publication." });
    await answer(errand, a, stop, "approve");
    expect(told(await ask(errand, a, "publish", { result }))).toMatchObject({ state: "continue", next: { generation: GIVEN } });
  });
  it("refuses any other result with the command that gives one, and writes nothing", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    const before = await errand.stored(a);
    for (const request of [{}, { result: readyMerge(head) }]) expect(await ask(errand, a, "publish", request)).toMatchObject({ outcome: "refused", reason: "result-needed", remedy: { argv: ["arc", "review", "resolve", "-", "--json"] } });
    expect(await ask(errand, a, "publish", { result: readyPush("c".repeat(40)) })).toMatchObject({ outcome: "refused", reason: "result-for-another-head" });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("refuses an act that the grant does not hand over, which only a new run can", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await release(a);
    await errand.give(a, { acts: ["review"] });
    expect(await ask(errand, a, "publish", { result: readyPush(head) })).toMatchObject({ outcome: "refused", reason: "act-not-listed", remedy: { text: expect.stringContaining("arc autonomy set merge-ready") } });
  });
  it("asks the host nothing, and runs no command but Git", { timeout: MERGE_ASK_MS }, async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, ran: string[] = [];
    await release(a);
    await errand.give(a);
    await recordLook(errand, a);
    const exec: Client["exec"] = (command, args, options) => { ran.push([command, ...args].join(" ")); return a.exec(command, args, options); };
    for (const [boundary, result] of [["publish", readyPush(head)], ["merge", readyMerge(head)]] as const) told(await ask(errand, a, boundary, { result }, { exec }));
    expect(ran.filter(line => !line.startsWith("git ") || /^git (?:fetch|ls-remote|push|pull)\b/u.test(line))).toEqual([]);
  });
});

describe("the merge boundary", { timeout: MERGE_ASK_MS }, () => {
  it("asks for the exact merge, logs what it asked about, and releases that one once it is approved", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, result = readyMerge(head, { closure: ACCEPTED });
    await errand.give(a);
    await acceptRisk(a);
    const stop = told(await ask(errand, a, "merge", { result })), entry = stop.stop?.entry;
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ id: entry, type: "stop", kind: "merge", boundary: "merge", head, request: { repository: "example/project", pullRequest: 42, base: "main", head, method: "merge" } });
    expect(stop.report).toMatch(/You accepted its risk[\s\S]*\*\*Question:\*\* Do you approve merging change request #42/u);
    expect(stop.next.waiting).toMatchObject([{ answers: commandsFor(entry, "approve", "go-on", "end") }]);
    // the same merge asked again brings what review said of it along, and another boundary has nothing to say of that
    expect(told(await ask(errand, a, "merge", { result })).report).toBe(stop.report);
    expect(told(await ask(errand, a, "commit")).report).toContain("not known to this call");
    await answer(errand, a, stop, "approve");
    expect(told(await ask(errand, a, "merge", { result }))).toMatchObject({ state: "continue", report: "", written: [], next: { command: { argv: result.continuation.argv, stdin: result.continuation.stdin }, generation: GIVEN } });
    await configure(a.root, { "merge.strategy": "squash" });
    expect(told(await ask(errand, a, "merge", { result: readyMerge(head, { method: "squash" }) }))).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ kind: "merge" }] });
  });
  it("waits for each provisional decision, then for the correction of one that was reversed, and then for a new answer", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, result = readyMerge(head);
    await errand.give(a);
    await recordLook(errand, a);
    await errand.add(a, FIRST, ENTRIES.provisional);
    const stop = told(await ask(errand, a, "merge", { result }));
    expect(stop.next.waiting).toMatchObject([{ entry: stop.stop?.entry }, { entry: FIRST }]);
    await answer(errand, a, stop, "approve");
    const before = await errand.stored(a), owed = told(await ask(errand, a, "merge", { result }));
    expect(owed).toMatchObject({ state: "stop", stop: { entry: null, kind: "decision-owed", reason: expect.stringContaining(FIRST) }, written: [], next: { command: null, waiting: [{ entry: FIRST, answers: commandsFor(FIRST, "confirm", "reverse") }] } });
    expect(owed.report).toContain("**To confirm or reverse**");
    expect(await errand.stored(a)).toEqual(before);
    await errand.add(a, SECOND, answerTo(FIRST, "reverse"));
    expect(told(await ask(errand, a, "merge", { result }))).toMatchObject({ state: "stop", report: "", stop: { kind: "correction-owed" }, next: { command: null, text: expect.stringContaining(FIRST) } });
    await errand.add(a, THIRD, { ...ENTRIES.reversalMade, reverses: FIRST });
    // that yes came before the correction, so the merge as it is now takes another
    const again = told(await ask(errand, a, "merge", { result }));
    expect(again).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ kind: "merge" }] });
    expect(again.stop?.entry).not.toBe(stop.stop?.entry);
    await answer(errand, a, again, "approve");
    expect(told(await ask(errand, a, "merge", { result })).state).toBe("continue");
  });
  it("refuses a merge whose method is still missing, and writes nothing", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    const before = await errand.stored(a);
    expect(await ask(errand, a, "merge", { result: readyMerge(head, { method: null }) })).toMatchObject({ outcome: "refused", reason: "merge-method-needed" });
    expect(await errand.stored(a)).toEqual(before);
  });
});

describe("an Errand that never had a grant", { timeout: BOUNDARIES_MS }, () => {
  it("goes on at publication with nothing written, and meets today's asks at its commit and its merge", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, result = readyPush(head);
    expect(told(await ask(errand, a, "publish", { result }))).toMatchObject({ state: "continue", report: "", written: [], next: { command: { argv: result.continuation.argv }, generation: null } });
    const gate = told(await ask(errand, a, "commit")), merge = told(await ask(errand, a, "merge", { result: readyMerge(head) }));
    expect(gate).toMatchObject({ state: "stop", stop: { entry: null, kind: "progress" }, written: [], next: { command: null, waiting: [], text: expect.stringContaining("commit with git commit") } });
    expect(gate.report).toMatch(/^\*\*task autonomy[^\n]*\n\n\*\*What stopped the run:\*\* The change is complete[\s\S]*\*\*Review:\*\*[\s\S]*Do you approve this change as it stands\?/u);
    expect(merge).toMatchObject({ state: "stop", stop: { entry: null, kind: "merge" }, written: [], next: { command: null, text: expect.stringContaining("run arc errand merge tidy-imports - --json") } });
    expect(await errand.stored(a)).toEqual([null, null]);
  });
});

describe("an Errand whose grant ended partway", { timeout: BOUNDARIES_MS }, () => {
  it("gets the change gate it passed over at its next commit, which covers that commit and then its publication", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await release(a);
    await errand.give(a);
    await end(errand, a);
    const gate = told(await ask(errand, a, "commit")), entry = gate.stop?.entry;
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ id: entry, type: "stop", kind: "progress", boundary: "commit", level: "task", head, imposedBy: "arc" });
    expect(gate.report).toMatch(/^\*\*task autonomy[\s\S]*The run of this Errand has ended, and no answer covers this commit\.[\s\S]*\*\*Review:\*\* `delegated-agent`[\s\S]*A yes releases its commit on top of/u);
    await answer(errand, a, gate, "approve");
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue", report: "", written: [], next: { command: { argv: ["git", "commit"] }, generation: null } });
    const made = await commitFile(a, "one.txt");
    expect(told(await ask(errand, a, "publish", { result: readyPush(made) }))).toMatchObject({ state: "continue", written: [], next: { generation: null } });
    // the next commit is a new one, and nobody was asked about it
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "stop", written: [{ type: "stop" }] });
  });
  it("gets it at publication, whatever result came with the call", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    await end(errand, a);
    const gate = told(await ask(errand, a, "publish"));
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ id: gate.stop?.entry, kind: "progress", boundary: "publish", level: "task", head });
    await answer(errand, a, gate, "approve");
    expect(await ask(errand, a, "publish")).toMatchObject({ outcome: "refused", reason: "result-needed" });
    expect(told(await ask(errand, a, "publish", { result: readyPush(head) }))).toMatchObject({ state: "continue" });
  });
  it("gets it again for what a later grant released after its answer", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await release(a);
    await errand.give(a);
    await end(errand, a);
    await answer(errand, a, told(await ask(errand, a, "commit")), "approve");
    const later = await errand.give(a, { id: "abababab", generation: "00000020" });
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue", next: { generation: later.generation } });
    const made = await commitFile(a, "one.txt");
    await errand.add(a, "00000021", { ...ENTRIES.ended, grant: later.id });
    expect(told(await ask(errand, a, "publish", { result: readyPush(made) }))).toMatchObject({ state: "stop", stop: { kind: "progress", reason: expect.stringContaining("no answer covers this change as it stands") } });
  });
  it("gets it for a review that the approval of a publication alone does not cover, while that publication still goes ahead", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, result = readyPush(head);
    await errand.give(a);
    await answer(errand, a, told(await ask(errand, a, "publish", { result })), "approve");
    await end(errand, a);
    expect(told(await ask(errand, a, "publish", { result }))).toMatchObject({ state: "continue", written: [], next: { generation: null } });
    const gate = told(await ask(errand, a, "publish"));
    expect(gate).toMatchObject({ state: "stop", stop: { kind: "progress", reason: "The run of this Errand has ended, and no answer covers this change as it stands. So the change gate that the run passed over is due now." }, written: [{ type: "stop" }] });
    expect(gate.report).toContain("A yes releases the review it still owes and, where it is not published yet, its publication");
    await answer(errand, a, gate, "approve");
    expect(await ask(errand, a, "publish")).toMatchObject({ outcome: "refused", reason: "result-needed" });
  });
  it("has its merge asked about on its own, with no gate before it", { timeout: MERGE_ASK_MS }, async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    await recordLook(errand, a);
    await end(errand, a);
    const stop = told(await ask(errand, a, "merge", { result: readyMerge(head) }));
    expect(stop).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ type: "stop", kind: "merge" }] });
    await answer(errand, a, stop, "approve");
    expect(told(await ask(errand, a, "merge", { result: readyMerge(head) }))).toMatchObject({ state: "continue", next: { generation: null } });
  });
});

describe("the fixes of a look, which a person approved", { timeout: BOUNDARIES_MS }, () => {
  /** log the ask for a look's findings, as its session does before it puts them to the person */
  const askForFixes = async (errand: RunErrand, client: Client): Promise<string> => {
    const noted = await noteOnRun(errand.input(client), AutonomyNoteRequestSchema.parse({ schemaVersion: 1, kind: "ask", stop: "gate", reason: "Three findings wait for an answer.", imposedBy: "arc", decision: true, releasesFixes: true }));
    if (noted.outcome !== "noted") throw new Error(JSON.stringify(noted));
    return noted.entry;
  };
  const say = async (errand: RunErrand, client: Client, entry: string, choice: string): Promise<void> => {
    expect(await answerOnRun(errand.input(client), { entry, choice, words: "Yes.", changedDirection: false, surprise: null, completePass: null })).toMatchObject({ outcome: "answered" });
  };
  it("are committed, reviewed and published with no other ask once the run has ended, and a second commit is asked about once", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await say(errand, a, await askForFixes(errand, a), "approve");
    await end(errand, a);
    const before = await errand.stored(a);
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue", report: "", written: [], next: { command: { argv: ["git", "commit"] }, generation: null } });
    const fix = await commitFile(a, "fix.txt");
    expect(told(await ask(errand, a, "publish", { result: readyPush(fix) }))).toMatchObject({ state: "continue", written: [], next: { generation: null } });
    // a review that came here would have nothing to ask for
    expect(await ask(errand, a, "publish")).toMatchObject({ outcome: "refused", reason: "result-needed" });
    expect(await errand.stored(a)).toEqual(before);

    const later = await commitFile(a, "later.txt"), gate = told(await ask(errand, a, "publish", { result: readyPush(later) }));
    expect(gate).toMatchObject({ state: "stop", stop: { kind: "progress" }, written: [{ type: "stop" }] });
    await answer(errand, a, gate, "approve");
    expect(told(await ask(errand, a, "publish", { result: readyPush(later) }))).toMatchObject({ state: "continue", written: [] });
  });
  it("are asked about on their own where the person had none of them made", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await say(errand, a, await askForFixes(errand, a), "go-on");
    await end(errand, a);
    for (const boundary of ["commit", "publish"] as const) {
      const gate = told(await ask(errand, a, boundary));
      expect(gate).toMatchObject({ state: "stop", stop: { kind: "progress" }, written: [{ type: "stop" }] });
      await say(errand, a, gate.stop?.entry ?? "", "end");
    }
  });
  it("go by the grant and the settings while it is in force, which the approval changes nothing of", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await say(errand, a, await askForFixes(errand, a), "approve");
    const held = told(await ask(errand, a, "commit"));
    expect(held).toMatchObject({ state: "stop", stop: { kind: "progress", reason: "arc.commitInterlock is not set, which holds this commit." } });
    await answer(errand, a, held, "approve");
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue", next: { generation: GIVEN } });
    const fix = await commitFile(a, "fix.txt"), result = readyPush(fix);
    expect(told(await ask(errand, a, "publish", { result }))).toMatchObject({ state: "stop", stop: { reason: "arc.pushInterlock is not set, which holds this publication." } });
  });
  it("take the change gate where the grant released their commit itself before it ended", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await release(a);
    await errand.give(a);
    await say(errand, a, await askForFixes(errand, a), "approve");
    expect(told(await ask(errand, a, "commit"))).toMatchObject({ state: "continue", next: { generation: GIVEN } });
    const fix = await commitFile(a, "fix.txt");
    await end(errand, a);
    for (const request of [{}, { result: readyPush(fix) }]) expect(told(await ask(errand, a, "publish", request))).toMatchObject({ state: "stop", stop: { kind: "progress" } });
  });
  it("are asked for again in another session, which is told what each answer means", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    await end(errand, a);
    const entry = await askForFixes(errand, a), again = told(await ask(errand, a, "commit"));
    expect(again).toMatchObject({ state: "stop", stop: { entry, kind: "gate" }, written: [], next: { waiting: [{ entry, answers: commandsFor(entry, "approve", "go-on", "end") }], text: expect.stringContaining("Record approve where they approve fixes that the ask names, and go-on where none of them is made.") } });
    expect(again.report).toContain(`**Question:** Do you approve the fixes that this ask names? A yes releases one commit of them on top of \`${head.slice(0, 12)}\``);
  });
});

describe("what a run left owed", { timeout: BOUNDARIES_MS }, () => {
  it.each<[how: string, change: (errand: RunErrand, client: Client) => Promise<unknown>, kind: string]>([
    ["suspended", (_errand, { root }) => configure(root, { "review.standard_sources": "[codex-pr]" }), "suspension"],
    ["ended", (errand, client) => end(errand, client), "progress"],
    ["replaced", async (errand, client) => { await end(errand, client); await errand.give(client, { id: "abababab", generation: "00000020" }); }, "progress"],
  ])("leads every ask after the grant was %s", async (_how, change, kind) => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.provisional);
    await errand.add(a, SECOND, { ...ENTRIES.gate, reason: "Three findings wait." });
    await change(errand, a);
    const leads = ({ report }: BoundaryAnswered): void => { expect(report.split("\n\n").slice(1, 3)).toEqual(["**To confirm or reverse**", expect.stringContaining(`1. **${ENTRIES.provisional.text}**`)]); };
    // the stop comes back first, whichever act is asked about
    for (const boundary of ["commit", "publish", "merge"] as const) {
      const waiting = told(await ask(errand, a, boundary));
      expect(waiting).toMatchObject({ state: "stop", stop: { entry: SECOND, kind: "gate" }, written: [] });
      leads(waiting);
    }
    await errand.add(a, THIRD, answerTo(SECOND));
    const next = told(await ask(errand, a, "commit"));
    expect(next).toMatchObject({ state: "stop", stop: { kind }, written: expect.arrayContaining([{ id: next.stop?.entry, type: "stop", kind }]), next: { waiting: [{ entry: next.stop?.entry }, { entry: FIRST, answers: commandsFor(FIRST, "confirm", "reverse") }] } });
    leads(next);
    if (kind === "suspension") return;
    await answer(errand, a, next, "approve");
    await acceptRisk(a);
    const merge = told(await ask(errand, a, "merge", { result: readyMerge(head) }));
    expect(merge).toMatchObject({ state: "stop", stop: { kind: "merge" } });
    leads(merge);
  });
});

describe("a write that lost a race", { timeout: BOUNDARIES_MS }, () => {
  it("answers from the stop that arrived, and logs none of its own", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const answered = told(await ask(errand, a, "commit", {}, { store: hearing(a.store, () => errand.add(a, FIRST, ENTRIES.gate)) }));
    expect(answered).toMatchObject({ state: "stop", stop: { entry: FIRST, kind: "gate" }, written: [] });
    expect((await errand.entriesOf(a)).map(({ id }) => id)).toEqual([GIVEN, FIRST]);
  });
  it("releases no commit under a grant that ended meanwhile", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await release(a);
    await errand.give(a);
    const answered = told(await ask(errand, a, "commit", {}, { store: hearing(a.store, async () => { await end(errand, a); }) }));
    expect(answered).toMatchObject({ state: "stop", stop: { reason: expect.stringContaining("has ended") }, written: [{ type: "stop" }] });
    expect((await errand.entriesOf(a)).some(({ type }) => type === "act")).toBe(false);
  });
  it("gives up after the second, and says to ask again", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const note = (id: string) => () => errand.add(a, id, ENTRIES.signal), store = hearing(a.store, note(FIRST), note(SECOND));
    expect(await ask(errand, a, "commit", {}, { store })).toMatchObject({ outcome: "refused", reason: "records-changed" });
    expect((await errand.entriesOf(a)).some(({ type }) => type === "stop")).toBe(false);
  });
});
