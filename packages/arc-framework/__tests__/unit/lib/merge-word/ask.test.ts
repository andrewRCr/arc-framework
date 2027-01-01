/** asking about an Errand: the approval of its merge is offered with the ask, and only once the ask itself is recorded */
import { describe, expect, it } from "vitest";
import { askAboutErrand, type MergeWordAskPorts } from "../../../../src/lib/merge-word/ask.js";
import type { WordOfferReads } from "../../../../src/lib/merge-word/offer.js";
import { readErrandLog } from "../../../../src/lib/merge-word/errand-log-read.js";
import type { ErrandLogTarget } from "../../../../src/lib/merge-word/errand-log-append.js";
import { StoreRefusalError } from "../../../../src/lib/store/refusal-error.js";
import { canonicalDigest } from "../../../../src/lib/kernel/index.js";
import type { StoreRefusal } from "../../../../src/lib/store/index.js";
import { addAutonomyEntry, type LoggedEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { CLONE, drawingFrom, errandLog, foreignEntry, MERGE_ENTRIES, WRITTEN_AT } from "../../../fixtures/merge-word-log.js";
import { baseCopyOf, HELD_ERRAND, LOG_REFERENCE, loggedAs, passingReads, STEP_ON } from "../../../fixtures/merge-word-offer.js";

const SLUG = HELD_ERRAND.slug, [FIRST, SECOND, NEW] = ["11111111", "22222222", "aaaaaaaa"] as const;
const { word, ending } = MERGE_ENTRIES;
/** an earlier ask, and the approval given at it, which nothing has ended */
const given = errandLog([FIRST, ending], [SECOND, { ...word, endings: [FIRST] }]);
type Append = MergeWordAskPorts["append"];

/** ask over a log held in memory, which the writer that makes real ones adds to, and keep what was done in order */
async function ask(at: Parameters<typeof askAboutErrand>[1], log: string | null, options: { reads?: Partial<WordOfferReads>; append?: (added: Append) => Append; log?: null | Error } = {}) {
  let content = log;
  const made: string[] = [], titles: string[] = [];
  const append: Append = async (_log, entry, title) => {
    const added = addAutonomyEntry(content, entry, { at: WRITTEN_AT, random: drawingFrom(NEW), title });
    if (added.status === "refused") throw new Error(added.condition);
    content = added.log;
    titles.push(title);
    return { status: "ok", result: { id: added.id, written: { reference: loggedAs(null).observed.reference } } } as Awaited<ReturnType<Append>>;
  };
  const reads = passingReads(log, options.reads);
  const offer = Object.fromEntries(Object.entries(reads).map(([name, read]) =>
    [name, (...args: never[]) => { made.push(name); return (read as (...args: never[]) => unknown)(...args); }])) as unknown as WordOfferReads;
  const write = options.append?.(append) ?? append;
  const result = await askAboutErrand(SLUG, at, { offer, log: async () => { made.push("find log"); if (options.log instanceof Error) throw options.log; return options.log === null ? null : loggedAs(content); },
    append: (...args) => { made.push("append"); return write(...args); } });
  const reading = readErrandLog(content);
  return { result, made, titles, content, entries: reading.status === "read" ? reading.entries : [] as readonly LoggedEntry[] };
}

describe("an ask that can give the merge", () => {
  it("records itself once every read has passed, and offers the approval with all that storing it takes", async () => {
    const { result, made, entries } = await ask("change-gate", errandLog([FIRST, ending], [SECOND, { ...word, endings: [FIRST] }]));
    expect(made).toEqual(["checkout", "baseCopy", "remotes", "log", "reviewSources", "change", "host", "append"]);
    expect(entries.at(-1)).toEqual({ ...ending, clone: CLONE, id: NEW });
    expect(result).toMatchObject({ state: "offered", at: "change-gate", ending: NEW, give: { argv: ["arc", "errand", "merge-word", "give", SLUG, "-", "--json"], stdin: {
      schemaVersion: 1, ask: "change-gate", claim: { slug: SLUG, claimId: HELD_ERRAND.claimId, branch: HELD_ERRAND.branch }, base: "main", method: "merge",
      policy: canonicalDigest({ repository: "example/project", allowedMethods: ["merge", "squash"], stackPosition: "non-delivery" }),
      terms: canonicalDigest({ excludedPaths: [".github/*", "*schema*"], maxLines: 400 }), endings: [FIRST, NEW] } } });
  });

  it.each(["change-gate", "findings", "author-check"] as const)("says at the %s what the approval does, how to give it and what then has to hold", async at => {
    const { result, titles } = await ask(at, null), text = result.state === "offered" ? result.offerText : "";
    expect(result).toMatchObject({ state: "offered", at, give: { stdin: { ask: at } } });
    for (const said of [/approve the merge of tidy-imports into main/u, /`yes, and merge`/u, /plain yes answers only/u, /last time you are asked .* unless its branch gains/u,
      /at most 400 lines/u, /`\.github\/\*`, `\*schema\*`/u, /review is complete/u, /required checks pass/u, /no review on its pull request blocks/u, /no other work in progress touches/u,
      /settings and rules for a merge into main have not changed/u]) expect(text).toMatch(said);
    // a person never sees how the approval is kept
    expect(text).not.toMatch(/\b(?:ending|log|word)s?\b/iu);
    const withFixes = at !== "change-gate";
    for (const said of [/covers the whole change with these fixes in it, and anything committed since/u, /seen the proposed fixes, not the fixed change/u,
      /Review still has to settle/u]) expect(said.test(text)).toBe(withFixes);
    expect(text.split(/\s+/u).length).toBeLessThanOrEqual(withFixes ? 180 : 125);
    expect(titles).toEqual([expect.stringMatching(/^Asked /u)]);
  });

  it("names no path where the project excludes none", async () => {
    const { result } = await ask("change-gate", null, { reads: { baseCopy: baseCopyOf(STEP_ON.replace(/\[.*\]/u, "[]")) } });
    expect(result).toMatchObject({ state: "offered", offerText: expect.stringContaining("at most 400 lines (this project excludes no path)\n") });
  });
  it("says when to store the approval: after the answer's commit, and after any further review pass that the answer chose", async () => {
    const step = async (at: "change-gate" | "findings" | "author-check") => {
      const { result } = await ask(at, null);
      return result.state === "offered" ? result.give.text : "";
    };
    expect(await step("change-gate")).toMatch(/only where the answer gives the merge in words.* after the commit the answer releases, or at the head the ask was about/u);
    for (const at of ["findings", "author-check"] as const) expect(await step(at)).toMatch(/after the last of the fixes the answer approves is committed/u);
    expect(await step("findings")).toMatch(/further review pass, store that pass first, and don't run this if it can't be stored/u);
  });
});

describe("an ask that gives no approval", () => {
  it("makes none of the offer's reads where it could not give one anyway, and still ends what was approved before", async () => {
    const { result, made, entries, titles } = await ask("other", given);
    expect(result).toEqual({ state: "not-offered", at: "other", code: "other-ask", reason: expect.stringMatching(/^Only the change gate, .* can give/u), ending: NEW });
    expect(made).toEqual(["find log", "append"]);
    expect(entries.at(-1)).toEqual({ ...ending, id: NEW });
    expect(titles).toEqual(["Asked something else"]);
  });
  it("writes nothing where the log holds no approval and no earlier ask, whether or not there is a log", async () => {
    for (const log of [null, errandLog([FIRST, MERGE_ENTRIES.mergeByGrant])]) for (const at of ["other", "change-gate"] as const) {
      const { result, content } = await ask(at, log, { reads: { baseCopy: baseCopyOf("merge.given_ahead: false\n") } });
      expect(result).toMatchObject({ state: "not-offered", ending: null });
      expect(content).toBe(log);
    }
  });
  it("is recorded once the log holds an entry, whatever stops the offer, the step since turned off or unreadable included", async () => {
    const stops = { "step-off": { baseCopy: baseCopyOf("merge.given_ahead: false\n") }, "settings-unread": { baseCopy: () => Promise.reject(new Error("No copy.")) },
      "host-unread": { host: () => Promise.reject(new Error("Out of reach.")) } } satisfies Record<string, Partial<WordOfferReads>>;
    for (const log of [given, errandLog([FIRST, ending])]) for (const [code, reads] of Object.entries(stops)) {
      const { result, entries } = await ask("change-gate", log, { reads });
      expect(result).toEqual({ state: "not-offered", at: "change-gate", code, reason: expect.stringMatching(/off on main|No copy|Out of reach/u), ending: NEW });
      expect(entries.at(-1)).toEqual({ ...ending, id: NEW });
    }
  });
  it("is recorded in a log that holds what this build can't read or doesn't know, since that may be an approval", async () => {
    const unknown = foreignEntry(FIRST, '{"type":"stop","kind":"design"}'), hidden = "<!-- a note -->";
    for (const log of [`## Log\n\n${unknown}`, `${hidden}\n\n${given}`, `## Log\n\n### **An entry with no ID**\n\nText.\n`]) for (const at of ["other", "change-gate"] as const) {
      const { result, content } = await ask(at, log);
      expect(result).toMatchObject({ state: "not-offered", ending: NEW });
      expect(content?.startsWith(log.trimEnd())).toBe(true);
    }
  });
  it("is not recorded in a project that keeps no such log", async () => {
    const { result, made } = await ask("other", null, { log: null });
    expect(result).toMatchObject({ state: "not-offered", ending: null });
    expect(made).toEqual(["find log"]);
  });
});

describe("an approval that could not be stored", () => {
  /** a log with this many earlier asks */
  const askedTimes = (count: number) => errandLog(...Array.from({ length: count }, (_, index) => [(index + 1).toString(16).padStart(8, "0"), ending] as const));
  it("is not offered, and the ask is recorded all the same", async () => {
    const { result, entries } = await ask("findings", askedTimes(160));
    expect(result).toEqual({ state: "not-offered", at: "findings", code: "too-long-to-store", ending: NEW, reason: expect.stringMatching(/161 asks .* Ask for the merge once it is ready\.$/u) });
    expect(entries).toHaveLength(161);
  });
  it("is offered up to the last list that fits, this ask's own ending in it, at the longest head a repository can name", async () => {
    const size = (count: number) => addAutonomyEntry(null, { ...word, head: "f".repeat(64), endings: Array.from({ length: count }, (_, index) => (index + 1).toString(16).padStart(8, "0")) },
      { at: WRITTEN_AT, random: drawingFrom(NEW), title: "Merge approved ahead with the author check" }).status;
    const most = Array.from({ length: 200 }, (_, index) => index + 1).filter(count => size(count) === "added").length;
    expect((await ask("author-check", askedTimes(most - 1))).result.state).toBe("offered");
    expect((await ask("author-check", askedTimes(most))).result).toMatchObject({ state: "not-offered", code: "too-long-to-store" });
  });
});

describe("an ask the store does not take as it was read", () => {
  const conflict: StoreRefusal = { code: "version-conflict", class: "recoverable", records: [LOG_REFERENCE], condition: "It changed.", remedy: { text: "Read it again." } };
  const locked: StoreRefusal = { code: "lock-held", class: "recoverable", lock: "state", condition: "The store is locked.", remedy: { text: "Wait for the other command, then retry." } };
  it("is recorded without the offer where the log changed since it was read, since the list of asks would miss one", async () => {
    const logs: ErrandLogTarget[] = [];
    const { result, entries, made } = await ask("change-gate", given, { append: write => async (log, ...entry) => {
      logs.push(log);
      return "expected" in log ? { status: "refused", refusal: conflict } : write(log, ...entry);
    } });
    expect(logs).toEqual([loggedAs(given).observed, { reference: LOG_REFERENCE }]);
    expect(result).toMatchObject({ state: "not-offered", code: "log-changed", reason: expect.stringMatching(/^Something was added .* could miss it\.$/u), ending: NEW,
      continuation: { argv: ["arc", "errand", "merge-word", "ask", SLUG, "--at", "change-gate", "--json"] } });
    expect(entries.at(-1)).toEqual({ ...ending, id: NEW });
    expect(made.filter(name => name === "append")).toHaveLength(2);
  });
  const later = errandLog([FIRST, ending], [SECOND, { ...word, endings: [FIRST] }], ["33333333", ending]);
  const unread = `## Log\n\n${foreignEntry(FIRST, '{"type":"stop","kind":"design"}')}`;
  it.each([
    ["an approval that nothing has ended", given, "stands", /An approval given ahead before it still stands/u],
    ["an approval that a later ask ended", later, "none", /^This ask is not recorded\. The store is locked\.$/u],
    ["no approval", errandLog([FIRST, ending]), "none", /^This ask is not recorded\. The store is locked\.$/u],
    ["an entry this build doesn't know", unread, "not-known", /may still stand/u],
  ] as const)("gives no offer where the store refuses it, and says what becomes of %s", async (_case, log, earlierApproval, detail) => {
    for (const at of ["change-gate", "other"] as const) {
      const { result, content } = await ask(at, log, { append: () => async () => ({ status: "refused", refusal: locked }) });
      expect(result).toEqual({ state: "ending-not-stored", code: "lock-held", detail: expect.stringMatching(detail), earlierApproval, remedy: locked.remedy });
      expect(content).toBe(log);
    }
  });
  it("is not taken for recorded where the log can't be read or the write fails outright", async () => {
    const failing = await ask("other", given, { append: () => () => Promise.reject(new Error("The disk is gone.")) });
    expect(failing.result).toEqual({ state: "ending-not-stored", code: "failed", earlierApproval: "stands", detail: expect.stringContaining("The disk is gone."),
      remedy: { text: expect.stringContaining("run the command again") } });
    const { result, made } = await ask("other", given, { log: new StoreRefusalError(locked, true) });
    expect(result).toEqual({ state: "ending-not-stored", code: "lock-held", earlierApproval: "not-known", detail: expect.stringMatching(/The store is locked\..*may still stand/u), remedy: locked.remedy });
    expect(made).toEqual(["find log"]);
  });
});
