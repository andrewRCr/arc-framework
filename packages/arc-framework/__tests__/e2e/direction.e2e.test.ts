/** the built commands show the project's order for each way that its document can be stored, and stop for none of them */
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { NameCheckResultSchema } from "../../src/lib/direction/name-check.js";
import { ConfirmResultSchema } from "../../src/lib/direction/confirm.js";
import { DirectionResultSchema } from "../../src/lib/direction/result.js";
import { TidyResultSchema } from "../../src/lib/direction/tidy.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { CONFLICT_VERB, directionConflict, directionReference, entryText, outcomeText, ownReference, plantDirectionFile } from "../helpers/direction-document.js";
import { errandRepository, ERRAND_TIMEOUT_MS, resultJson, type ErrandRepository } from "../helpers/store-errand-fixture.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { localCalendarDate } from "../../src/lib/local-calendar-date.js";
import { runArcNoTty } from "./helpers.js";

const CONTENT = `${outcomeText("aaaaaaaa", "Ready by spring")}${entryText("a0000001", "A shared inbox", ["shared-inbox"], "- _Why here:_ A must-have.\n")}${entryText("a0000002", "Tidy the help")}`;
const EMPTY = "# Direction\n\n## No outcome\n";
const NOT_WRITTEN = "No direction is written yet. arc route --to project-direction adds a first entry, and its --template prints the shape.";

/** each way that the document is stored, in an order that one repository can go through */
const STATES = {
  absent: async () => {},
  empty: async (repo: ErrandRepository) => { await repo.put(directionReference, EMPTY); },
  readable: async (repo: ErrandRepository) => { await repo.put(directionReference, CONTENT, (await repo.read(directionReference)).version); },
  "in conflict": async (repo: ErrandRepository) => { await seedStore(repo.root, SlugSchema.parse("test-user"), [directionConflict("one", "a0000001")], CONFLICT_VERB); },
  unreadable: async (repo: ErrandRepository) => { await plantDirectionFile(repo.root, "DIRECTION.PROJECT.md", CONTENT.replace("`shared-inbox`", "shared-inbox")); },
} as const;
type State = keyof typeof STATES;

async function repository(): Promise<ErrandRepository> {
  const repo = await errandRepository(), unit = recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "shared-inbox" }));
  await seedStore(repo.root, SlugSchema.parse("test-user"), [{ reference: unit, content: makeMetaFixture("shared-inbox", { state: "Planning", currentWorkflow: "draft-design", owner: "test-user" }), placement: { kind: "active" } }]);
  return repo;
}

