/** whether a merge approval can be given ahead: seven reads in a fixed order, where the first that fails is the one reason */
import { describe, expect, it } from "vitest";
import { canonicalDigest } from "../../../../src/lib/kernel/index.js";
import { parseGivenAheadSettings } from "../../../../src/lib/merge-given-ahead/settings.js";
import { readWordOffer, type WordOfferReads, type WordOfferStop } from "../../../../src/lib/merge-word/offer.js";
import { RecordVersionSchema } from "../../../../src/lib/store/identity.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/index.js";
import { resolveMergeMethod, type MergeMethodPolicyPort } from "../../../../src/scripts/review-gate/merge-method.js";
import { CLONE, commitOf, errandLog, foreignEntry, MERGE_ENTRIES, OTHER_CLONE } from "../../../fixtures/merge-word-log.js";

const ORDER = ["checkout", "baseCopy", "remotes", "log", "reviewSources", "change", "host"] as const;
const SLUG = "tidy-imports", BRANCH = "chore/tidy-imports", [FIRST, SECOND] = ["11111111", "22222222"] as const;
const { word, ending, landed } = MERGE_ENTRIES;
const workItem = OwnerIdentitySchema.parse({ type: "work-item", name: SLUG, uid: "3f2b8c1e-7a64-4d0b-9c55-1e2f3a4b5c6d" });
const errand = { slug: SLUG, claimId: "ab".repeat(16), branch: BRANCH, workItem };
const reference = recordReferences["work-item/autonomy-log"](workItem);
const checkout = { stateOffBranch: true, protection: "full", branch: BRANCH, errand };

const copyOf = (text: string) => ({ branch: "main", commit: commitOf("c"), settings: parseGivenAheadSettings(text) });
const ON = copyOf("merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [.github/*, secrets/*]\nmerge.given_ahead_max_lines: 100\n");

type Roles = Awaited<ReturnType<WordOfferReads["remotes"]>>;
/** the remotes of a clone by role, and what the store says would stop a pull with them */
const remotes = (roles: Record<string, Roles["remotes"][number]["role"]>, stop: Roles["stop"] = null) => async (): Promise<Roles> =>
  ({ remotes: Object.entries(roles).map(([name, role]) => role === undefined ? { name } : { name, role }), stop });
const remedy = { text: "Settle the roles first." };

/** a log as the store gives it, or no log */
const logged = (content: string | null, conflicts = 0) => async () => ({ clone: CLONE, content, observed: { reference, expected: content === null ? null : {
  version: RecordVersionSchema.parse(commitOf("d")), conflicts: Array.from({ length: conflicts }, (_, index) => recordReferences["work-item/conflict-record"](workItem, `log-${index}`)) } } });

const changed = (paths: readonly string[], lines: number) => async () =>
  ({ kind: "read" as const, paths, size: { kind: "known" as const, metrics: { lines, files: paths.length } } });

/** the host's answer for a configured method, resolved as production resolves it */
const host = (requiredChecks: readonly string[], readPolicy: MergeMethodPolicyPort["readPolicy"] = async () => ({ merge: true, rebase: false, squash: true }),
  configured: "merge" | "rebase" = "merge"): WordOfferReads["host"] => async base => ({ requiredChecks,
  method: await resolveMergeMethod(configured, { resolveRepository: async () => "example/project", readPolicy }, "example/project", "non-delivery", base) });

/** ask with every read passing but those given, and keep which were made */
async function ask(given: Partial<WordOfferReads> = {}) {
  const reads: WordOfferReads = { checkout: async () => checkout, baseCopy: async () => ON, remotes: remotes({ origin: "push" }), log: logged(null),
    reviewSources: async () => ["delegated-agent"], change: changed(["src/a.ts", "src/b.ts"], 40), host: host(["test"]), ...given };
  const made: string[] = [];
  const kept = <Read extends (...args: never[]) => unknown>(name: string, read: Read) => ((...args: Parameters<Read>) => { made.push(name); return read(...args); }) as Read;
  const offer = await readWordOffer(SLUG, { checkout: kept("checkout", reads.checkout), baseCopy: kept("baseCopy", reads.baseCopy), remotes: kept("remotes", reads.remotes),
    log: kept("log", reads.log), reviewSources: kept("reviewSources", reads.reviewSources), change: kept("change", reads.change), host: kept("host", reads.host) });
  return { offer, made };
}

/** expect no offer, for this reason, with the reads up to the named one made and none after it */
async function expectStop(last: (typeof ORDER)[number], read: Partial<WordOfferReads>, code: WordOfferStop, reason: RegExp) {
  const { offer, made } = await ask(read);
  expect(offer).toEqual({ status: "not-offered", code, reason: expect.stringMatching(reason) });
  expect(made).toEqual(ORDER.slice(0, ORDER.indexOf(last) + 1));
}

