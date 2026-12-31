/** the source index over the package's own tests and Vitest config, held to what any tree it indexes must satisfy */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { beforeAll, expect, it } from "vitest";
import { configDefaults } from "vitest/config";
import { scanClassCalls } from "../../src/lib/time-limit-derivation/class-calls.js";
import { declarationSites, spotId } from "../../src/lib/time-limit-derivation/declarations.js";
import { resolveReference } from "../../src/lib/time-limit-derivation/references.js";
import { resolveReview } from "../../src/lib/time-limit-derivation/reviewed-limits.js";
import type { MappedDeclaration } from "../../src/lib/time-limit-derivation/row-mapping.js";
import { isModulePath } from "../../src/lib/time-limit-derivation/source-modules.js";
import { indexTestSources, TEST_DIRECTORY, type Registration, type SourceIndexInput,
  type TestSourceIndex } from "../../src/lib/time-limit-derivation/source-index.js";
import { readTableFile } from "../../src/lib/time-limit-derivation/table-file.js";
import { packageSourcePort } from "../../src/lib/time-limit-derivation/test-sources.js";
import { projectMembership } from "../../src/lib/time-limit-derivation/vitest-projects.js";
import { timeLimit } from "../helpers/time-limit.js";

const port = packageSourcePort(fileURLToPath(new URL("../../", import.meta.url)));
const table = JSON.parse(readFileSync(new URL("../helpers/time-limits.json", import.meta.url), "utf8")) as
  SourceIndexInput["table"];
let index: TestSourceIndex;
let byId: ReadonlyMap<string, Registration>;

beforeAll(() => {
  index = indexTestSources({ port, table, defaultExclude: configDefaults.exclude });
  byId = new Map(index.registrations.map(registration => [registration.id, registration]));
}, timeLimit("derived65685ms"));

const classBindings = [
  ["__tests__/helpers/store/read-only-git-remote.ts", "GIT_DAEMON_READY_LIMIT", "derived5767ms"],
  ["__tests__/helpers/removal-sweep.ts", "SWEEP_FINISH_LIMIT", "derived98527ms"],
  ["__tests__/integration/gate-qualification.test.ts", "PREPARATION_POLL_LIMIT", "derived8650ms"],
  ["__tests__/integration/helpers/store-process-time-limits.test.ts", "REF_WRITER_LIMIT", "derived65685ms"],
  ["__tests__/integration/helpers/store-process-time-limits.test.ts", "MALFORMED_REPORT_BOUND", "derived5767ms"],
  ["__tests__/helpers/project-time-limits.ts", "INTEGRATION_HOOK_TIMEOUT", "derived748183ms"],
  ["__tests__/helpers/project-time-limits.ts", "UNIT_HOOK_TIMEOUT", "derived748183ms"],
  ["__tests__/helpers/project-time-limits.ts", "E2E_HOOK_TIMEOUT", "derived748183ms"],
] as const;

it.each(classBindings)("%s names %s at a unique %s declaration", (file, name, className) => {
  const source = index.bindings.find(({ binding }) => binding.file === file && binding.name === name)?.source;
  expect(source?.kind).toBe("class");
  if (source?.kind !== "class") return;
  expect(source.call).toMatchObject({ file, className });
  expect(resolveReference({ kind: "binding", file, name }, index, { declarations: [] }))
    .toEqual({ found: "one", id: spotId(source.call) });
});

it("resolves the stalled preparation case's controller deadline to its fixed value", () => {
  const reference = { kind: "binding", file: "__tests__/integration/gate-qualification.test.ts",
    name: "CONTROLLER_DEADLINE" } as const;
  expect(resolveReference(reference, index, { declarations: [] }))
    .toEqual({ found: "fixed", id: `${reference.file}#CONTROLLER_DEADLINE`, ms: 10_000 });
});

it("resolves the controller deadline over the preparation poll's declaration on Linux", () => {
  const file = "__tests__/integration/gate-qualification.test.ts";
  const outer = { kind: "binding", file, name: "CONTROLLER_DEADLINE" } as const;
  const inner = { kind: "binding", file, name: "PREPARATION_POLL_LIMIT" } as const;
  const source = index.bindings.find(({ binding }) => binding.file === file && binding.name === inner.name)?.source;
  if (source?.kind !== "class") throw new Error("Expected the preparation poll to name a class");

  const reviewed = resolveReview({ floors: [], reviewedInputs: [
    { kind: "pair", outer, inner, platforms: ["linux"], revision: "a".repeat(40) },
  ] }, index, { declarations: [] });

  expect(reviewed.unresolved).toEqual([]);
  expect(reviewed.pairs).toEqual([{
    outer: { fixed: `${file}#CONTROLLER_DEADLINE`, ms: 10_000 }, inner: spotId(source.call), platforms: ["linux"],
  }]);
});