it("opens arc status --project with the order, or with one line that says why there is none", async () => {
  const repo = await repository();
  const expected: Record<State, { direction: object; block: RegExp }> = {
    absent: { direction: { kind: "absent" }, block: new RegExp(`^${NOT_WRITTEN}$`, "u") },
    empty: { direction: { kind: "absent" }, block: new RegExp(`^${NOT_WRITTEN}$`, "u") },
    readable: { direction: { kind: "readable", groups: [{ entries: [{ label: "now" }, { label: "next" }] }] }, block: /^1\. A shared inbox · Now\n {3}`shared-inbox` in design · P3\n {3}A must-have\.$/mu },
    "in conflict": { direction: { kind: "readable", groups: [{ entries: [{ label: null }, { label: "later" }] }] }, block: /^1\. A shared inbox · In conflict\n {3}`shared-inbox`\n {3}A must-have\.\n {3}Flag: .*arc save/mu },
    unreadable: { direction: { kind: "unreadable" }, block: /^The project's direction cannot be read\. .*a0000001.*arc save.*$/u },
  };
  let rest: string | undefined;
  for (const [state, store] of Object.entries(STATES) as [State, (repo: ErrandRepository) => Promise<void>][]) {
    await store(repo);
    const text = await runArcNoTty(["status", "--project"], repo.root), result = resultJson(await runArcNoTty(["status", "--project", "--json"], repo.root));
    expect(text.exitCode, text.stderr).toBe(0);
    const [above = "", block = "", below = ""] = text.stdout.split(/## Direction\n\n|\n\n(?=## In Flight)/u);
    expect.soft(block, state).toMatch(expected[state].block);
    expect.soft(result, state).toMatchObject({ direction: expected[state].direction, facts: [{ slug: "shared-inbox" }], warnings: [], markdown: text.stdout.trimEnd() });
    rest ??= above + below;
    expect.soft(above + below, state).toBe(rest);
  }
}, ERRAND_TIMEOUT_MS);

it("prints the whole order with arc direction, and exits 1 only when it cannot be read", async () => {
  const repo = await repository(), none = { state: "read", direction: { kind: "absent" }, confirmation: { due: false } };
  const undated = { due: true, reason: "undated" }, head = "Direction at version \\S+, never confirmed\\.\\n\\n\\*\\*1\\. Ready by spring\\*\\* · ";
  const expected: Record<State, { exitCode?: number; text: RegExp; result: object }> = {
    absent: { text: new RegExp(`^${NOT_WRITTEN}\n$`, "u"), result: none },
    empty: { text: new RegExp(`^${NOT_WRITTEN}\n$`, "u"), result: none },
    readable: { text: new RegExp(`^${head}1 Now, 1 Next, 0 Later · aaaaaaaa \\S+\n\n1\\. A shared inbox · Now · a0000001 \\S+\n {3}\`shared-inbox\` in design · P3\n {3}A must-have\\.\n\n2\\. Tidy the help · Next · a0000002 \\S+\n$`, "u"),
      result: { state: "read", direction: { kind: "readable", groups: [{ entries: [{ label: "now" }, { label: "next" }] }] }, confirmation: undated } },
    "in conflict": { text: new RegExp(`^${head}[^]*\n1\\. A shared inbox · In conflict · a0000001 \\S+\n {3}\`shared-inbox\`\n {3}A must-have\\.\n {3}Flag: .*arc status --conflicts project-vector/project/project/one\\..*arc save`, "u"),
      result: { state: "read", direction: { kind: "readable", groups: [{ entries: [{ label: null }, { label: "later" }] }] }, confirmation: undated } },
    unreadable: { exitCode: 1, text: /^Error \[direction-unreadable\]: .*a0000001.*arc save.*\n$/u, result: { state: "refused", code: "direction-unreadable" } },
  };
  for (const [state, store] of Object.entries(STATES) as [State, (repo: ErrandRepository) => Promise<void>][]) {
    await store(repo);
    const { exitCode = 0, text, result } = expected[state], printed = await runArcNoTty(["direction"], repo.root);
    expect.soft(printed.exitCode, state).toBe(exitCode);
    expect.soft(exitCode === 0 ? printed.stdout : printed.stderr, state).toMatch(text);
    expect.soft(DirectionResultSchema.parse(resultJson(await runArcNoTty(["direction", "--json"], repo.root), exitCode)), state).toMatchObject(result);
  }
}, ERRAND_TIMEOUT_MS);

it("prints and confirms a person's own order with --personal, which the command that does both documents refuses", async () => {
  const repo = await repository(), own = recordReferences["user-vector/direction"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
  await repo.put(directionReference, CONTENT);
  await repo.put(own, entryText("b0000001", "Learn the store", ["shared-inbox"]));
  const { exitCode, stdout } = await runArcNoTty(["direction", "--personal"], repo.root);
  expect([exitCode, stdout]).toEqual([0, expect.stringMatching(/^Your direction at version \S+, never confirmed\.\n\n\*\*No outcome yet\*\*\n\n1\. Learn the store · Now · b0000001 \S+\n {3}`shared-inbox` in design · P3\n$/u)]);
  expect(DirectionResultSchema.parse(resultJson(await runArcNoTty(["direction", "--json", "--personal"], repo.root)))).toMatchObject({ direction: { groups: [{ entries: [{ id: "b0000001" }] }] } });
  expect((await runArcNoTty(["status", "--project"], repo.root)).stdout).not.toContain("Learn the store");
  const { version } = await repo.read(own), refused = await runArcNoTty(["direction", "tidy", "--personal"], repo.root);
  expect(refused).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringContaining("error: unknown option '--personal'") });
  expect((await repo.read(own)).version).toBe(version);
  const confirmed = await runArcNoTty(["direction", "confirm", "--expected-version", version, "--personal"], repo.root);
  expect(confirmed).toMatchObject({ exitCode: 0, stdout: `Your own order is confirmed as of ${localCalendarDate(new Date())}. The document is now at version ${(await repo.read(own)).version}.\n` });
  expect((await repo.read(directionReference)).content).toBe(CONTENT);
}, ERRAND_TIMEOUT_MS);

it("keeps a new personal item's title and malformed field out of both project status streams", async () => {
  const repo = await repository(), path = ".arc/user/test-user/DIRECTION.USER.md";
  await repo.put(ownReference("test-user"), entryText("b0000001", "Private order"));
  expect((await runArcNoTty(["direction", "--personal"], repo.root)).exitCode).toBe(0);
  const title = "Discuss a job offer", value = "planned-departure";
  await appendFile(join(repo.root, path), `\n### ${title}\n\n- _Work:_ ${value}\n`);
  for (const format of [[], ["--json"]]) {
    const { exitCode, stdout, stderr } = await runArcNoTty(["status", "--project", ...format], repo.root);
    expect(exitCode, stderr).toBe(0);
    for (const stream of [stdout, stderr]) {
      expect.soft(stream).not.toContain(title);
      expect.soft(stream).not.toContain(value);
    }
    expect.soft(stderr).toContain(`projection: ${path}: Something in it needs a repair. Run arc save to see what.`);
  }
  for (const command of [["direction", "--personal"], ["save"]]) {
    const { stderr } = await runArcNoTty(command, repo.root);
    expect(stderr).toContain(title);
    expect(stderr).toContain(value);
  }
}, ERRAND_TIMEOUT_MS);

it("keeps a malformed stored personal direction out of project status during a rebuild", async () => {
  const repo = await repository(), ref = "refs/arc/user/test-user/direction", stored = "DIRECTION.USER.md.test-user";
  await repo.put(ownReference("test-user"), entryText("b0000001", "Private order"));
  const tree = await repo.git(["ls-tree", "-r", ref]);
  const held = [...tree.matchAll(/^100644 blob ([0-9a-f]+)\t(.+)$/gmu)].map(([, oid = "", path = ""]) => ({ path, oid, mode: "100644" as const }));
  const title = "Private move across town";
  await plantRef(repo.root, ref, [...held.filter(file => file.path !== stored), { path: stored, content: `### ${title}\n\n<!-- open\n` }],
    { parents: [await repo.git(["rev-parse", ref])] });
  const { exitCode, stdout, stderr } = await runArcNoTty(["--rebuild-projection", "status", "--project", "--json"], repo.root);
  expect(exitCode, stderr).toBe(0);
  expect.soft(stdout).not.toContain(title);
  expect.soft(stderr).not.toContain(title);
  expect.soft(stderr).toContain(".arc/user/test-user/DIRECTION.USER.md: Something in it needs a repair. Run arc save to see what.");
  expect((await runArcNoTty(["--rebuild-projection", "save"], repo.root)).stderr).toContain(title);
}, ERRAND_TIMEOUT_MS);

it("shows both orders in tidy help and explains why tidy refuses --personal", async () => {
  const repo = await repository();
  const help = await runArcNoTty(["direction", "tidy", "--help"], repo.root);
  expect(help.exitCode).toBe(0);
  expect.soft(help.stdout).toMatch(/The project.s and your own/u);
  expect.soft(help.stdout).toMatch(/takes no\s+--personal/u);
  expect.soft(help.stdout).not.toMatch(/^\s+--personal\s{2,}/mu);
  for (const args of [["tidy", "--personal"], ["--personal", "tidy"]]) {
    const refused = await runArcNoTty(["direction", ...args], repo.root);
    expect.soft(refused).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringContaining("tidy covers both orders") as string });
  }
}, ERRAND_TIMEOUT_MS);

