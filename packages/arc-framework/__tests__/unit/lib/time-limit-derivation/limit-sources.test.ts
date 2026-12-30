/** each registration's limit resolved to the editable site that sets its class */
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import type { LimitSite, LimitSource } from "../../../../src/lib/time-limit-derivation/limit-sources.js";
import { indexTestSources, type SourceIndexInput } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { packageSourcePort, type TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";
import { NESTED_HELPER_PATH, NESTED_HELPER_SOURCE } from "../../../helpers/time-limit-fixture-helpers.js";

const packageRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const disk = packageSourcePort(packageRoot);
const helpers = ["__tests__/helpers/time-limit.ts"];
const table: SourceIndexInput["table"] = {
  classes: { interim5s: 5000, interim30s: 30_000, interim60s: 60_000, interim90s: 90_000 },
  factors: { linux: 1, win32: 1.5, darwin: 1 },
  wrappers: [],
};
const imports = [
  'import { it } from "vitest";',
  'import { timeLimit, unscaledTimeLimit } from "../helpers/time-limit.js";',
  'import { nestedRunLimit } from "../helpers/call-limit.js";',
];

function memoryPort(files: Readonly<Record<string, string>>): TestSourcePort {
  const all: Readonly<Record<string, string>> = { ...Object.fromEntries(helpers.map(path => [path, disk.read(path) ?? ""])),
    [NESTED_HELPER_PATH]: NESTED_HELPER_SOURCE, ...files };
  return { list: directory => Object.keys(all).filter(path => path.startsWith(`${directory}/`)), read: path => all[path] };
}

function site(source: LimitSite): string {
  if (source.kind === "class") return `${source.call.className} at ${source.call.line}:${source.call.column}`;
  if (source.kind === "checked") return `checked ${source.valueMs ?? "?"} at ${source.call.line}:${source.call.column}`;
  const { linux, win32, darwin } = source.effectiveMs;
  return `nested ${source.inner.className} at ${source.inner.line}:${source.inner.column} ${linux}/${win32}/${darwin}`;
}

function summary(source: LimitSource | undefined): string {
  if (source === undefined) return "none";
  const through = source.through.length === 0 ? "" : ` through ${source.through.map(({ id }) => id).join(", ")}`;
  if (source.kind === "unresolved") return `unresolved ${source.reason} at ${source.at.line}:${source.at.column}${through}`;
  if (source.kind === "candidates") return `candidates ${source.candidates.map(site).join("; ")}${through}`;
  return `${site(source)}${through}`;
}

function sources(files: Readonly<Record<string, string>>, file: string): string[] {
  const index = indexTestSources({ port: memoryPort(files), table, defaultExclude: [] });
  return index.registrations.filter(registration => registration.file === file)
    .map(({ title, limit }) => `${title ?? ""}: ${summary(limit?.source)}`);
}

// the 1-based line and column where a needle first appears in a source after an earlier needle, as `line:column`
function where(source: string, needle: string, after = ""): string {
  const offset = source.indexOf(needle, after === "" ? 0 : source.indexOf(after) + after.length);
  if (offset < 0) throw new Error(`Missing ${needle}`);
  const lines = source.slice(0, offset).split("\n");
  return `${lines.length}:${(lines.at(-1)?.length ?? 0) + 1}`;
}

it("finds a class call at the call and through a name bound to one in the same file", () => {
  const file = "__tests__/unit/named.test.ts";
  const source = [...imports,
    'const LIMIT = timeLimit("interim30s");',
    "const ALIAS = LIMIT;",
    'it("at the call", () => {}, timeLimit("interim5s"));',
    'it("bound", () => {}, LIMIT);',
    'it("aliased", () => {}, ALIAS as typeof LIMIT);',
  ].join("\n");
  const bound = where(source, 'timeLimit("interim30s")');

  expect(sources({ [file]: source }, file)).toEqual([
    `at the call: interim5s at ${where(source, 'timeLimit("interim5s")')}`,
    `bound: interim30s at ${bound} through ${file}#LIMIT`,
    `aliased: interim30s at ${bound} through ${file}#ALIAS, ${file}#LIMIT`,
  ]);
});

it("follows a name through imports, renamed re-exports and star re-exports to another file's class call", () => {
  const file = "__tests__/e2e/imported.e2e.test.ts";
  const lifecycle = 'import { timeLimit } from "./time-limit.js";\nexport const LIFECYCLE_MS = timeLimit("interim90s");\n';
  const other = 'import { timeLimit } from "./time-limit.js";\nconst OTHER_MS = timeLimit("interim60s");\nexport { OTHER_MS };\n';
  const files = {
    "__tests__/helpers/lifecycle.ts": lifecycle,
    "__tests__/helpers/limits.ts": 'export { LIFECYCLE_MS as SHARED_MS } from "./lifecycle.js";\nexport * from "./other.js";\n',
    "__tests__/helpers/other.ts": other,
    [file]: [...imports, 'import { SHARED_MS, OTHER_MS as RENAMED } from "../helpers/limits.js";',
      'it("renamed re-export", () => {}, SHARED_MS);', 'it("star re-export", () => {}, RENAMED);'].join("\n"),
  };

  expect(sources(files, file)).toEqual([
    `renamed re-export: interim90s at ${where(lifecycle, "timeLimit(", "=")} through __tests__/helpers/lifecycle.ts#LIFECYCLE_MS`,
    `star re-export: interim60s at ${where(other, "timeLimit(", "=")} through __tests__/helpers/other.ts#OTHER_MS`,
  ]);
});

it("resolves nestedRunLimit to its inner class call with today's effective limits, Windows times three", () => {
  const file = "__tests__/integration/nested.test.ts";
  const source = [...imports,
    'const CALL_MS = timeLimit("interim30s");',
    "const NESTED_MS = nestedRunLimit(CALL_MS);",
    'it("inline", () => {}, nestedRunLimit(timeLimit("interim60s")));',
    'it("bound", () => {}, NESTED_MS);',
    'it("two arguments", () => {}, nestedRunLimit(CALL_MS, "win32"));',
  ].join("\n");

  // 1.5 on Windows, then three times that
  expect(sources({ [file]: source }, file)).toEqual([
    `inline: nested interim60s at ${where(source, 'timeLimit("interim60s")')} 60000/270000/60000`,
    `bound: nested interim30s at ${where(source, 'timeLimit("interim30s")')} 30000/135000/30000 through ${file}#NESTED_MS, `
      + `${file}#CALL_MS`,
    `two arguments: unresolved nested-argument at ${where(source, "nestedRunLimit(CALL_MS,")}`,
  ]);
});

it("marks a limit a test checks as fixed, and lists every candidate of a conditional without evaluating it", () => {
  const file = "__tests__/integration/branches.test.ts";
  const source = [...imports,
    'const FIXTURE_MS = process.platform === "win32" ? timeLimit("interim60s") : timeLimit("interim30s");',
    'it("checked", () => {}, unscaledTimeLimit(7_319));',
    'it("conditional at the call", () => {}, flag ? timeLimit("interim60s") : timeLimit("interim30s"));',
    'it("conditional binding", () => {}, FIXTURE_MS);',
    'it("fallback", () => {}, FIXTURE_MS ?? timeLimit("interim5s"));',
  ].join("\n");
  const call = 'it("conditional at the call"';
  const bound = `interim60s at ${where(source, 'timeLimit("interim60s")')}; interim30s at ${where(source, 'timeLimit("interim30s")')}`;

  expect(sources({ [file]: source }, file)).toEqual([
    `checked: checked 7319 at ${where(source, "unscaledTimeLimit(7")}`,
    `conditional at the call: candidates interim60s at ${where(source, 'timeLimit("interim60s")', call)}; interim30s at `
      + where(source, 'timeLimit("interim30s")', call),
    `conditional binding: candidates ${bound} through ${file}#FIXTURE_MS`,
    `fallback: candidates ${bound}; interim5s at ${where(source, 'timeLimit("interim5s")')} through ${file}#FIXTURE_MS`,
  ]);
});

it("names why a limit resolves to no site", () => {
  const file = "__tests__/unit/unresolved.test.ts";
  const source = [...imports,
    'import { MISSING } from "../helpers/absent.js";',
    'import { NOT_EXPORTED } from "../helpers/time-limit.js";',
    'let mutable = timeLimit("interim5s");',
    'function local(limit: number) { it("parameter", () => {}, limit); }',
    "function timeLimitLookalike(name: string) { return name.length; }",
    'it("literal", () => {}, 30_000);',
    'it("member", () => {}, limits.case);',
    'it("arithmetic", () => {}, timeLimit("interim5s") * 2);',
    'it("unknown class", () => {}, timeLimit("interim7s"));',
    'it("class argument", () => {}, timeLimit(name));',
    'it("other call", () => {}, timeLimitLookalike("interim5s"));',
    'it("mutable", () => {}, mutable);',
    'it("missing module", () => {}, MISSING);',
    'it("missing export", () => {}, NOT_EXPORTED);',
    'it("unbound", () => {}, UNDECLARED);',
    'it("a branch unresolved", () => {}, flag ? timeLimit("interim5s") : 5000);',
    "local(1);",
  ].join("\n");

  expect(sources({ [file]: source }, file)).toEqual([
    `parameter: unresolved parameter at ${where(source, "limit)")}`,
    `literal: unresolved literal at ${where(source, "30_000")}`,
    `member: unresolved member at ${where(source, "limits.case")}`,
    `arithmetic: unresolved expression at ${where(source, 'timeLimit("interim5s") * 2')}`,
    `unknown class: unresolved unknown-class at ${where(source, 'timeLimit("interim7s")')}`,
    `class argument: unresolved class-argument at ${where(source, "timeLimit(name)")}`,
    `other call: unresolved call at ${where(source, 'timeLimitLookalike("')}`,
    `mutable: unresolved mutable at ${where(source, "mutable =")} through ${file}#mutable`,
    `missing module: unresolved module at ${where(source, "MISSING)")}`,
    `missing export: unresolved export at ${where(source, "NOT_EXPORTED)")}`,
    `unbound: unresolved unbound at ${where(source, "UNDECLARED")}`,
    `a branch unresolved: unresolved literal at ${where(source, "5000)")}`,
  ]);
});