it("resolves CALL_LIMIT and NESTED_CALL_LIMIT to different declarations", () => {
  const file = "__tests__/helpers/call-limit.ts";
  const ordinary = resolveReference({ kind: "binding", file, name: "CALL_LIMIT" }, index, { declarations: [] });
  const nested = resolveReference({ kind: "binding", file, name: "NESTED_CALL_LIMIT" }, index, { declarations: [] });
  expect([ordinary.found, nested.found]).toEqual(["one", "one"]);
  expect(nested).not.toEqual(ordinary);
});

it.each([
  ["integration", "INTEGRATION"],
  ["integration-timing", "INTEGRATION"],
  ["integration-bursts", "INTEGRATION"],
  ["unit", "UNIT"],
  ["unit-mocks", "UNIT"],
  ["e2e", "E2E"],
])("takes the %s case and hook defaults through the %s bindings", (project, prefix) => {
  const file = "__tests__/helpers/project-time-limits.ts";
  const defaults = index.projects?.find(({ name }) => name === project);
  for (const [name, source] of [
    [`${prefix}_CASE_TIMEOUT`, defaults?.testTimeout],
    [`${prefix}_HOOK_TIMEOUT`, defaults?.hookTimeout],
  ] as const) {
    expect.soft(source?.through).toMatchObject([{ file, name }]);
    expect(source?.kind).toBe("class");
    if (source?.kind !== "class") continue;
    expect.soft(resolveReference({ kind: "binding", file, name }, index, { declarations: [] }))
      .toEqual({ found: "one", id: spotId(source.call) });
  }
});

it("selects each registration, and it alone, at the location the runner records for it", () => {
  expect(byId.size).toBe(index.registrations.length);
  expect(index.registrations.filter(registration => {
    const found = index.locate(registration.file, registration.location);
    return found.found !== "registration" || found.registration !== registration;
  }).map(({ id }) => id)).toEqual([]);
});

it("leaves the named project defaults without assertion uses in the package's own tests", () => {
  const defaults = index.bindings.filter(({ binding }) => binding.file === "__tests__/helpers/project-time-limits.ts");
  expect(defaults.map(({ binding }) => binding.name)).toEqual([
    "INTEGRATION_HOOK_TIMEOUT", "UNIT_HOOK_TIMEOUT", "E2E_HOOK_TIMEOUT",
    "INTEGRATION_CASE_TIMEOUT", "UNIT_CASE_TIMEOUT", "E2E_CASE_TIMEOUT",
  ]);
  expect(defaults.filter(({ mixed, uses }) => mixed || uses.length > 0)).toEqual([]);
});

it("reads the config's projects and finds no file that two of them collect", () => {
  const membership = projectMembership(index.projects);
  expect(index.projects?.length).toBeGreaterThan(0);
  expect(port.list(TEST_DIRECTORY).filter(isModulePath).filter(file => {
    const member = membership(file);
    return member.kind === "unresolved" && member.reason !== "no-project";
  })).toEqual([]);
});

it("leaves no limit wrapped in a nested run in the package's own tests", () => {
  expect(index.registrations.filter(({ limit }) => limit?.source.kind === "nested").map(({ id }) => id)).toEqual([]);
});

it("accounts for every registration's limit once, and links suites only to suites that hold them", () => {
  const unaccounted = index.registrations.filter(({ kind, limit, inherits, wrapper }) => kind === "wrapper"
    ? wrapper === undefined || limit !== undefined || inherits !== undefined
    : (limit === undefined) === (inherits === undefined) || wrapper !== undefined);
  const misLinked = index.registrations.filter(({ file, suite, inherits }) => {
    const enclosing = suite === undefined ? undefined : byId.get(suite);
    const inherited = inherits?.from === "suite" ? byId.get(inherits.suite) : undefined;
    return (suite !== undefined && (enclosing?.kind !== "suite" || enclosing.file !== file))
      || (inherits?.from === "suite" && (inherited?.kind !== "suite" || inherited.limit?.source !== inherits.source));
  });
  expect([unaccounted.map(({ id }) => id), misLinked.map(({ id }) => id)]).toEqual([[], []]);
});

it("lists as a binding's uses exactly the registrations whose own limit it reaches", () => {
  const disagreeing = index.bindings.filter(({ binding, uses }) => {
    const used = new Set(uses.flatMap(({ kind, registration }) => kind === "other" || registration === undefined
      ? [] : [`${kind} ${registration}`]));
    const reaching = new Set(index.registrations.filter(({ limit }) => limit?.source.through
      .some(({ id }) => id === binding.id)).map(({ kind, id }) => `${kind} ${id}`));
    return used.size !== reaching.size || [...used].some(use => !reaching.has(use));
  });
  expect(disagreeing.map(({ binding }) => binding.id)).toEqual([]);
});

