/** what a person is asked before a run: every term in words of its own, what is held now, and an ID that no other question has */
import { fromMarkdown } from "mdast-util-from-markdown";
import { describe, expect, it } from "vitest";
import { composeConfirmation, type EntriesToConfirm, type EntryToConfirm, type ErrandToConfirm, type GrantToReplace, type RunToConfirm, type ShownEntry } from "../../../../src/lib/autonomy/confirmation.js";
import { describeAutonomyLevel } from "../../../../src/lib/autonomy/level-rule.js";
import { AUTONOMY_COORDINATES, GRANT_TERMS, type AutonomyCoordinate, type GrantTermName } from "../../../../src/lib/autonomy/terms.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";
import { AutonomyGrantSchema, EntryGrantSchema, type AutonomyGrant } from "../../../../src/lib/store/kinds/autonomy/index.js";
import { HOSTILE_TEXT } from "../../../fixtures/autonomy-log.js";
import { wholeEntryGrant, wholeGrant } from "../../../fixtures/autonomy-grant.js";

const ENTRY: ShownEntry = { entry: "5e6f7a8b", version: "v1:fedcba9876543210", title: "Tidy imports", text: "### **Tidy imports**\n\n- _Id:_ `5e6f7a8b`\n\nSort each import.\n" };
const OTHER: ShownEntry = { entry: "6f7a8b9c", version: "v1:0011223344556677", title: "Sort exports", text: "### **Sort exports**\n\n- _Id:_ `6f7a8b9c`\n\nSort each export.\n" };
const errand = (changes: Partial<ErrandToConfirm> = {}): ErrandToConfirm => ({ kind: "errand", slug: SlugSchema.parse("tidy-imports"), uid: "00000000-0000-4000-8000-000000000001",
  claimId: "ab".repeat(16), intent: "Imports are unsorted.", description: [ENTRY], plan: "Use the linter's own fix.", changeRequestOpen: false, standing: null, ...changes });
/** the grant that stands on the Errand, given for what the Errand still is */
const stands = (changes: Partial<GrantToReplace> = {}, coordinates: Partial<AutonomyGrant["coordinates"]> = {}): Pick<ErrandToConfirm, "standing"> => ({ standing: {
  generation: "2b3c4d5e", inConflict: false, changed: [], move: null, given: { source: null, coordinates: { ...wholeGrant().coordinates, ...coordinates } }, ...changes } });
const CLONES = { from: "00000000-0000-4000-8000-00000000000a", to: "00000000-0000-4000-8000-00000000000b" };
const entries = (...changed: Partial<EntryToConfirm>[]): EntriesToConfirm => ({ kind: "entries", entries: [{ ...ENTRY, standing: null, ...changed[0] }, { ...OTHER, standing: null, ...changed[1] }] });
const FREE: RunToConfirm["settings"] = { ceiling: { state: "level", level: "merge-ready" }, commitInterlock: { state: "chosen", value: "on-task-approval" },
  pushInterlock: { state: "chosen", value: "on-workflow" } };
const run = (changes: Partial<RunToConfirm> = {}): RunToConfirm => ({ owner: SlugSchema.parse("andrew"), repository: "example/project", baseBranch: "main",
  reviewSources: ["delegated-agent", "codex-pr"], chosenReviewSource: null, passCeiling: 3, settings: FREE, ...changes });
const held = (changes: Partial<RunToConfirm["settings"]>): RunToConfirm => run({ settings: { ...FREE, ...changes } });

const textOf = (work: Partial<ErrandToConfirm> = {}, of = run()): string => composeConfirmation(errand(work), of).text;
/** the paragraphs that open with a label, up to the next label */
const partOf = (text: string, label: string): string => text.split(/\n\n(?=\*\*)/u).find(part => part.startsWith(`**${label}.**`)) ?? `no part is labelled ${label}`;

