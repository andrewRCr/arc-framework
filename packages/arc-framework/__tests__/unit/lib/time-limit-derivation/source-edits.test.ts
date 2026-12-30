/** a raise plan turned into edits of the class at each declaration's call, and of a default's case's own class */
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import type { TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import type { RaisePlan } from "../../../../src/lib/time-limit-derivation/plan.js";
import { planRaises } from "../../../../src/lib/time-limit-derivation/raise.js";
import { mapRows, type RowMapping } from "../../../../src/lib/time-limit-derivation/row-mapping.js";
import { applyEdits, planSourceEdits, type SourceEdit, type SourceEditInput,
  type SourceEdits } from "../../../../src/lib/time-limit-derivation/source-edits.js";
import { indexTestSources, type SourceIndexInput } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { writeSourceEdits } from "../../../../src/lib/time-limit-derivation/source-writes.js";
import { packageSourcePort, type TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";
import { LINUX_REPORT, readNamedRun, runReport } from "../../../helpers/time-limit-runs.js";
import { NESTED_HELPER_PATH, NESTED_HELPER_SOURCE } from "../../../helpers/time-limit-fixture-helpers.js";

const disk = packageSourcePort(fileURLToPath(new URL("../../../../", import.meta.url)));
const unit = <Name extends string>(name: Name): `__tests__/unit/${Name}` => `__tests__/unit/${name}`;
const helper = (name: string): string => `__tests__/helpers/${name}`;
const vitest = 'import { describe, it } from "vitest";';
const classImport = 'import { timeLimit } from "../helpers/time-limit.js";';

const base: Readonly<Record<string, string>> = {
  "vitest.config.ts": [
    'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
    'export default { test: { projects: [{ test: { name: "unit", include: ["__tests__/unit/*.test.ts",',
    '  "__tests__/unit/deep/*.test.ts"],',
    '  testTimeout: timeLimit("interim5s"), hookTimeout: timeLimit("interim10s") } }] } };',
  ].join("\n"),
  [helper("time-limit.ts")]: disk.read(helper("time-limit.ts")) ?? "",
  [NESTED_HELPER_PATH]: NESTED_HELPER_SOURCE,
};

const table: SourceIndexInput["table"] = {
  classes: { interim5s: 5000, interim10s: 10_000, interim15s: 15_000, interim20s: 20_000, interim30s: 30_000,
    interim60s: 60_000, interim90s: 90_000 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [],
};
const settings: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 1, margin: 1.2, classRatio: 2, ceilingMs: 1_000_000 };

/** a row by its full name, the text its call starts with, and its passing duration if it measured one */
type Row = readonly [fullName: string, call: string, duration?: number];

function portOf(files: Readonly<Record<string, string>>): TestSourcePort {
  return { list: directory => Object.keys(files).filter(path => path.startsWith(`${directory}/`)), read: path => files[path] };
}

// the 1-based line and column where a call's text starts, which is where the runner locates a call through a name
function where(text: string, call: string): { line: number; column: number } {
  const before = text.slice(0, text.indexOf(call)).split("\n");
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
}

// the checkout's head when the index read the files, which the locating run's head need not be
const indexedHead = "b".repeat(40);

interface Derived {
  readonly input: SourceEditInput & { readonly plan: RaisePlan; readonly mapping: RowMapping };
  readonly edits: SourceEdits;
}

// the mapping and plan the derivation makes of the files and their rows, read as one run's Linux report
function derive(files: Readonly<Record<string, string>>, rows: Readonly<Record<string, readonly Row[]>>,
  fit: TimeLimitFitSettings = settings): Derived {
  const port = portOf(files);
  const index = indexTestSources({ port, table, defaultExclude: [] });
  const reading = readNamedRun({ [LINUX_REPORT]: runReport(Object.fromEntries(Object.entries(rows).map(([file, list]) =>
    [file, list.map(([fullName, call, duration]) => ({ fullName, location: where(files[file] ?? "", call),
      ...duration === undefined ? {} : { duration } }))]))) });
  const mapping = mapRows({ reading, index, changes: { changed: () => new Set() }, locatingRunId: "300" });
  const plan = planRaises({ cases: reading.cases, table, settings: fit, declarations: mapping.declarations, pairs: [],
    nameClass: linuxMs => `derived${linuxMs}ms` });
  const input = { plan, mapping, index, port, table, readAt: indexedHead };
  return { input, edits: planSourceEdits(input) };
}

// each file the edits change, with its text after them
function edited(files: Readonly<Record<string, string>>, edits: readonly SourceEdit[]): Record<string, string> {
  const byFile = new Map<string, SourceEdit[]>();
  for (const edit of edits) byFile.set(edit.file, [...byFile.get(edit.file) ?? [], edit]);
  return Object.fromEntries([...byFile].map(([file, own]) => [file, applyEdits(files[file] ?? "", own)]));
}

const twins = [vitest, classImport, "",
  'it("pair", () => {}, timeLimit("interim30s")); it("twin", () => {}, timeLimit("interim30s"));', ""].join("\n");

it("rewrites the class at each raised declaration's call alone, once for a shared binding and inside a nested limit", () => {
  const shared = 'import { timeLimit } from "./time-limit.js";\nexport const SHARED_MS = timeLimit("interim10s");\n';
  const first = [vitest, 'import { nestedRunLimit } from "../helpers/call-limit.js";',
    'import { SHARED_MS } from "../helpers/shared.js";', classImport, "",
    'it("one", () => {}, SHARED_MS);',
    'it("pair", () => {}, timeLimit("interim30s")); it("twin", () => {}, timeLimit("interim30s"));',
    'it("nested", () => {}, nestedRunLimit(timeLimit("interim30s")));', ""].join("\n");
  const second = [vitest, 'import { SHARED_MS } from "../helpers/shared.js";', 'it("two", () => {}, SHARED_MS);', ""]
    .join("\n");
  const files = { ...base, [helper("shared.ts")]: shared, [unit("first.test.ts")]: first, [unit("second.test.ts")]: second };

  const { edits } = derive(files, {
    [unit("first.test.ts")]: [["one", 'it("one"', 11_000], ["pair", 'it("pair"', 100], ["twin", 'it("twin"', 40_000],
      ["nested", 'it("nested"', 40_000]],
    [unit("second.test.ts")]: [["two", 'it("two"', 100]],
  });

  // the shared binding's two uses take one edit at its initializer; the first call on the twin's line stays
  expect(edited(files, edits.edits)).toEqual({
    [helper("shared.ts")]: shared.replace("interim10s", "interim15s"),
    [unit("first.test.ts")]: first.replace('"twin", () => {}, timeLimit("interim30s")', '"twin", () => {}, timeLimit("interim60s")')
      .replace('nestedRunLimit(timeLimit("interim30s"))', 'nestedRunLimit(timeLimit("interim60s"))'),
  });
  // each edit changes the class name alone, its quotes and every neighbour left as they are
  expect(edits.edits.map(({ file, oldText, newText }) => [file, oldText, newText])).toEqual([
    [helper("shared.ts"), "interim10s", "interim15s"],
    [unit("first.test.ts"), "interim30s", "interim60s"],
    [unit("first.test.ts"), "interim30s", "interim60s"],
  ]);
  expect(edits).toMatchObject({ added: [], listed: [] });
});

it("lists a raise the mapping has no declaration for, or whose call no longer names its class, and edits neither", () => {
  const files = { ...base, [unit("twins.test.ts")]: twins };
  const { input } = derive(files, { [unit("twins.test.ts")]: [["pair", 'it("pair"', 100], ["twin", 'it("twin"', 40_000]] });
  const [raise] = input.plan.raises;
  const moved = { ...files, [unit("twins.test.ts")]: twins.replace('"twin", () => {}, timeLimit("interim30s")',
    '"twin", () => {}, timeLimit("interim20s")') };
  const unknown = { ...raise, id: `${unit("twins.test.ts")}:9:9`, from: "interim30s", to: { name: "interim60s",
    linuxMs: 60_000, added: false } } as const;

  expect(raise).toMatchObject({ from: "interim30s", to: { name: "interim60s" } });
  expect(planSourceEdits({ ...input, port: portOf(moved), plan: { ...input.plan, raises: [unknown, ...input.plan.raises] } }))
    .toEqual({ readAt: indexedHead, edits: [], rewritten: [], added: [], listed: [
      { reason: "no-class-call", id: raise?.id, from: "interim30s", to: "interim60s",
        cases: [{ file: unit("twins.test.ts"), fullName: "twin" }] },
      { reason: "no-declaration", id: unknown.id, from: "interim30s", to: "interim60s", cases: [] },
    ] });
});

it("lists a lower class in both modes, including at a held declaration", () => {
  const held = [vitest, classImport, "", 'it("kept", () => {}, timeLimit("interim30s"));', ""].join("\n");
  const files = { ...base, [unit("twins.test.ts")]: twins, [unit("held.test.ts")]: held };
  // a row of the held file with no location holds every declaration its file reaches
  const { input } = derive(files, { [unit("twins.test.ts")]: [["pair", 'it("pair"', 100], ["twin", 'it("twin"', 100]],
    [unit("held.test.ts")]: [["kept", 'it("kept"', 100]] });
  const reading = readNamedRun({ [LINUX_REPORT]: runReport({
    [unit("twins.test.ts")]: [{ fullName: "pair", location: where(twins, 'it("pair"') }],
    [unit("held.test.ts")]: [{ fullName: "kept", location: where(held, 'it("kept"') }, { fullName: "lost" }],
  }) });
  const mapping = mapRows({ reading, index: indexTestSources({ port: input.port, table, defaultExclude: [] }),
    changes: { changed: () => new Set() }, locatingRunId: "300" });
  const idOf = (fullName: string): string => mapping.declarations.find(({ cases }) =>
    cases.some(key => key.fullName === fullName))?.id ?? "";
  const to = (name: string, linuxMs: number) => ({ name, linuxMs, added: false });
  const lower = [{ id: idOf("pair"), from: "interim30s", to: to("interim20s", 20_000) },
    { id: idOf("kept"), from: "interim30s", to: to("interim20s", 20_000) }];
  const changed = (raises: typeof lower, firstDerivation?: boolean) => {
    const edits = planSourceEdits({ ...input, mapping, plan: { raises, listed: [] },
      ...firstDerivation === undefined ? {} : { firstDerivation } });
    return { edited: edited(files, edits.edits), listed: edits.listed.map(({ reason, id }) => [reason, id]) };
  };

  expect(mapping.declarations.find(({ id }) => id === idOf("kept"))?.held).toBe(true);
  expect(changed(lower)).toEqual({ edited: {}, listed: [["lowering", idOf("kept")], ["lowering", idOf("pair")]] });
  expect(changed(lower, true)).toEqual({ edited: {}, listed: [["lowering", idOf("kept")], ["lowering", idOf("pair")]] });
  // a held declaration's raise still goes through
  expect(changed([{ id: idOf("kept"), from: "interim30s", to: to("interim60s", 60_000) }])).toEqual({
    edited: { [unit("held.test.ts")]: held.replace("interim30s", "interim60s") }, listed: [] });
});

it("gives a default's slow case its own class after its body, once per call at the highest its cases need", () => {
  const defaults = [vitest, classImport, "",
    'it("slow default", () => {}); it("quick default", () => {});',
    'it.each([1, 2])("each %i", () => {});',
    'it("named", namedBody);',
    "function namedBody(): void {}", ""].join("\n");
  const files = { ...base, [unit("defaults.test.ts")]: defaults };

  const { input, edits } = derive(files, { [unit("defaults.test.ts")]: [["slow default", 'it("slow default"', 5000],
    ["quick default", 'it("quick default"', 100], ["each 1", '("each %i"', 4500], ["each 2", '("each %i"', 9000],
    ["named", 'it("named"', 7000]] });

  expect(input.plan.listed.filter(({ kind }) => kind === "default-case")).toHaveLength(4);
  // the quick case and the sibling call on its line keep the default; the table call's two cases take one class
  expect(edited(files, edits.edits)).toEqual({ [unit("defaults.test.ts")]: defaults
    .replace('it("slow default", () => {})', 'it("slow default", () => {}, timeLimit("interim10s"))')
    .replace('("each %i", () => {})', '("each %i", () => {}, timeLimit("interim15s"))')
    .replace('it("named", namedBody)', 'it("named", namedBody, timeLimit("interim10s"))') });
  expect(edits.edits.map(({ oldText, newText }) => [oldText, newText])).toEqual([
    ["", ', timeLimit("interim10s")'], ["", ', timeLimit("interim15s")'], ["", ', timeLimit("interim10s")']]);
  expect(edits).toMatchObject({ added: [], listed: [] });
});

it("gives a default's slow case that passes an options object a timeout property there, an empty object included", () => {
  const options = [vitest, classImport, "",
    'it("options", { retry: 0 }, () => {});',
    'it("empty options", {}, () => {});', ""].join("\n");
  const files = { ...base, [unit("options.test.ts")]: options };

  const { edits } = derive(files, { [unit("options.test.ts")]: [["options", 'it("options"', 7000],
    ["empty options", 'it("empty options"', 7000]] });

  expect(edited(files, edits.edits)).toEqual({ [unit("options.test.ts")]: options
    .replace("{ retry: 0 }", '{ retry: 0, timeout: timeLimit("interim10s") }')
    .replace("{}, () => {}", '{ timeout: timeLimit("interim10s") }, () => {}') });
  expect(edits.listed).toEqual([]);
});

it("gives a default's slow case in a for table an options object before its body, since a for call takes no limit after it", () => {
  const source = [vitest, classImport, "", 'it.for([1, 2])("for %i", (value) => {});',
    'it.concurrent.for([3])("concurrent %i", () => {});', ""].join("\n");
  const files = { ...base, [unit("for.test.ts")]: source };

  const { edits } = derive(files, { [unit("for.test.ts")]: [["for 1", '("for %i"', 7000], ["for 2", '("for %i"', 4000],
    ["concurrent 3", '("concurrent %i"', 7000]] });

  expect(edited(files, edits.edits)).toEqual({ [unit("for.test.ts")]: source
    .replace('("for %i", (value) => {})', '("for %i", { timeout: timeLimit("interim10s") }, (value) => {})')
    .replace('("concurrent %i", () => {})', '("concurrent %i", { timeout: timeLimit("interim10s") }, () => {})') });
  expect(edits.listed).toEqual([]);
});

it("imports the class function where a file lacks it, by the file's own path and line ending, or names it as imported", () => {
  const bare = ['import { it } from "vitest";', "", 'it("bare", () => {});', ""].join("\r\n");
  const typed = ['import { it } from "vitest";', 'import { type TimeLimit } from "../helpers/time-limit.js";', "",
    "export const NONE: TimeLimit | undefined = undefined;", 'it("typed", () => {});', ""].join("\n");
  const aliased = ['import { it } from "vitest";', 'import { timeLimit as limit } from "../helpers/time-limit.js";', "",
    'it("aliased", () => {});', ""].join("\n");
  const deep = ['import { it } from "vitest";', "", 'it("deep", () => {});', ""].join("\n");
  const files = { ...base, [unit("bare.test.ts")]: bare, [unit("typed.test.ts")]: typed,
    [unit("aliased.test.ts")]: aliased, [unit("deep/nested.test.ts")]: deep };

  const { edits } = derive(files, Object.fromEntries([["bare.test.ts", "bare"], ["typed.test.ts", "typed"],
    ["aliased.test.ts", "aliased"], ["deep/nested.test.ts", "deep"]].map(([file = "", name = ""]) =>
    [unit(file), [[name, `it("${name}"`, 7000]]])));

  expect(edited(files, edits.edits)).toEqual({
    [unit("bare.test.ts")]: bare.replace('"vitest";\r\n', '"vitest";\r\nimport { timeLimit } from "../helpers/time-limit.js";\r\n')
      .replace("() => {})", '() => {}, timeLimit("interim10s"))'),
    [unit("typed.test.ts")]: typed.replace("{ type TimeLimit }", "{ type TimeLimit, timeLimit }")
      .replace("() => {})", '() => {}, timeLimit("interim10s"))'),
    [unit("aliased.test.ts")]: aliased.replace("() => {})", '() => {}, limit("interim10s"))'),
    [unit("deep/nested.test.ts")]: deep.replace('"vitest";\n', '"vitest";\nimport { timeLimit } from "../../helpers/time-limit.js";\n')
      .replace("() => {})", '() => {}, timeLimit("interim10s"))'),
  });
  expect(edits.listed).toEqual([]);
});

it("lists a default's slow case whose call has no body it can add a limit after, and edits nothing there", () => {
  const built = [vitest, classImport, "", "function makeBody(): () => void {", "  return () => {};", "}",
    'it("built", makeBody());', ""].join("\n");
  const files = { ...base, [unit("built.test.ts")]: built };

  const { edits } = derive(files, { [unit("built.test.ts")]: [["built", 'it("built"', 7000]] });

  expect(edits).toEqual({ readAt: indexedHead, edits: [], rewritten: [], added: [], listed: [{ reason: "no-place", id: `${unit("built.test.ts")}:7:1`,
    from: "interim5s", to: "interim10s", cases: [{ file: unit("built.test.ts"), fullName: "built" }] }] });
});

it("lists a default's slow case where the class function's name would not read back as it, and edits nothing there", () => {
  const taken = [vitest, "", "const timeLimit = 5;", 'it("taken", () => {}, );', ""].join("\n").replace(", )", ")");
  const shadowed = [vitest, classImport, "", 'describe("shadowed", () => {',
    "  const timeLimit = (name: string): string => name;", '  it("shadowed case", () => {});', "});", ""].join("\n");
  const files = { ...base, [unit("taken.test.ts")]: taken, [unit("shadowed.test.ts")]: shadowed };

  const { edits } = derive(files, { [unit("taken.test.ts")]: [["taken", 'it("taken"', 7000]],
    [unit("shadowed.test.ts")]: [["shadowed shadowed case", 'it("shadowed case"', 7000]] });

  expect(edits.edits).toEqual([]);
  expect(edits.listed.map(({ reason, id }) => [reason, id])).toEqual([
    ["unread", `${unit("shadowed.test.ts")}:6:3`], ["unread", `${unit("taken.test.ts")}:4:1`]]);
});

it("names a class above the table's top at a default's slow case's call, and returns it with the raises' classes once", () => {
  const above = [vitest, classImport, "", 'it("own", () => {}, timeLimit("interim90s"));', 'it("defaulted", () => {});',
    'it("slowest", () => {});', ""].join("\n");
  const files = { ...base, [unit("above.test.ts")]: above };

  const { input, edits } = derive(files, { [unit("above.test.ts")]: [["own", 'it("own"', 100_000],
    ["defaulted", 'it("defaulted"', 100_000], ["slowest", 'it("slowest"', 200_000]] });

  // the plan adds only the classes its raises take
  expect(input.plan.added.map(({ name }) => name)).toEqual(["derived160000ms"]);
  expect(edited(files, edits.edits)).toEqual({ [unit("above.test.ts")]: above.replace("interim90s", "derived160000ms")
    .replace('"defaulted", () => {}', '"defaulted", () => {}, timeLimit("derived160000ms")')
    .replace('"slowest", () => {}', '"slowest", () => {}, timeLimit("derived320000ms")') });
  expect(edits.added).toEqual([{ name: "derived160000ms", linuxMs: 160_000, added: true },
    { name: "derived320000ms", linuxMs: 320_000, added: true }]);
  expect(edits.listed).toEqual([]);
});

it("adds no class at a call whose slow case the default already gives the highest class the ceiling allows", () => {
  const files = { ...base, [unit("ceiling.test.ts")]: [vitest, "", 'it("too slow", () => {});', ""].join("\n") };

  const { input, edits } = derive(files, { [unit("ceiling.test.ts")]: [["too slow", 'it("too slow"', 10_000]] },
    { ...settings, ceilingMs: 5000 });

  expect(input.plan.listed).toContainEqual(expect.objectContaining({ kind: "default-case", outcome: "too-slow",
    needs: { name: "interim5s", linuxMs: 5000, added: false } }));
  expect(edits).toEqual({ readAt: indexedHead, edits: [], rewritten: [], added: [], listed: [] });
});

it("carries the checkout's head the index read, which the write checks, not the locating run's older head", () => {
  const files = { ...base, [unit("twins.test.ts")]: twins };
  const { input, edits } = derive(files, { [unit("twins.test.ts")]: [["pair", 'it("pair"', 100], ["twin", 'it("twin"', 40_000]] });
  const held: Record<string, string> = { ...files };
  // the file changed since the locating run's head, so only a check against the head the index read passes
  const tree = { head: () => indexedHead,
    differences: (commit: string) => commit === indexedHead ? [] : [unit("twins.test.ts")] };

  expect(input.mapping.locatingRun.headSha).not.toBe(indexedHead);
  expect(edits.readAt).toBe(indexedHead);
  expect(writeSourceEdits({ tree, files: { read: path => held[path], write: (path, text) => {
    held[path] = text;
  } }, ...edits })).toEqual({ outcome: "written", written: [unit("twins.test.ts")] });
  expect(held[unit("twins.test.ts")]).toBe(twins.replace('"twin", () => {}, timeLimit("interim30s")',
    '"twin", () => {}, timeLimit("interim60s")'));
});

it("rewrites an equal-value class in the first derivation and reads it back at its call", () => {
  const file = unit("twins.test.ts");
  const files = { ...base, [file]: twins };
  const { input } = derive(files, { [file]: [["pair", 'it("pair"', 100]] });
  const id = input.mapping.declarations.find(({ cases }) => cases.some(({ fullName }) => fullName === "pair"))?.id ?? "";
  const to = { name: "derived30000ms", linuxMs: 30_000, added: true };
  const plan = { raises: [{ id, from: "interim30s", to }], listed: [] };
  const result = planSourceEdits({ ...input, plan, firstDerivation: true });
  const after = edited(files, result.edits);

  expect(after).toEqual({ [file]: twins.replace("interim30s", to.name) });
  expect(result.rewritten).toEqual([{ id, className: to.name }]);
  expect(result.listed).toEqual([]);
  const index = indexTestSources({ port: portOf({ ...files, ...after }), defaultExclude: [],
    table: { ...table, classes: { ...table.classes, [to.name]: to.linuxMs } } });
  expect(index.registrations.find(({ title }) => title === "pair")?.limit?.source)
    .toMatchObject({ kind: "class", call: { className: to.name } });
});

it("replaces whole nested calls and removes only the nested imports whose uses were all rewritten", () => {
  const only = unit("only.test.ts");
  const shared = unit("shared.test.ts");
  const retained = unit("retained.test.ts");
  const typeQuery = unit("type-query.test.ts");
  const nestedImport = 'import { nestedRunLimit } from "../helpers/call-limit.js";';
  const sharedImport = 'import { CALL_LIMIT, nestedRunLimit as nested } from "../helpers/call-limit.js";';
  const keptImport = 'import { nestedRunLimit as nested, CALL_LIMIT } from "../helpers/call-limit.js";';
  const files = {
    ...base,
    [only]: [vitest, nestedImport, classImport, 'it("only", () => {}, nestedRunLimit(timeLimit("interim30s")));', ""]
      .join("\n"),
    [shared]: [vitest, sharedImport, classImport, 'it("shared", () => { void CALL_LIMIT; }, nested(timeLimit("interim30s")));',
      ""].join("\n"),
    [retained]: [vitest, keptImport, classImport,
      'it("renamed", () => { void CALL_LIMIT; }, nested(timeLimit("interim30s")));',
      'it("kept", () => {}, nested(timeLimit("interim30s")));', ""].join("\n"),
    [typeQuery]: [vitest, nestedImport, classImport, "export type Scale = typeof nestedRunLimit;",
      'it("type query", () => {}, nestedRunLimit(timeLimit("interim30s")));', ""].join("\n"),
  };
  const { input } = derive(files, {
    [only]: [["only", 'it("only"', 100]],
    [shared]: [["shared", 'it("shared"', 100]],
    [retained]: [["renamed", 'it("renamed"', 100], ["kept", 'it("kept"', 100]],
    [typeQuery]: [["type query", 'it("type query"', 100]],
  });
  const changes = input.mapping.declarations.flatMap(({ id, cases }) => {
    const name = cases[0]?.fullName;
    if (name === undefined) return [];
    const to = name === "kept" ? { name: "interim20s", linuxMs: 20_000, added: false }
      : { name: "derived90000ms", linuxMs: 90_000, added: true };
    return [{ id, from: "interim30s", to }];
  });
  const result = planSourceEdits({ ...input, plan: { raises: changes, listed: [] }, firstDerivation: true });
  const after = edited(files, result.edits);

  expect.soft(after[only]).toBe(files[only].replace(`${nestedImport}\n`, "")
    .replace('nestedRunLimit(timeLimit("interim30s"))', 'timeLimit("derived90000ms")'));
  expect.soft(after[shared]).toBe(files[shared].replace(sharedImport, sharedImport.replace(", nestedRunLimit as nested", ""))
    .replace('nested(timeLimit("interim30s"))', 'timeLimit("derived90000ms")'));
  expect.soft(after[retained]).toBe(files[retained].replace('nested(timeLimit("interim30s"))', 'timeLimit("derived90000ms")'));
  expect.soft(after[typeQuery]).toBe(files[typeQuery].replace('nestedRunLimit(timeLimit("interim30s"))',
    'timeLimit("derived90000ms")'));
  expect.soft(result.edits.filter(({ newText }) => newText === 'timeLimit("derived90000ms")')).toHaveLength(4);
  expect.soft(result.unwritten).toEqual([changes.find(({ to }) => to.name === "interim20s")?.id]);
  expect.soft(result.listed).toEqual([expect.objectContaining({ reason: "lowering", cases: [{ file: retained, fullName: "kept" }] })]);

  const index = indexTestSources({ port: portOf({ ...files, ...after }), defaultExclude: [],
    table: { ...table, classes: { ...table.classes, derived90000ms: 90_000 } } });
  expect(index.registrations.map(({ title, limit }) => [title, limit?.source.kind === "class" ? limit.source.call.className
    : limit?.source.kind])).toEqual([
    ["only", "derived90000ms"], ["renamed", "derived90000ms"], ["kept", "nested"], ["shared", "derived90000ms"],
    ["type query", "derived90000ms"],
  ]);
});

it("adds the class import for a placed first-derivation limit and reports the class that read back", () => {
  const file = unit("bare.test.ts");
  const bare = ['import { it } from "vitest";', 'it("needs more", () => {});', ""].join("\r\n");
  const files = { ...base, [file]: bare };
  const { input } = derive(files, { [file]: [["needs more", 'it("needs more"', 7000]] });
  const result = planSourceEdits({ ...input, firstDerivation: true });
  const after = edited(files, result.edits);

  expect.soft(after[file]).toBe(bare.replace('"vitest";', `"vitest";\r\n${classImport}`)
    .replace("() => {})", '() => {}, timeLimit("interim10s"))'));
  expect.soft(result).toMatchObject({ placedDefaultClasses: ["interim10s"], listed: [] });
  const index = indexTestSources({ port: portOf({ ...files, ...after }), table, defaultExclude: [] });
  expect(index.registrations.find(({ title }) => title === "needs more")?.limit?.source)
    .toMatchObject({ kind: "class", call: { className: "interim10s" } });
});

it("adds no case override when the rewritten default already takes its highest class", () => {
  const file = unit("slow.test.ts");
  const files = { ...base, [file]: [vitest, 'it("slow", () => {});'].join("\n") };
  const { input } = derive(files, { [file]: [["slow", 'it("slow"', 7000]] });
  const item = input.plan.listed.find(listing => listing.kind === "default-case");
  if (item?.kind !== "default-case") throw new Error("Expected a case needing more than its interim default");
  const to = { name: "derived10000ms", linuxMs: 10_000, added: true };
  const result = planSourceEdits({ ...input, firstDerivation: true,
    plan: { raises: [{ id: item.id, from: item.className, to }],
      listed: [{ ...item, outcome: "too-slow", needs: to }] } });

  expect(edited(files, result.edits)).toEqual({
    "vitest.config.ts": base["vitest.config.ts"]?.replace("interim5s", to.name),
  });
  expect(result.placedDefaultClasses).toEqual([]);
});