// the live tree calls the class function by its exported name
function literalClassCalls(file: string): string[] {
  const text = port.read(file);
  if (text === undefined) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const ids: string[] = [];
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "timeLimit") {
      const [argument] = node.arguments;
      if (argument !== undefined && ts.isStringLiteralLike(argument)) {
        const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
        ids.push(`${file}:${line + 1}:${character + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return ids;
}

it("finds the race window and generated deadline among all class calls the declaration index misses", () => {
  const covered = declarationSites(index).sites;
  const { sites, listed } = scanClassCalls({ port, table, covered });
  expect.soft(sites).toEqual(expect.arrayContaining([
    expect.objectContaining({ today: { linux: 2_563, win32: 3_409, darwin: 2_563 }, cases: [],
      call: expect.objectContaining({ file: "__tests__/e2e/true-race.ts" }) }),
    expect.objectContaining({ today: { linux: 65_685, win32: 87_362, darwin: 65_685 }, cases: [],
      call: expect.objectContaining({ file: "__tests__/integration/dev-build-replaced.test.ts" }) }),
  ]));
  expect.soft(listed).toEqual([expect.objectContaining({ reason: "class-argument",
    at: expect.objectContaining({ file: "__tests__/unit/helpers/time-limit.test.ts" }) })]);
  const files = [...port.list(TEST_DIRECTORY).filter(isModulePath), "vitest.config.ts"];
  const actual = [...covered.keys(), ...sites.map(({ id }) => id)].sort();
  const expected = files.flatMap(literalClassCalls).sort();
  expect(actual.length).toBe(expected.length);
  expect(actual.filter((id, at) => id !== expected[at])).toEqual([]);
}, timeLimit("derived98527ms"));

// a mapping holds the readiness case as rows would map it, since a case's own limit is named by its file and name
function readinessCase(): MappedDeclaration {
  const file = "__tests__/integration/helpers/race-process-time-limits.test.ts";
  const fullName = "rejects when the Git daemon cannot become ready before its limit";
  const registration = index.registrations.find(found => found.file === file && found.title === fullName);
  if (registration === undefined) throw new Error("Expected the readiness case's registration");
  const sites = declarationSites(index);
  const reached = sites.reach(registration);
  const site = reached.found === "site" ? sites.sites.get(reached.site) : undefined;
  if (site === undefined) throw new Error("Expected the readiness case to reach one declaration");
  const cases = [{ file, fullName }];
  return { id: site.id, kind: "case", className: site.call.className, cases, call: site.call, projects: [],
    calls: [{ registration: registration.id, cases }], held: false };
}

it("resolves every ordered pair the table records, each side to the source's declaration or fixed value", () => {
  const { floors, reviewedInputs } = readTableFile(readFileSync(new URL("../helpers/time-limits.json", import.meta.url),
    "utf8"));
  const readiness = readinessCase();
  const reviewed = resolveReview({ floors, reviewedInputs }, index, { declarations: [readiness] });
  const binding = (file: string, name: string): string => {
    const source = index.bindings.find(({ binding: found }) => found.file === file && found.name === name)?.source;
    if (source?.kind !== "class") throw new Error(`Expected ${file}#${name} to name a class`);
    return spotId(source.call);
  };
  const gate = "__tests__/integration/gate-qualification.test.ts";
  const race = "__tests__/e2e/true-race.ts";
  const writer = "__tests__/integration/helpers/store-process-time-limits.test.ts";
  const allocation = "__tests__/integration/review-pass-allocation.test.ts";
  const processes = "__tests__/integration/store-ref-processes.test.ts";
  const every = ["linux", "win32", "darwin"];

  expect(reviewed.unresolved).toEqual([]);
  expect(reviewed.pairs).toEqual([
    { outer: readiness.id, inner: binding("__tests__/helpers/store/read-only-git-remote.ts", "GIT_DAEMON_READY_LIMIT"),
      platforms: every },
    { outer: binding("__tests__/helpers/removal-sweep.ts", "SWEEP_FINISH_LIMIT"),
      inner: binding("__tests__/helpers/temp-repo.ts", "SWEEP_BUDGET_MS"), platforms: every },
    { outer: { fixed: `${gate}#CONTROLLER_DEADLINE`, ms: 10_000 }, inner: binding(gate, "PREPARATION_POLL_LIMIT"),
      platforms: ["linux"] },
    { outer: binding(race, "BARRIER_WAIT_TIMEOUT_MS"), inner: binding(race, "DEFAULT_READY_TIMEOUT_MS"),
      platforms: every },
    { outer: binding(writer, "REF_WRITER_LIMIT"), inner: binding(writer, "MALFORMED_REPORT_BOUND"), platforms: every },
    { outer: binding(allocation, "COMPETING_ADMISSION_CASE_TIMEOUT"),
      inner: binding(allocation, "COMPETING_ADMISSION_WINDOW"), platforms: every },
    { outer: binding(processes, "BURST_CASE_LIMIT"), inner: binding(processes, "BURST_WRITER_LIMIT"),
      platforms: every },
  ]);
});