it("checks one name with arc direction check, which takes its --json before or after the name", async () => {
  const repo = await repository();
  await repo.put(directionReference, `${outcomeText("aaaaaaaa", "Ready by spring")}${entryText("a0000001", "A shared inbox", ["gone"])}`);
  const text = await runArcNoTty(["direction", "check", "gone"], repo.root), none = await runArcNoTty(["direction", "check"], repo.root);
  expect(text.exitCode, text.stderr).toBe(0);
  expect(text.stdout).toMatch(/^No record in this clone carries the name `gone`\.\nNo repair follows from the records\.\n\n1\. A shared inbox · a0000001 \S+\n {3}- _Work:_ `gone`\n$/u);
  for (const args of [["gone", "--json"], ["--json", "gone"]]) {
    expect(NameCheckResultSchema.parse(resultJson(await runArcNoTty(["direction", "check", ...args], repo.root)))).toMatchObject({ answer: { kind: "unknown" }, order: { entries: [{ id: "a0000001" }] } });
  }
  expect(none).toMatchObject({ exitCode: 1, stderr: expect.stringContaining("missing required argument 'name'") as string });
  await repo.put(ownReference("test-user"), entryText("b0000001", "Mine", ["gone"]));
  for (const args of [["direction", "check", "gone", "--personal"], ["direction", "--personal", "check", "gone"]]) expect((await runArcNoTty(args, repo.root)).stdout).toMatch(/\n\n1\. Mine · b0000001 \S+\n {3}- _Work:_ `gone`\n$/u);
  expect(await runArcNoTty(["direction", "check", "gone"], repo.root)).toEqual(text);
}, ERRAND_TIMEOUT_MS);

