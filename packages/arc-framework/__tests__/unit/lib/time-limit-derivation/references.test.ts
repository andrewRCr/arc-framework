import { REPORT_ARCHIVE_DIGEST } from "../../../helpers/time-limit-runs.js";
/** a declaration named by a reference that survives a line shift, and resolved to exactly one declaration or a stop */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { DerivationPort } from "../../../../src/lib/time-limit-derivation/github.js";
import { readDerivation } from "../../../../src/lib/time-limit-derivation/reading.js";
import { referenceOf, resolveReference } from "../../../../src/lib/time-limit-derivation/references.js";
import { resolveReview } from "../../../../src/lib/time-limit-derivation/reviewed-limits.js";
import { mapRows, type RowMapping } from "../../../../src/lib/time-limit-derivation/row-mapping.js";
import { indexTestSources, type SourceIndexInput,
  type TestSourceIndex } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { packageSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";
import { NESTED_HELPER_PATH, NESTED_HELPER_SOURCE } from "../../../helpers/time-limit-fixture-helpers.js";

const disk = packageSourcePort(fileURLToPath(new URL("../../../../", import.meta.url)));
const file = "__tests__/integration/references.test.ts";
const table: SourceIndexInput["table"] = {
  classes: { interim10s: 10_000, interim20s: 20_000, interim30s: 30_000 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [],
};
const config = [
  'import { defineConfig } from "vitest/config";',
  'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
  'export default defineConfig({ test: { projects: [{ test: { name: "integration", include: ["__tests__/integration/*.test.ts"],',
  '  testTimeout: timeLimit("interim30s"), hookTimeout: timeLimit("interim10s") } }] } });',
].join("\n");
const header = ['import { afterAll, describe, it } from "vitest";', 'import { timeLimit } from "../helpers/time-limit.js";'];
const original = [...header,
  'const SHARED_MS = timeLimit("interim30s");',
  'afterAll(() => {}, timeLimit("interim10s"));',
  'it("named", () => {}, SHARED_MS);',
  'it.each(["a", "b"])("call %s", () => {}, timeLimit("interim20s"));',
].join("\n");

interface Mapped {
  readonly index: TestSourceIndex;
  readonly mapping: RowMapping;
}

// the 1-based line and column where a needle first appears, as the runner records a call's location
function where(source: string, needle: string): { line: number; column: number } {
  const before = source.slice(0, source.indexOf(needle)).split("\n");
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
}

// the source indexed and mapped through a locating run whose rows sit where the runner locates each name's call
function mapped(source: string, rows: Readonly<Record<string, string>>): Mapped {
  const files: Record<string, string> = { "vitest.config.ts": config, [file]: source };
  files["__tests__/helpers/time-limit.ts"] = disk.read("__tests__/helpers/time-limit.ts") ?? "";
  files[NESTED_HELPER_PATH] = NESTED_HELPER_SOURCE;
  const index = indexTestSources({ port: { list: directory => Object.keys(files).filter(path => path.startsWith(`${directory}/`)),
    read: path => files[path] }, table, defaultExclude: [] });
  const report = JSON.stringify({ testResults: [{ name: `packages/arc-framework/${file}`,
    assertionResults: Object.entries(rows).map(([fullName, needle]) => ({ fullName, status: "passed", failureMessages: [],
      location: where(source, needle) })) }] });
  const run = { id: "300", path: ".github/workflows/full-portability.yml", head_branch: "main", head_sha: "3".repeat(40),
    event: "workflow_dispatch", status: "completed", run_attempt: 1 };
  const port: DerivationPort = { nightlies: () => [], run: () => run,
    artifacts: () => [{ name: "full-portability-report-Linux-1-1", expired: false, digest: REPORT_ARCHIVE_DIGEST }],
    download: (_, artifacts) => new Map(artifacts.map(({ name }) => [name, { report }])) };
  const reading = readDerivation({ nights: 0, namedRuns: [{ id: "300", kind: "dispatch" }] }, [], port);
  return { index, mapping: mapRows({ reading, index, changes: { changed: () => new Set() }, locatingRunId: "300" }) };
}

const rows = { named: 'it("named"', "call a": '("call %s"', "call b": '("call %s"' };

function siteOf(source: string, needle: string): string {
  const { line, column } = where(source, needle);
  return `${file}:${line}:${column}`;
}

describe("a declaration's reference", () => {
  it("names a binding by its file and name, an unnamed call by its file and its cases' full names, and refuses the rest", () => {
    const { mapping } = mapped(original, rows);

    expect(referenceOf(siteOf(original, 'timeLimit("interim30s")'), mapping)).toEqual({
      reference: { kind: "binding", file, name: "SHARED_MS" } });
    expect(referenceOf(siteOf(original, 'timeLimit("interim20s")'), mapping)).toEqual({
      reference: { kind: "call", file, cases: ["call a", "call b"] } });
    // a hook's own limit and a project default carry neither a named binding nor cases of their own
    expect(referenceOf(siteOf(original, 'timeLimit("interim10s")'), mapping)).toEqual({ refused: "hook" });
    expect(referenceOf(`vitest.config.ts:${where(config, 'timeLimit("interim30s")').line}:16`, mapping))
      .toEqual({ refused: "default" });
    // a helper's or a test body's limit the index knows no declaration at
    expect(referenceOf(`${file}:1:1`, mapping)).toEqual({ refused: "unnamed" });
  });
});

describe("resolving a reference", () => {
  const binding = { kind: "binding", file, name: "SHARED_MS" } as const;
  const call = { kind: "call", file, cases: ["call a", "call b"] } as const;

  it("resolves a binding to the literal the unscaled limit declares", () => {
    const source = original + '\nimport { unscaledTimeLimit } from "../helpers/time-limit.js";'
      + '\nconst FIXED = unscaledTimeLimit(7_319);';
    const { index, mapping } = mapped(source, rows);

    expect(resolveReference({ kind: "binding", file, name: "FIXED" }, index, mapping))
      .toEqual({ found: "fixed", id: `${file}#FIXED`, ms: 7_319 });
  });

  it("resolves a fixed pair side from source and leaves its floor reference unresolved", () => {
    const source = original + '\nimport { unscaledTimeLimit } from "../helpers/time-limit.js";'
      + '\nconst FIXED = unscaledTimeLimit(37_319);';
    const { index, mapping } = mapped(source, rows);
    const fixed = { kind: "binding", file, name: "FIXED" } as const;
    const revision = "3".repeat(40);
    const reviewed = resolveReview({
      floors: [{ reference: fixed, platform: "linux", effectiveMs: 20_000, revision }],
      reviewedInputs: [{ kind: "pair", outer: fixed, inner: binding, platforms: ["linux"], revision }],
    }, index, mapping);

    expect(reviewed.pairs).toEqual([{
      outer: { fixed: `${file}#FIXED`, ms: 37_319 }, inner: `${file}:3:19`, platforms: ["linux"],
    }]);
    expect(reviewed.unresolved).toEqual([
      { kind: "unresolved-reference", input: "floor", reference: fixed, found: "fixed", ms: 37_319 },
    ]);
  });

  it("resolves each reference to its declaration after a line shift", () => {
    const shifted = `/** cases a reference names */\n\n${original}`;
    const { index, mapping } = mapped(shifted, rows);

    expect([resolveReference(binding, index, mapping), resolveReference(call, index, mapping)]).toEqual([
      { found: "one", id: siteOf(shifted, 'timeLimit("interim30s")') },
      { found: "one", id: siteOf(shifted, 'timeLimit("interim20s")') },
    ]);
  });

  it("resolves to none once the binding or the call is gone, and to several once the call is split or the name repeats", () => {
    const deleted = original.replace("SHARED_MS", "RENAMED_MS").replace("SHARED_MS", "RENAMED_MS")
      .replace(/\nit\.each.*$/u, "");
    const split = original.replace(/it\.each.*$/u, 'it("call a", () => {}, timeLimit("interim20s"));\n'
      + 'it("call b", () => {}, timeLimit("interim20s"));');
    const repeated = [...header,
      'describe("x", () => { const SHARED_MS = timeLimit("interim30s"); it("x", () => {}, SHARED_MS); });',
      'describe("y", () => { const SHARED_MS = timeLimit("interim20s"); it("y", () => {}, SHARED_MS); });'].join("\n");
    const gone = mapped(deleted, { named: 'it("named"' });
    // one of the call's cases deleted, so the call no longer registers every case the reference names
    const trimmed = mapped(original.replace('["a", "b"]', '["a"]'), { named: 'it("named"', "call a": '("call %s"' });
    const apart = mapped(split, { named: 'it("named"', "call a": 'it("call a"', "call b": 'it("call b"' });
    const twice = mapped(repeated, { "x x": 'it("x"', "y y": 'it("y"' });

    expect([resolveReference(binding, gone.index, gone.mapping), resolveReference(call, gone.index, gone.mapping)])
      .toEqual([{ found: "none" }, { found: "none" }]);
    expect(resolveReference(call, trimmed.index, trimmed.mapping)).toEqual({ found: "none" });
    expect(resolveReference(call, apart.index, apart.mapping)).toEqual({ found: "several",
      ids: [siteOf(split, 'timeLimit("interim20s")'), `${file}:${where(split, 'it("call b"').line}:${
        where(split, 'it("call b"').column + 'it("call b", () => {}, '.length}`] });
    expect(resolveReference(binding, twice.index, twice.mapping)).toEqual({ found: "several", ids: [
      siteOf(repeated, 'timeLimit("interim30s")'), siteOf(repeated, 'timeLimit("interim20s")')] });
  });
});
