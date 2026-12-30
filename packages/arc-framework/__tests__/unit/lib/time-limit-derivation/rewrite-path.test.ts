/** the runner's own rows mapped, fitted, rewritten into a copy of their files, and the copy collected again */
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startVitest, type Reporter, type TestCase } from "vitest/node";
import { compareText, type TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import { planRaises } from "../../../../src/lib/time-limit-derivation/raise.js";
import { mapRows } from "../../../../src/lib/time-limit-derivation/row-mapping.js";
import { planSourceEdits } from "../../../../src/lib/time-limit-derivation/source-edits.js";
import { indexTestSources, type Registration, type SourceIndexInput,
  type TestSourceIndex } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { isModulePath } from "../../../../src/lib/time-limit-derivation/source-modules.js";
import { packageSourceFiles } from "../../../../src/lib/time-limit-derivation/source-tree.js";
import { writeSourceEdits } from "../../../../src/lib/time-limit-derivation/source-writes.js";
import { packageSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";
import { LOCATION_FIXTURES, readLocationReport, type LocationReport } from "../../../helpers/time-limit-locations.js";
import { LINUX_REPORT, readNamedRun } from "../../../helpers/time-limit-runs.js";
import { timeLimit } from "../../../helpers/time-limit.js";

const packageRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const fixture = (name: string): string => `${LOCATION_FIXTURES}/${name}`;

// the copy's table, whose values are the checked-in table's, so the copy collects as the fixtures do
const table: SourceIndexInput["table"] = {
  classes: { derived5767ms: 5767, derived12975ms: 12_975, derived19462ms: 19_462, derived29193ms: 29_193,
    derived43790ms: 43_790 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [{ wrapper: "registerNow", module: fixture("register.ts"), declaration: "REGISTERED_LIMIT",
    declarationModule: fixture("register.ts") }],
};
const settings: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 1, margin: 1.2, classRatio: 2, ceilingMs: 1_000_000 };

// the passing durations given to the runner's rows: a case, a table call, a wrapper's binding and a suite that need a
// higher class, and cases of the project default that need their own, one in a file that does not import the function
const durations: Readonly<Record<string, number>> = {
  "same-line call": 7000, "array each a": 12_000, "array each b": 100, "registered now": 11_000,
  "suite with a limit inherits the suite limit": 18_000, "first on its line": 5000, "one-line each 1": 4500,
  "one-line each 2": 9000, "suite without a limit inherits the project default": 5000, "takes the default": 7000,
  "takes the default with options": 7000,
};

/** a collected case: its package-relative file, its full name as the JSON reporter joins it, location and limit */
interface Collected {
  readonly file: string;
  readonly fullName: string;
  readonly location?: { readonly line: number; readonly column: number };
  readonly timeout?: number;
}

let root: string;
let copy: string;

// a package-shaped copy: the fixtures, the class function and its module, the small table, and a config whose one
// project collects the fixtures under Vitest's own defaults, which the copy is collected with
beforeAll(() => {
  // the runner names a module by its real path, which a temporary directory's spelling need not be
  root = realpathSync(mkdtempSync(join(tmpdir(), "arc-time-limit-rewrite-")));
  copy = join(root, "packages", "arc-framework");
  const copied = [...packageSourcePort(packageRoot).list(LOCATION_FIXTURES).filter(path => isModulePath(path)
    && !path.includes("/node_modules/")), "__tests__/helpers/time-limit.ts", "src/lib/test-cost/time-limit.ts"];
  for (const path of copied) {
    mkdirSync(dirname(join(copy, path)), { recursive: true });
    cpSync(join(packageRoot, path), join(copy, path));
  }
  writeFileSync(join(copy, "__tests__/helpers/time-limits.json"), JSON.stringify({ classes: table.classes,
    factors: table.factors }));
  writeFileSync(join(copy, "vitest.config.ts"), [
    'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
    `export default { test: { projects: [{ test: { name: "fixtures", include: ["${LOCATION_FIXTURES}/*.test.ts"],`,
    '  testTimeout: timeLimit("derived5767ms"), hookTimeout: timeLimit("derived12975ms") } }] } };', ""].join("\n"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function fullName(test: TestCase): string {
  const titles = [test.name];
  for (let parent = test.parent; parent.type === "suite"; parent = parent.parent) titles.unshift(parent.name);
  return titles.join(" ");
}

// collect the copy's fixtures with the installed Vitest, keeping each case's location and the limit it runs under
async function collect(): Promise<Collected[]> {
  const collected: Collected[] = [];
  const reporter: Reporter = { onTestRunEnd: modules => {
    for (const module of modules) {
      for (const test of module.children.allTests()) {
        collected.push({ file: relative(copy, module.moduleId).replaceAll("\\", "/"), fullName: fullName(test),
          ...test.location === undefined ? {} : { location: test.location },
          ...test.options.timeout === undefined ? {} : { timeout: test.options.timeout } });
      }
    }
  } };
  const vitest = await startVitest("test", [], { config: false, root: copy, include: [`${LOCATION_FIXTURES}/*.test.ts`],
    includeTaskLocation: true, allowOnly: true, watch: false, reporters: [reporter], pool: "threads", maxWorkers: 1 });
  await vitest.close();
  return collected.sort((left, right) => compareText(left.file, right.file) || compareText(left.fullName, right.fullName));
}

// the runner's checked-in report, each row given its duration, read as a named run's Linux report
function withDurations(report: LocationReport): string {
  return JSON.stringify({ testResults: report.testResults.map(({ name, assertionResults }) => ({ name,
    assertionResults: assertionResults.map(row => ({ ...row, ...durations[row.fullName] === undefined ? {}
      : { duration: durations[row.fullName] } })) })) });
}

function index(): TestSourceIndex {
  return indexTestSources({ port: packageSourcePort(copy), table, defaultExclude: [] });
}

// a registration by its place among its file's, which no edit moves, with the limit it declares or inherits
function described(found: TestSourceIndex): Map<string, string> {
  const ordinals = new Map<string, number>();
  const limit = ({ limit: own, inherits, wrapper }: Registration): string => {
    const source = own?.source ?? (inherits !== undefined && "source" in inherits ? inherits.source : undefined)
      ?? wrapper?.declaration;
    const className = source?.kind === "class" ? source.call.className : source?.kind ?? inherits?.from ?? "none";
    return `${own === undefined ? inherits?.from ?? "wrapper" : `own ${own.form}`} ${className}`;
  };
  return new Map(found.registrations.map(registration => {
    const ordinal = ordinals.get(registration.file) ?? 0;
    ordinals.set(registration.file, ordinal + 1);
    const { file, kind, name, title = "" } = registration;
    return [registration.id, `${file.slice(LOCATION_FIXTURES.length + 1)}#${ordinal} ${kind} ${name} ${title}: ${limit(registration)}`];
  }));
}

it("writes the classes the runner's rows need into the copy, which collects with them and every other limit unchanged", async () => {
  const before = index();
  const reading = readNamedRun({ [LINUX_REPORT]: withDurations(await readLocationReport()) });
  const mapping = mapRows({ reading, index: before, changes: { changed: () => new Set() }, locatingRunId: "300" });
  const plan = planRaises({ cases: reading.cases, table, settings, declarations: mapping.declarations, pairs: [],
    nameClass: linuxMs => `derived${linuxMs}ms` });
  const port = packageSourcePort(copy);
  // the checkout's head when the index read the copy, which the locating run's head need not be
  const readAt = "c".repeat(40);
  const edits = planSourceEdits({ plan, mapping, index: before, port, table, readAt });
  const collectedBefore = await collect();

  expect(edits.listed).toEqual([]);
  expect(writeSourceEdits({ tree: { head: () => readAt, differences: () => [] }, files: packageSourceFiles(copy),
    ...edits })).toEqual({ outcome: "written", written: ["cases.test.ts", "defaults.test.ts", "register.ts",
    "suites.test.ts"].map(fixture) });
  const after = index();
  const collectedAfter = await collect();

  // the raised declarations name their new class, each default's slow case its own, and nothing else changed
  const was = described(before);
  const now = [...described(after).values()];
  expect([...was.values()].flatMap((line, at) => line === now[at] ? [] : [`${line} -> ${now[at]?.split(": ")[1]}`]))
    .toEqual([
      "cases.test.ts#0 case it same-line call: own positional derived5767ms -> own positional derived12975ms",
      "cases.test.ts#1 case it first on its line: default derived5767ms -> own positional derived12975ms",
      "cases.test.ts#6 case it array each %s: own positional derived12975ms -> own positional derived19462ms",
      "cases.test.ts#7 case it one-line each %i: default derived5767ms -> own positional derived12975ms",
      "defaults.test.ts#0 case it takes the default: default derived5767ms -> own positional derived12975ms",
      "defaults.test.ts#1 case it takes the default with options: default derived5767ms -> own option derived12975ms",
      "register.ts#0 case it : own positional derived12975ms -> own positional derived19462ms",
      "register.ts#2 case it case in a helper's suite: own positional derived12975ms -> own positional derived19462ms",
      "suites.test.ts#0 suite describe suite with a limit: own positional derived19462ms -> own positional derived29193ms",
      "suites.test.ts#2 case it inherits the suite limit: suite derived19462ms -> suite derived29193ms",
      "suites.test.ts#4 suite describe nested without a limit: suite derived19462ms -> suite derived29193ms",
      "suites.test.ts#5 case it inherits through the nested suite: suite derived19462ms -> suite derived29193ms",
      "suites.test.ts#9 case it inherits the project default: default derived5767ms -> own positional derived12975ms",
      "wrapped.test.ts#0 wrapper registerNow : wrapper derived12975ms -> wrapper derived19462ms",
    ]);
  // the copy collects with every case's limit as the edits give it, and every other as it was
  const limits = (cases: readonly Collected[]): Map<string, number | undefined> =>
    new Map(cases.map(({ file, fullName: name, timeout }) => [`${file.slice(LOCATION_FIXTURES.length + 1)} ${name}`, timeout]));
  const limitsBefore = limits(collectedBefore);
  expect([...limits(collectedAfter)].filter(([key, timeout]) => limitsBefore.get(key) !== timeout)
    .map(([key, timeout]) => `${key}: ${limitsBefore.get(key)} -> ${timeout}`)).toEqual([
    "cases.test.ts array each a: 12975 -> 19462",
    "cases.test.ts array each b: 12975 -> 19462",
    "cases.test.ts first on its line: 5000 -> 12975",
    "cases.test.ts one-line each 1: 5000 -> 12975",
    "cases.test.ts one-line each 2: 5000 -> 12975",
    "cases.test.ts same-line call: 5767 -> 12975",
    "defaults.test.ts takes the default: 5000 -> 12975",
    "defaults.test.ts takes the default with options: 5000 -> 12975",
    "suites.test.ts suite with a limit inherits the suite limit: 19462 -> 29193",
    "suites.test.ts suite with a limit nested without a limit inherits through the nested suite: 19462 -> 29193",
    "suites.test.ts suite without a limit inherits the project default: 5000 -> 12975",
    "wrapped.test.ts registered later case in a helper's suite: 12975 -> 19462",
    "wrapped.test.ts registered now: 12975 -> 19462",
  ]);
  // every row still locates to the same registration, though an inserted limit and an import move some locations
  const located = (found: TestSourceIndex, cases: readonly Collected[]): string[] => {
    const lines = described(found);
    return cases.map(({ file, fullName: name, location }) => {
      const at = location === undefined ? undefined : found.locate(file, location);
      return `${name}: ${at?.found === "registration" ? lines.get(at.registration.id)?.split(":")[0] : at?.found ?? "unlocated"}`;
    });
  };
  expect(collectedAfter.map(({ file, fullName: name }) => [file, name])).toEqual(
    collectedBefore.map(({ file, fullName: name }) => [file, name]));
  expect(located(after, collectedAfter)).toEqual(located(before, collectedBefore));
  expect(collectedAfter.filter((test, at) => test.location?.line !== collectedBefore[at]?.location?.line
    || test.location?.column !== collectedBefore[at]?.location?.column).map(({ fullName: name }) => name)).toEqual([
    "second on its line", "takes the default", "takes the default with options"]);
}, timeLimit("derived65685ms"));