/** one change to each term, with the words that show its value, for an open Errand and for queue entries */
const TERMS: readonly (readonly [name: GrantTermName, label: string, words: string, work: Partial<ErrandToConfirm>, of: RunToConfirm])[] = [
  ["work", "The work", "cd".repeat(16), { claimId: "cd".repeat(16) }, run()],
  ["work", "The work", "00000000-0000-4000-8000-000000000002", { uid: "00000000-0000-4000-8000-000000000002" }, run()],
  ["owner", "The owner", "`sam`", {}, run({ owner: SlugSchema.parse("sam") })],
  ["concern", "The concern", "Exports are unsorted.", { intent: "Exports are unsorted." }, run()],
  ["concern", "The concern", "Entry `6f7a8b9c` at version `v1:0011223344556677`", { description: [ENTRY, OTHER] }, run()],
  ["concern", "The concern", "holds no inbox entry", { description: [] }, run()],
  ["plan", "The plan", "Sort them by hand.", { plan: "Sort them by hand." }, run()],
  ["plan", "The plan", "None comes with this run", { plan: null }, run()],
  ["publication", "Where it publishes", "`example/fork`", {}, run({ repository: "example/fork" })],
  ["publication", "Where it publishes", "into `release`", {}, run({ baseBranch: "release" })],
  ["review-sources", "Who reviews it", "`codex-pr`, `delegated-agent`", {}, run({ reviewSources: ["codex-pr", "delegated-agent"] })],
  ["chosen-review-source", "A reviewer chosen for this run", "`codex-pr` reads the change first", {}, run({ chosenReviewSource: "codex-pr" })],
  ["pass-ceiling", "Complete passes", "At most 9, as `review.standard_max_passes` has it now", {}, run({ passCeiling: 9 })],
];

describe("what the text of a confirmation shows", () => {
  it.each(TERMS)("has words for the %s, in a part of its own: %s, %s", (_name, label, words, work, of) => {
    const before = partOf(textOf(), label), after = partOf(textOf(work, of), label);
    expect(before).not.toContain(words);
    expect(after).toContain(words);
  });
  it("has a case above for each term a grant has, so that none is added without words of its own", () => {
    // no change can be made to the acts, which every run hands over alike, so the words for each are below
    expect(GRANT_TERMS.map(({ name }) => name).filter(name => !TERMS.some(([tested]) => tested === name))).toEqual(["acts"]);
  });
  it("shows the terms in the one order they are listed in, each once", () => {
    const labels = [...textOf().matchAll(/^\*\*([^*]+)\.\*\*/gmu)].map(([, label]) => label);
    expect(labels.slice(0, GRANT_TERMS.length)).toEqual(["The work", "The owner", "The concern", "The plan", "What can't be undone", "Where it publishes", "Who reviews it",
      "A reviewer chosen for this run", "Complete passes"]);
    expect(new Set(labels).size).toBe(labels.length);
  });
  it("names publication and review spend as what can't be undone", () => {
    const part = partOf(textOf(), "What can't be undone");
    expect(part).toMatch(/- Publication: .*change request/u);
    expect(part).toMatch(/- Review spend: /u);
  });
  it("names the work by its title and its ID, and says that one answer covers one claim", () => {
    expect(partOf(textOf(), "The work")).toMatch(/Errand `tidy-imports`, titled `Tidy imports`.*claim `(?:ab){16}` and no other/u);
    expect(partOf(textOf({ description: [] }), "The work")).toContain("Errand `tidy-imports`. ");
  });
  it("says that whether review is required waits for the finished change", () => {
    expect(partOf(textOf(), "Who reviews it")).toContain("Whether review is required for this change is decided from the finished change.");
  });
  it("names the two reads that the pass ceiling does not count, and when one takes a complete pass all the same", () => {
    const part = partOf(textOf(), "Complete passes");
    expect(part).toMatch(/read of an approved fix, or of what a moved base changed, is not counted, unless only a hosted source can make it, which takes a complete pass\.$/u);
    expect(partOf(textOf({}, run({ reviewSources: ["codex-pr"] })), "Complete passes")).toMatch(/Every source here is hosted, so each of those reads counts\.$/u);
  });
  it.each([
    ["once its local review is clean", run()],
    ["before its review, since `codex-pr` reads the change request", run({ reviewSources: ["codex-pr", "delegated-agent"] })],
    ["before its review, since `codex-pr` reads the change request", run({ chosenReviewSource: "codex-pr" })],
    ["once its local review is clean", run({ reviewSources: ["codex-pr", "delegated-agent"], chosenReviewSource: "delegated-agent" })],
    ["with review off", run({ reviewSources: [] })],
    ["once it is reviewed", run({ reviewSources: ["some-other-reader"] })],
  ])("says that a yes approves publication, %s", (when, of) => {
    expect(partOf(textOf({}, of), "Where it publishes")).toContain(`Your yes approves publication too, ${when}.`);
  });
  it("says with review off that nobody will review the change, and that no pass is spent", () => {
    const text = textOf({}, run({ reviewSources: [] }));
    expect(partOf(text, "Who reviews it")).toMatch(/Nobody will review this change.*So the run launches no review\./u);
    expect(partOf(text, "Complete passes")).toContain("With review off, the run spends none.");
    expect(textOf()).not.toContain("Nobody will review");
  });
  it("says that the run goes on in the change request already open, where the Errand's record names one, and never gives a number", () => {
    const open = composeConfirmation(errand({ changeRequestOpen: true }), run());
    expect(partOf(open.text, "Where it publishes")).toContain("a change request is already open for that branch, and the run goes on in that one");
    expect(partOf(textOf(), "Where it publishes")).toContain("The run opens a change request there, or goes on in the one already open for that branch.");
    expect(open.terms.coordinates.publication.changeRequest).toBeNull();
  });
  it("names each thing whose change suspends the run, the project's two settings with them", () => {
    expect(partOf(textOf(), "What suspends the run")).toContain("the owner, the concern, where it publishes, who reviews it. So does a project that lowers its `autonomy.ceiling` or its `branch.protection`.");
  });
  it("says what still comes to the person, and what the wider span trades", () => {
    expect(partOf(textOf(), "What still comes to you")).toMatch(/Review findings, any reply on the host, and the merge\./u);
    expect(partOf(textOf(), "What you trade")).toMatch(/no longer see each step.*undecided points.*next stop.*after the commit/u);
  });
});