it("confirms the order that arc direction showed, once, and needs its version", async () => {
  const repo = await repository(), today = localCalendarDate(new Date());
  await repo.put(directionReference, CONTENT);
  const { version } = await repo.read(directionReference), missing = await runArcNoTty(["direction", "confirm"], repo.root);
  expect(missing).toMatchObject({ exitCode: 1, stderr: expect.stringContaining("required option '--expected-version <version>' not specified") as string });
  expect((await repo.read(directionReference)).version).toBe(version);
  expect(ConfirmResultSchema.parse(resultJson(await runArcNoTty(["direction", "confirm", "--expected-version", version, "--json"], repo.root)))).toMatchObject({ state: "confirmed", date: today });
  expect((await runArcNoTty(["direction"], repo.root)).stdout).toContain(`confirmed on ${today}.`);
  expect(await runArcNoTty(["direction", "confirm", "--expected-version", version], repo.root)).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringContaining("Read the order again with `arc direction`") as string });
}, ERRAND_TIMEOUT_MS);

it("takes out what has shipped with arc direction tidy, records why, and leaves a document in doubt as it is", async () => {
  const repo = await repository(), done = recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "first-part" })), user = SlugSchema.parse("test-user");
  await seedStore(repo.root, user, [{ reference: done, content: makeMetaFixture("first-part", { state: "Shipped", currentWorkflow: null, owner: "test-user" }), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }]);
  const gone = entryText("a0000003", "The first part", ["first-part"]), stays = entryText("a0000004", "Both parts", ["first-part", "shared-inbox"]), arc = (...args: string[]) => runArcNoTty(args, repo.root);
  await repo.put(directionReference, CONTENT + gone + stays);
  expect((await arc("direction")).stdout).toContain("Flag: All of its work has shipped. Remove every entry whose work has all shipped: arc direction tidy.");
  expect(await arc("direction", "tidy")).toMatchObject({ exitCode: 0, stderr: "", stdout: ["Removed 1 entry from project-direction, whose work has all shipped:", "- a0000003 The first part: `first-part`", "Left 2 entries in place:",
    "- a0000001 A shared inbox: `shared-inbox` has not shipped.", "- a0000004 Both parts: `shared-inbox` has not shipped.", "Removed nothing from personal-direction.", ""].join("\n") });
  expect((await repo.read(directionReference)).content).toBe(CONTENT + stays);
  expect(resultJson(await arc("entry", "removals", "a0000003", "--json"))).toMatchObject({ removals: [{ title: "The first part", kind: "done", reason: "Shipped: first-part", removedBy: "test-user", from: { list: "project-direction" } }] });
  expect(TidyResultSchema.parse(resultJson(await arc("direction", "tidy", "--json")))).toMatchObject({ documents: [{ document: "project-direction", state: "tidied", removed: [], left: { length: 2 } }, { document: "personal-direction", state: "tidied", removed: [], left: [] }] });
  await repo.put(directionReference, CONTENT + gone, (await repo.read(directionReference)).version);
  await repo.put(ownReference("test-user"), gone + stays);
  await seedStore(repo.root, user, [directionConflict("one", "a0000001")], CONFLICT_VERB);
  const disputed = await arc("direction", "tidy");
  expect(disputed).toMatchObject({ exitCode: 1, stdout: expect.stringMatching(/^Removed 1 entry from personal-direction, whose work has all shipped:\n- a0000003 The first part: `first-part`\nLeft 1 entry in place:\n[^\n]+\n$/u) as string,
    stderr: expect.stringMatching(/^Error \[record-conflicted\]: [^\n]*arc status --conflicts project-vector\/project\/project\/one[^\n]*Then run `arc direction tidy`\.\n$/u) as string });
  expect([(await repo.read(directionReference)).content, (await repo.read(ownReference("test-user"))).content]).toEqual([CONTENT + gone, stays]);
}, ERRAND_TIMEOUT_MS);