describe("an offer", () => {
  it("holds what storing an approval takes, once each read has passed in turn", async () => {
    const log = errandLog([FIRST, ending], [SECOND, { ...word, endings: [FIRST] }]);
    const { offer, made } = await ask({ log: logged(log) });
    const terms = { excludedPaths: [".github/*", "secrets/*"], maxLines: 100 };
    expect(made).toEqual(ORDER);
    expect(offer).toEqual({ status: "offered", errand, base: "main", method: "merge", terms: { ...terms, termsDigest: canonicalDigest(terms) }, clone: CLONE,
      policy: canonicalDigest({ repository: "example/project", allowedMethods: ["merge", "squash"], stackPosition: "non-delivery" }),
      log: { entries: [{ ...ending, id: FIRST }, { ...word, endings: [FIRST], id: SECOND }], observed: { reference, expected: { version: commitOf("d"), conflicts: [] } } },
      change: { paths: 2, lines: 40 } });
  });
  it("says that an Errand has no log, so that the first entry is bound to that", async () => {
    expect((await ask()).offer).toMatchObject({ status: "offered", log: { entries: [], observed: { reference, expected: null } } });
  });
});

describe("a read that fails outright stops the offer under its own code, and is never taken for an answer", () => {
  it.each([["checkout", "claim-not-held"], ["baseCopy", "settings-unread"], ["remotes", "state-not-own"], ["log", "log-not-usable"],
    ["reviewSources", "review-not-on"], ["change", "change-not-allowed"], ["host", "host-unread"]] as const)("%s", async (name, code) => {
    await expectStop(name, { [name]: () => Promise.reject(new Error("the disk is gone.")) }, code, /could not be read\. the disk is gone\.$/u);
  });
});