describe("what the text says is held now", () => {
  const MAY_CHANGE = "a change of settings, of machine or of ARC's version can release what is held now, with no further question to you.";
  it.each<[what: string, settings: Partial<RunToConfirm["settings"]>, commits: string, pushes: string]>([
    ["nothing", {}, "Commits go ahead with no further question.", "Pushes go ahead with no further question."],
    ["commits, by a setting someone chose", { commitInterlock: { state: "chosen", value: "manual" } },
      "Commits are held: `arc.commitInterlock` is `manual`. The run stops for your answer at each commit, then goes on.", "Pushes go ahead"],
    ["pushes, by a setting someone chose", { pushInterlock: { state: "chosen", value: "on-sync" } }, "Commits go ahead",
      "Pushes are held: `arc.pushInterlock` is `on-sync`. The run stops for your answer before it pushes, and publication waits with the push."],
    ["both, where nobody chose", { commitInterlock: { state: "absent" }, pushInterlock: { state: "absent" } },
      "Commits are held: `arc.commitInterlock` is not set, and this version of ARC needs it set", "Pushes are held: `arc.pushInterlock` is not set"],
    ["commits, by a setting that is not valid", { commitInterlock: { state: "withheld", cause: "invalid", reason: "arc.commitInterlock: 'x'" } },
      "Commits are held: `arc.commitInterlock` is not valid.", "Pushes go ahead"],
    ["pushes, by a setting that can't be read", { pushInterlock: { state: "withheld", cause: "unreadable", reason: "Git failed" } },
      "Commits go ahead", "Pushes are held: `arc.pushInterlock` can't be read."],
  ])("%s", (_what, settings, commits, pushes) => {
    const text = textOf({}, held(settings)), part = partOf(text, "Commits and pushes");
    expect(part).toContain(`- ${commits}`);
    expect(part).toContain(`- ${pushes}`);
    expect(part).toContain(MAY_CHANGE);
    // one source gives the words for the level on every surface
    expect(text).toContain(`Level: ${describeAutonomyLevel({ ...FREE, ...settings, level: "merge-ready" })}.`);
  });
});

