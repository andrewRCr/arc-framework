/** the queue's offer, which says whether its entry has an approval of the person's and how a start that nobody was asked about is made */
import { describe, expect, it, vi } from "vitest";
import { entry } from "../helpers/inbox-harness.js";
import { approvedStarts, type ApprovedStarts, type Client } from "../helpers/store/approved-starts.js";
import { approve, grantReference, inboxOf, ONE, personalInbox, TWO } from "../helpers/store/queued-entries.js";
import { configure, newerBuild, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { wholeEntryGrant } from "../fixtures/autonomy-grant.js";
import { writeEntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";

/** put an approval that only a newer build can read */
const putUnreadable = (client: Client, id: string) =>
  put(newerBuild(client), grantReference(id), JSON.stringify({ ...JSON.parse(writeEntryGrant(wholeEntryGrant({ source: [{ entry: id, version: "v1:0123456789abcdef" }] }))) as object, formatVersion: 2 }));

describe("an offer of an entry that the person approved", { timeout: TWO_CLONES_MS }, () => {
  it("says so after a close and in arc errand next, and gives the open that needs no ask", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await s.errand(a, "open", { intent: "Nothing to change." });
    const closed = await s.close(a, "tidy-up"), next = await s.next(a);
    if (next.state !== "available") throw new Error(JSON.stringify(next));
    const { version } = next.nextOffer;
    expect(next.nextOffer).toMatchObject({ key: `personal:${ONE}`, approved: true });
    expect(closed).toMatchObject({ outcome: "applied", nextOffer: { key: `personal:${ONE}`, version, approved: true } });
    for (const { recommendedPromptText } of [closed, next])
      expect(recommendedPromptText).toContain(`\`arc errand open <slug> --from-inbox personal:${ONE} --expected-version ${String(version)} --from-offer --on-approval --json\``);
  });
  it("says so of whatever the person's records hold, and leaves it to the open to judge", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await approve(a, ONE);
    await configure(a.root, { "autonomy.ceiling": "task" });
    expect(await s.next(a)).toMatchObject({ nextOffer: { key: `personal:${ONE}`, approved: true } });
  });
  it.each<[what: string, hold: (s: ApprovedStarts, client: Client) => Promise<unknown>, own: number]>([
    ["no approval", () => Promise.resolve(), 0],
    ["one it can use", (s, client) => s.approve(client, ONE), 0],
    ["one it can't read", (_, client) => putUnreadable(client, ONE), 1],
    ["one it can't read for an entry it does not offer", (_, client) => putUnreadable(client, TWO), 0],
  ])("finds %s in the listing that reads the queue, and reads at most that approval by itself", async (_what, hold, own) => {
    const s = await approvedStarts(), { h: { a } } = s;
    await hold(s, a);
    const list = vi.spyOn(a.store, "list"), read = vi.spyOn(a.store, "read");
    expect(await s.next(a)).toMatchObject({ nextOffer: { key: `personal:${ONE}` } });
    const listed = list.mock.calls.flatMap(([{ kinds = [] }]) => kinds), alone = read.mock.calls.map(([{ reference }]) => reference.kind);
    for (const kind of ["personal/errand-queue", "personal/autonomy-grant"]) expect(listed.filter(each => each === kind)).toHaveLength(1);
    expect(alone).not.toContain("personal/errand-queue");
    expect(alone.filter(kind => kind === "personal/autonomy-grant")).toHaveLength(own);
  });
  it("says it only of the entry that it offers", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, TWO);
    const next = await s.next(a);
    expect(next).toMatchObject({ nextOffer: { key: `personal:${ONE}` }, recommendedPromptText: expect.stringMatching(/^Next queued Errand: \S+ \(version \S+\)\.$/u) });
    expect(next.nextOffer).not.toHaveProperty("approved");
  });
});

describe("an offer of an entry that has no approval of the person's", { timeout: TWO_CLONES_MS }, () => {
  it("is made after a close as it always was", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.errand(a, "open", { intent: "Nothing to change." });
    const closed = await s.close(a);
    if (closed.outcome !== "applied") throw new Error(JSON.stringify(closed));
    expect(closed.nextOffer).toEqual({ kind: "errand", key: `personal:${ONE}`, version: expect.any(String), parentCheckoutPath: null });
    expect(closed.recommendedPromptText).not.toContain("Next queued Errand");
  });
  it("passes over an approved entry that is not ready, with its reason", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await put(a.store, personalInbox, inboxOf(entry(ONE, "Tidy imports", "Imports are unsorted.").replace("- _Id:_", "- _Waits on:_ `9999-01-01`\n- _Id:_")));
    expect(await s.next(a)).toMatchObject({ nextOffer: { key: `personal:${TWO}` }, leftOut: [{ id: ONE, reason: expect.stringContaining("The entry waits") }] });
  });
  it("does not take another person's approval for one", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE);
    await put(a.store, grantReference(ONE), writeEntryGrant(wholeEntryGrant({ ...given, giver: { ...given?.giver, identity: "beth" } })));
    const next = await s.next(a);
    expect(next).toMatchObject({ nextOffer: { key: `personal:${ONE}` } });
    expect(next.nextOffer).not.toHaveProperty("approved");
    expect(await s.open(a, { fromInbox: `personal:${ONE}`, expectedVersion: next.nextOffer?.version, fromOffer: true, onApproval: true }, "tidy-up")).toMatchObject({ outcome: "refused", reason: "approval-gone" });
  });
});