describe("the checkout", () => {
  it.each([
    ["is in a project whose state is on its branches", { stateOffBranch: false }, /state on its branches/u],
    ["is under a protection that leaves an Errand no merge", { protection: "partial" }, /'partial'/u],
    ["holds no Errand", { errand: null }, /holds no Errand/u],
    ["holds another Errand", { errand: { ...errand, slug: "other" } }, /holds the Errand other, not tidy-imports/u],
    ["is on another branch", { branch: "main" }, /is on main, not on the Errand's own branch chore\/tidy-imports/u],
    ["is on no branch", { branch: null }, /is on no branch/u],
  ])("gives no offer where it %s", async (_case, held, reason) => {
    await expectStop("checkout", { checkout: async () => ({ ...checkout, ...held }) }, "claim-not-held", reason);
  });
});

describe("the base branch's settings", () => {
  it("have a code of their own where the step is off", async () => {
    await expectStop("baseCopy", { baseCopy: async () => copyOf("merge.given_ahead: false\n") }, "step-off", /off on main: merge\.given_ahead is 'false'/u);
    await expectStop("baseCopy", { baseCopy: async () => copyOf("merge.given_ahead: true\n") }, "step-off", /names no list/u);
  });
  it("are not taken for off where they can't be read", async () => {
    await expectStop("baseCopy", { baseCopy: async () => ({ ...ON, settings: { state: "unread", reason: "Cannot read it." } }) }, "settings-unread", /^Cannot read it\.$/u);
  });
});

describe("the clone's remotes", () => {
  it.each([
    ["one publisher", remotes({ origin: "push", upstream: "off" })],
    ["every remote off", remotes({ origin: "off", upstream: "off" })],
    ["no remote with a role", remotes({ origin: undefined })],
    ["no remote", remotes({})],
  ])("allow an offer with %s", async (_case, read) => {
    expect((await ask({ remotes: read })).offer.status).toBe("offered");
  });
  it.each([
    ["a read source beside its publisher", remotes({ origin: "push", upstream: "read" }), /from upstream, beside its own publisher origin\./u],
    ["a read source and no publisher", remotes({ origin: "read", upstream: "off" }), /from origin\./u],
    ["a layout that is half moved", remotes({ origin: "push" }, { status: "move-incomplete", condition: "The move is half done.", remedy }),
      /^The move is half done\. Settle the roles first\.$/u],
    ["two publishers", remotes({ origin: "push", upstream: "push" }, { status: "designation-ambiguous", remotes: ["origin", "upstream"], remedy }),
      /^origin and upstream .*\. Settle the roles first\.$/u],
    ["a stop that says only what to do", remotes({ origin: "push" }, { status: "moved", remote: "origin", remedy }), /^Settle the roles first\.$/u],
    ["a stop and a read source, for the stop", remotes({ origin: "push", upstream: "read" }, { status: "move-incomplete", condition: "The move is half done.", remedy }),
      /^The move is half done\./u],
  ])("give no offer with %s", async (_case, read, reason) => {
    await expectStop("remotes", { remotes: read }, "state-not-own", reason);
  });
});

describe("the Errand's log", () => {
  const unknown = (log: string) => `${log}\n${foreignEntry(SECOND, '{"type":"change","grant":"all"}')}`;
  const malformed = (log: string) => `${log}\n${foreignEntry("not-an-id", JSON.stringify(ending))}`;
  const mine = errandLog([FIRST, ending]);
  it.each([
    ["an entry it does not know", logged(unknown(mine)), "log-unknown-entry", /does not know \(22222222\)/u],
    ["another clone's ending", logged(errandLog([FIRST, { ...ending, clone: OTHER_CLONE }])), "log-not-usable", /another copy of the repository or another identity \(11111111\)/u],
    ["another clone's approval beside its own ending", logged(errandLog([FIRST, ending], [SECOND, { ...word, clone: OTHER_CLONE }])), "log-not-usable", /\(22222222\)/u],
    ["an open conflict", logged(mine, 1), "log-not-usable", /open conflict/u],
    ["an entry it can't read, beside one it does not know", logged(malformed(unknown(mine))), "log-not-usable", /an entry that can't be read\. .*not-an-id/u],
    ["a comment that could hide an entry", logged(`${mine}\n<!-- hidden -->\n`), "log-not-usable", /can't be read\. The log holds a comment/u],
  ] as const)("gives no offer with %s", async (_case, log, code, reason) => {
    await expectStop("log", { log }, code, reason);
  });
  it("is asked for by the Errand the claim names, and may hold entries that name no clone", async () => {
    const asked: unknown[] = [];
    const { offer } = await ask({ log: async named => { asked.push(named); return logged(errandLog([FIRST, ending], [SECOND, landed]))(); } });
    expect(offer.status).toBe("offered");
    expect(asked).toEqual([errand]);
  });
});

it("gives no offer where review is off", async () => {
  await expectStop("reviewSources", { reviewSources: async () => [] }, "review-not-on", /review\.standard_sources is empty/u);
});

describe("the change", () => {
  it("is read from the commit the settings came from, and takes the limit's own number of lines", async () => {
    const asked: unknown[] = [];
    const { offer } = await ask({ change: async base => { asked.push(base); return changed(["src/a.ts"], 100)(); } });
    expect(offer).toMatchObject({ status: "offered", change: { paths: 1, lines: 100 } });
    expect(asked).toEqual([ON]);
  });
  it.each([
    ["one line over the limit", changed(["src/a.ts"], 101), /takes 101 lines, and merge\.given_ahead_max_lines is 100/u],
    ["an excluded path among others", changed(["src/a.ts", ".github/workflows/ci.yml"], 1), /touches \.github\/workflows\/ci\.yml, .* '\.github\/\*'/u],
    ["a text file left out of the count", async () => ({ kind: "read", paths: ["a.lock"], size: { kind: "unknown", reason: "uncounted-text" } }), /gives no line count/u],
    ["a count that failed", async () => ({ kind: "read", paths: ["a.ts"], size: { kind: "unknown", reason: "git-failure" } }), /not known \(git-failure\)/u],
    ["two merge bases", async () => ({ kind: "no-single-merge-base", reason: "ambiguous" }), /more than one merge base with main/u],
    ["no merge base", async () => ({ kind: "no-single-merge-base", reason: "unrelated" }), /shares no commit with main/u],
  ] as const satisfies readonly (readonly [string, WordOfferReads["change"], RegExp])[])("gives no offer with %s", async (_case, change, reason) => {
    await expectStop("change", { change }, "change-not-allowed", reason);
  });
});

describe("the host", () => {
  it.each([
    ["the base branch requires no check", host([]), "rules-not-met", /main requires no check/u],
    ["the configured method is not allowed", host(["test"], undefined, "rebase"), "rules-not-met", /can't be settled for main\. .*align merge\.strategy/u],
    ["the branch merges through a queue", host(["test"], async () => ({ merge: true, rebase: true, squash: true, mergeQueue: true })), "rules-not-met", /through a queue/u],
    ["the method's policy can't be read", host(["test"], () => Promise.reject(new Error("HTTP 503"))), "host-unread", /HTTP 503/u],
  ] as const)("gives no offer where %s", async (_case, read, code, reason) => {
    await expectStop("host", { host: read }, code, reason);
  });
});