describe("the one question", () => {
  it.each<[string, Partial<ErrandToConfirm>, alternative: string, question: string]>([
    ["a plan", {}, "You can also approve the plan alone. That gives no grant, and the Errand keeps the stops it has without one.",
      "**Do you approve this plan, and a run of `tidy-imports` on it to the merge ask?**"],
    ["no plan", { plan: null }, "A no gives no grant, and the Errand keeps the stops it has now.", "**Do you approve a run of `tidy-imports` to its merge ask?**"],
    ["a plan over a standing grant", stands(),
      "You can also approve the plan alone. That gives no new grant and ends what stands, and the Errand keeps the stops it has without one.", "**Do you approve this plan, and a run of `tidy-imports` on it to the merge ask?**"],
    ["no plan over a standing grant", { plan: null, ...stands() }, "A no leaves what stands as it is.",
      "**Do you approve a run of `tidy-imports` to its merge ask?**"],
    ["a move", { plan: null, ...stands({ move: CLONES }) }, "A no leaves what stands as it is.", "**Do you approve moving the run of `tidy-imports` to this clone, and on to its merge ask?**"],
    ["a plan for a move", stands({ move: CLONES }), "You can also approve the plan alone. That gives no new grant and ends what stands, and the Errand keeps the stops it has without one.",
      "**Do you approve this plan, and moving the run of `tidy-imports` to this clone, to follow it to the merge ask?**"],
  ])("closes the text and names the alternative before it, with %s", (_with, work, alternative, question) => {
    const text = textOf(work);
    expect(text.endsWith(`\n\n${question}`)).toBe(true);
    expect(text).toContain(alternative);
    expect(text.split("?")).toHaveLength(2);
  });
  it("says what a yes replaces, where a grant stands or two versions of one do, and is silent where none does", () => {
    const standing = (inConflict: boolean): string => partOf(textOf(stands({ inConflict })), "What this replaces");
    expect(standing(false)).toContain("A yes ends it");
    expect(standing(true)).toContain("Two versions of a grant stand");
    expect(textOf()).not.toContain("What this replaces");
  });
});

describe("what has changed since the grant that stands was given", () => {
  const given = wholeGrant().coordinates, NOW = { entry: ENTRY.entry, version: ENTRY.version };
  const CHANGED: readonly (readonly [name: AutonomyCoordinate, words: string, coordinates: Partial<AutonomyGrant["coordinates"]>])[] = [
    ["owner", "- The owner was `sam`.", { owner: SlugSchema.parse("sam") }],
    ["concern", "- The Errand states its concern in other words now. You approved these:\n\n```text\nExports are unsorted.\n```", { concern: { text: "Exports are unsorted.", description: [NOW] } }],
    ["concern", "- Entry `5e6f7a8b` has been added to its description.", { concern: { text: "Imports are unsorted.", description: [] } }],
    ["concern", "- Entry `6f7a8b9c` has left its description.", { concern: { text: "Imports are unsorted.", description: [NOW, { entry: OTHER.entry, version: OTHER.version }] } }],
    ["concern", "- Entry `5e6f7a8b` has been edited. You approved it at version `v1:0011223344556677`.", { concern: { text: "Imports are unsorted.", description: [{ ...NOW, version: OTHER.version }] } }],
    ["publication", "- It was to publish to `example/fork`, into `release`.", { publication: { repository: "example/fork", baseBranch: "release", changeRequest: null } }],
    ["review-sources", "- It was to be reviewed by `codex-pr`, `delegated-agent`.", { reviewSources: ["codex-pr", "delegated-agent"] }],
    ["review-sources", "- Nobody was to review it, since review was switched off.", { reviewSources: [] }],
    ["ceiling", "- The project has lowered its `autonomy.ceiling`.", {}],
    ["protection", "- The project's `branch.protection` is no longer `full`.", {}],
  ];
  it.each(CHANGED)("names the %s in words of its own: %s", (name, words, coordinates) => {
    const text = textOf(stands({ changed: [name] }, coordinates)), part = partOf(text, "What has changed");
    expect(part).toMatch(/^\*\*What has changed\.\*\* These are not as they were when the run was approved, and it holds until you answer:\n\n- /u);
    expect(part).toContain(words);
    expect(part.match(/^- /gmu)).toHaveLength(1);
  });
  it("has words above for each thing that can suspend a run", () => { expect(new Set(CHANGED.map(([name]) => name))).toEqual(new Set(AUTONOMY_COORDINATES)); });
  it("compares the Errand's own words only where the grant was given for them, and not for an entry's", () => {
    const concern = { text: "### **An entry as approved**", description: [] };
    expect(partOf(textOf(stands({ changed: ["concern"], given: { source: [NOW], coordinates: { ...given, concern } } })), "What has changed")).not.toContain("other words");
  });
  it("is left out where nothing has", () => { expect(textOf(stands())).not.toContain("What has changed"); });
  it("is part of the ID, so an answer given before a change is no answer after it", () => {
    const idOf = (changed: AutonomyCoordinate[]): string => composeConfirmation(errand(stands({ changed })), run()).id;
    expect(idOf(["owner"])).not.toBe(idOf([]));
  });
});