it("follows a rename and a landing with the order, and says so when it cannot", async () => {
  const repo = await errandRepository(), later = entryText("a0000002", "Tidy the help", ["tidy-help"]);
  await seedStore(repo.root, SlugSchema.parse("test-user"), ["shared-inbox", "tidy-help"].map(name => ({ reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })),
    content: makeMetaFixture(name, { state: "Active", owner: "test-user" }), placement: { kind: "active" as const } })));
  await repo.put(directionReference, entryText("a0000001", "A shared inbox", ["shared-inbox"]) + later);
  await repo.put(ownReference("test-user"), entryText("b0000001", "Mine", ["shared-inbox"]) + later);
  const mine = async (): Promise<string> => (await repo.read(ownReference("test-user"))).content;
  const run = async (...args: string[]) => { const ran = await runArcNoTty(args, repo.root); const said = `${ran.stdout}${ran.stderr}`; expect(ran.exitCode, said).toBe(0); return said; };
  expect(await run("rename", "shared-inbox", "team-inbox")).not.toContain("direction document");
  expect((await repo.read(directionReference)).content).toBe(entryText("a0000001", "A shared inbox", ["team-inbox"]) + later);
  expect(await mine()).toBe(entryText("b0000001", "Mine", ["team-inbox"]) + later);
  expect(await run("archive", "team-inbox", "--yes")).not.toContain("direction document");
  const { version, content } = await repo.read(directionReference);
  expect([content, await mine()]).toEqual([later, later]);
  await repo.put(directionReference, content.replace("Tidy", "Settle"), version);
  await seedStore(repo.root, SlugSchema.parse("test-user"), [directionConflict("one", "a0000002")], CONFLICT_VERB);
  expect(await run("rename", "tidy-help", "clear-help")).toMatch(/The project's direction document was not updated\. A conflict[^]*arc rename \S+\s+clear-help/u);
  expect(await mine()).toBe(later.replace("tidy-help", "clear-help"));
  expect(await run("archive", "clear-help", "--yes")).toMatch(/The project's direction document was not updated\. A conflict[^]*arc direction tidy/u);
}, 2 * ERRAND_TIMEOUT_MS);
