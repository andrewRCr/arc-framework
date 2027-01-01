/** what the next stop shows once a new grant stands: every commit that no answered stop has shown, whichever run made it */
import { describe, expect, it } from "vitest";
import { answerTo, ENTRIES } from "../fixtures/autonomy-log.js";
import { BRANCH, errandToRaise, type Client, type ErrandToRaise } from "../helpers/store/errand-to-raise.js";
import { put } from "../helpers/store/shared-errand.js";
import { readAutonomySpan, type AutonomySpan } from "../../src/lib/autonomy/span.js";
import type { AutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";

const headOf = async ({ exec }: Client): Promise<string> => (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
/** a commit made in a clone on the Errand's branch, as the run there makes one */
async function commit(client: Client, subject: string): Promise<string> {
  await client.exec("git", ["commit", "-q", "--allow-empty", "-m", subject]);
  return headOf(client);
}
/** the range that the next stop under a grant asks about */
async function nextRange(errand: ErrandToRaise, client: Client, { spanStart }: AutonomyGrant): Promise<AutonomySpan["range"]> {
  const [, log] = await errand.stored(client), { root, exec } = client;
  return (await readAutonomySpan({ exec, checkoutRoot: root, log: log?.content ?? null, spanStart, baseBranch: "main" })).range;
}
const since = (from: string, ...commits: string[]) => ({ start: { by: "grant" }, from, commits: commits.map(made => ({ commit: made })) });

describe("the commits that the next stop shows under a new grant", () => {
  it("hold those of the run it replaces", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, start = await headOf(a);
    await errand.give(a);
    const before = await commit(a, "Sort each import"), { grant } = await errand.give(a), after = await commit(a, "Sort the rest");
    expect(await nextRange(errand, a, grant)).toMatchObject(since(start, before, after));
    // a third run still starts where the first one did
    expect(await nextRange(errand, a, (await errand.give(a)).grant)).toMatchObject(since(start, before, after));
  });
  it("hold the first clone's after a move, once its branch is brought down", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand, start = await headOf(a);
    await errand.share();
    await errand.give(a);
    const first = await commit(a, "Sort each import");
    await a.exec("git", ["push", "-q", "origin", BRANCH]);
    await errand.sync(a, b);
    await b.exec("git", ["pull", "-q", "--ff-only", "origin", BRANCH]);
    const { grant } = await errand.give(b, { move: true }), second = await commit(b, "Sort the rest");
    expect(await nextRange(errand, b, grant)).toMatchObject(since(start, first, second));
  });
  it("hold those of a run that was ended, and those made since with no grant", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, start = await headOf(a);
    await errand.give(a);
    const during = await commit(a, "Sort each import");
    await errand.end(a);
    const since_ = await commit(a, "Sort the rest by hand");
    expect(await nextRange(errand, a, (await errand.give(a)).grant)).toMatchObject(since(start, during, since_));
  });
  it("leave out what an answered stop of the run before has shown", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await errand.give(a);
    const shown = await commit(a, "Sort each import");
    await errand.add(a, "aaaaaaaa", { ...ENTRIES.breakOut, head: shown });
    await errand.add(a, "bbbbbbbb", answerTo("aaaaaaaa"));
    const unseen = await commit(a, "Sort the rest");
    expect(await nextRange(errand, a, (await errand.give(a)).grant)).toMatchObject({ start: { by: "stop", stop: "aaaaaaaa" }, from: shown, commits: [{ commit: unseen }] });
  });
  it("start where review starts the change, where the grant before names no commit", async () => {
    const errand = await errandToRaise(), { h: { a }, grant: reference } = errand, start = await headOf(a), { grant } = await errand.give(a);
    await put(a.store, reference, JSON.stringify({ ...grant, spanStart: null }));
    const made = await commit(a, "Sort each import"), next = (await errand.give(a)).grant;
    expect(next.spanStart).toBeNull();
    expect(await nextRange(errand, a, next)).toMatchObject({ start: { by: "review" }, from: start, commits: [{ commit: made }] });
  });
  it("start at the head, where the grant before was given for another claim", async () => {
    const errand = await errandToRaise(), { h: { a }, grant: reference } = errand, { grant } = await errand.give(a);
    await put(a.store, reference, JSON.stringify({ ...grant, subject: { ...grant.subject, claimId: "cd".repeat(16) } }));
    const head = await commit(a, "Sort each import");
    expect(await errand.give(a)).toMatchObject({ replaced: null, grant: { spanStart: head } });
  });
});