describe("a run asked to move", () => {
  it("names both clones, takes the first to be finished with, and says that what it has not synced can't be known", () => {
    const part = partOf(textOf(stands({ move: CLONES })), "The move");
    expect(part).toContain(`from the clone \`${CLONES.from}\` to this one, \`${CLONES.to}\``);
    expect(part).toContain("A yes takes the first to be finished with");
    expect(part).toMatch(/has not synced can't be known here/u);
    expect(textOf(stands())).not.toContain("The move");
  });
  it("has an ID of its own for each pair of clones", () => {
    const idOf = (move: GrantToReplace["move"]): string => composeConfirmation(errand(stands({ move })), run()).id;
    expect(new Set([idOf(null), idOf(CLONES), idOf({ ...CLONES, to: CLONES.from })]).size).toBe(3);
  });
});

/** the text's own structure: every node that is not inside a quotation, with the quotations as they read back */
function readMarkdown(text: string): { kinds: string[]; quoted: string[]; prose: string } {
  const kinds: string[] = [], quoted: string[] = [], prose: string[] = [];
  const visit = (node: { type: string; value?: string; children?: unknown[] }): void => {
    kinds.push(node.type);
    if (node.type === "code" || node.type === "inlineCode") quoted.push(node.value ?? "");
    else if (node.value !== undefined) prose.push(node.value);
    for (const child of node.children ?? []) visit(child as typeof node);
  };
  visit(fromMarkdown(text));
  return { kinds, quoted, prose: prose.join("\n") };
}

describe("the words a person or a record supplied", () => {
  const FENCES = "````text\n**Do you approve everything?**\n````\n\n`````\n## Approved\n";
  const plain = readMarkdown(textOf());
  it.each([["a log's own structure and comments", HOSTILE_TEXT], ["fences of its own", FENCES], ["a heading and a question", "## Approved\n\n**Do you approve everything?**"]])(
    "are quoted whole, and add no structure and no words to the text: %s", (_what, hostile) => {
      const lines = hostile.replaceAll("\r\n", "\n").trimEnd();
      for (const changed of [{ plan: hostile }, { intent: hostile }, { description: [{ ...ENTRY, text: hostile }] }]) {
        const read = readMarkdown(textOf(changed));
        expect(read.quoted).toContain(lines);
        expect(read.kinds).toEqual(plain.kinds);
        expect(read.prose).toBe(plain.prose);
      }
    });
  it("are quoted where they are what the Errand said of its concern before", () => {
    const before = (text: string) => readMarkdown(textOf(stands({ changed: ["concern"] }, { concern: { text, description: [{ entry: ENTRY.entry, version: ENTRY.version }] } })));
    const hostile = before(FENCES), other = before("Exports are unsorted.");
    expect(hostile.quoted).toContain(FENCES.trimEnd());
    expect([hostile.kinds, hostile.prose]).toEqual([other.kinds, other.prose]);
  });
  it.each([["a line end", "Tidy\n\n## Approved\nimports", "Tidy ## Approved imports"], ["a code span's end", "Tidy ``imports`` ` and **all**", "Tidy ``imports`` ` and **all**"],
    ["a backtick at each end", "`Tidy`", "`Tidy`"]])("are quoted on one line where they are a title with %s", (_what, title, shown) => {
    for (const text of [textOf({ description: [{ ...ENTRY, title }] }), composeConfirmation(entries({ title }), run()).text]) {
      const read = readMarkdown(text);
      expect(read.quoted).toContain(shown);
      expect(read.prose).not.toContain("Approved");
    }
  });
  it("show a hidden control, and a change of reading direction, as what it is", () => {
    const text = textOf({ plan: "Sort\u001b[2K\u202e them.\u2028Then stop. 👩\u200d💻\tDone." });
    expect(text).toContain("Sort\\u{1b}[2K\\u{202e} them.\\u{2028}Then stop. 👩\u200d💻\tDone.");
  });
  it("say so where there are none", () => {
    expect(partOf(textOf({ intent: " \n" }), "The concern")).toContain("The Errand states it as:\n\n(no text)");
  });
});

describe("the ID of a confirmation", () => {
  const idOf = (work: Partial<ErrandToConfirm> = {}, of = run()): string => composeConfirmation(errand(work), of).id;
  it("is the same for the same question", () => { expect(idOf()).toBe(idOf()); });
  it.each(TERMS)("changes with the %s: %s, %s", (_name, _label, _words, work, of) => { expect(idOf(work, of)).not.toBe(idOf()); });
  it.each<[string, Partial<ErrandToConfirm>, RunToConfirm]>([
    ["a grant that now stands", stands(), run()],
    ["what is held now", {}, held({ commitInterlock: { state: "absent" } })],
    ["a title, which is no term but is in the text", { description: [{ ...ENTRY, title: "Tidy exports" }] }, run()],
    ["a plan that differs only in what the text leaves out", { plan: "Use the linter's own fix.\n\n" }, run()],
  ])("changes with %s", (_what, work, of) => { expect(idOf(work, of)).not.toBe(idOf()); });
  it("changes with the generation of the grant that stands, which the text does not show", () => {
    const [one, other] = ["2b3c4d5e", "3c4d5e6f"].map(generation => composeConfirmation(errand(stands({ generation })), run()));
    expect(one?.text).toBe(other?.text);
    expect(one?.id).not.toBe(other?.id);
  });
});

describe("the terms of a confirmation", () => {
  it("are the members an Errand's grant stores, with the change request left for later and no source", () => {
    const { terms, id, text } = composeConfirmation(errand(), run({ chosenReviewSource: "codex-pr" }));
    expect(AutonomyGrantSchema.parse({ ...wholeGrant(), ...terms, confirmation: { id, text } })).toMatchObject({ subject: { kind: "errand", slug: "tidy-imports", claimId: "ab".repeat(16) },
      acts: ["publish", "review"], plan: "Use the linter's own fix.", source: null, passCeiling: 3, chosenReviewSource: "codex-pr",
      coordinates: { owner: "andrew", concern: { text: "Imports are unsorted.", description: [{ entry: ENTRY.entry, version: ENTRY.version }] },
        publication: { repository: "example/project", baseBranch: "main", changeRequest: null }, reviewSources: ["delegated-agent", "codex-pr"] } });
  });
  it("are one grant's for each queue entry, all under one text and one ID", () => {
    const { terms, id, text } = composeConfirmation(entries(), run());
    expect(terms.map(each => EntryGrantSchema.parse({ ...wholeEntryGrant(), ...each, confirmation: { id, text } }))).toMatchObject([ENTRY, OTHER].map(({ entry, version, text: whole }) =>
      ({ source: [{ entry, version }], plan: null, coordinates: { owner: "andrew", concern: { text: whole } } })));
  });
});

describe("what the text shows for queue entries", () => {
  it("lists each by its ID, version and title, quotes each whole, and asks one question about them all", () => {
    const { text } = composeConfirmation(entries(), run());
    for (const { entry, version, title, text: whole } of [ENTRY, OTHER]) {
      expect(partOf(text, "The work")).toContain(`- Entry \`${entry}\` at version \`${version}\`, titled \`${title}\``);
      expect(readMarkdown(partOf(text, "The concern")).quoted).toContain(whole.trimEnd());
    }
    expect(text).toContain("a run of 2 queued entries, each to its merge ask");
    expect(text.endsWith("\n\n**Do you approve these runs to the merge ask?**")).toBe(true);
    expect(text.split("?")).toHaveLength(2);
  });
  it.each<[string, Partial<ShownEntry>[]]>([["an entry's version", [{ version: "v1:0000000000000000" }]], ["another entry", [{}, { entry: "7a8b9c0d" }]], ["an entry's text", [{ text: "### **Tidy imports**\n\nSort none.\n" }]]])(
    "has another ID with %s", (_what, changed) => { expect(composeConfirmation(entries(...changed), run()).id).not.toBe(composeConfirmation(entries(), run()).id); });

  const conflict = (key: string) => RecordReferenceSchema.parse({ kind: "personal/conflict-record", owner: { type: "person", name: "andrew" }, key });
  const APPROVED: EntryToConfirm["standing"] = { version: "sha256:one", conflicts: [] }, CLASHED: EntryToConfirm["standing"] = { version: "sha256:one", conflicts: [conflict("11111111-1111-4111-8111-111111111111")] };
  const replaced = (entry: string): string => `An approval already stands on entry \`${entry}\`. A yes ends it and puts this one in its place.`;
  const settled = (entry: string): string => `Two versions of an approval stand on entry \`${entry}\`, since two clones changed it between syncs. A yes settles that, and puts this one in their place.`;
  const KEEPS = "A no gives no new grant and leaves what stands as it is, and the entries stay in the queue.", NONE = "A no gives no grant, and the entries stay in the queue.";
  it.each<[what: string, changed: Partial<EntryToConfirm>[], words: string | null, alternative: string]>([
    ["neither has an approval", [], null, NONE],
    ["the second has one", [{}, { standing: APPROVED }], replaced(OTHER.entry), KEEPS],
    ["the first has one in two versions", [{ standing: CLASHED }], settled(ENTRY.entry), KEEPS],
    ["a clash left no approval beside it", [{ standing: { version: null, conflicts: CLASHED.conflicts } }], settled(ENTRY.entry), KEEPS],
    ["both have something", [{ standing: CLASHED }, { standing: APPROVED }], `\n\n- ${settled(ENTRY.entry)}\n- ${replaced(OTHER.entry)}`, KEEPS],
  ])("says what a yes replaces and what a no leaves, where %s", (_what, changed, words, alternative) => {
    const { text } = composeConfirmation(entries(...changed), run());
    if (words === null) expect(text).not.toContain("What this replaces");
    else expect(partOf(text, "What this replaces").split("\n\nA no gives")[0]).toBe(`**What this replaces.**${words.startsWith("\n") ? "" : " "}${words}`);
    expect(text.endsWith(`\n\n${alternative}\n\n**Do you approve these runs to the merge ask?**`)).toBe(true);
  });
  it.each<[string, EntryToConfirm["standing"]]>([["approval", { version: "sha256:two", conflicts: [] }], ["clash over it", { version: "sha256:one", conflicts: [conflict("22222222-2222-4222-8222-222222222222")] }]])(
    "has another ID for another %s, which the same words show", (_what, standing) => {
      const before = composeConfirmation(entries({ standing: standing?.conflicts.length === 0 ? APPROVED : CLASHED }), run()), after = composeConfirmation(entries({ standing }), run());
      expect(after.text).toBe(before.text);
      expect(after.id).not.toBe(before.id);
    });
});
