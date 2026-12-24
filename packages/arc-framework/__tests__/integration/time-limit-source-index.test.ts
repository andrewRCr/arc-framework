/** the source index over the package's own tests and Vitest config, held to what any tree it indexes must satisfy */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, expect, it } from "vitest";
import { configDefaults } from "vitest/config";
import { FIT_PLATFORMS, limitsOf } from "../../src/lib/time-limit-derivation/limits.js";
import { isModulePath } from "../../src/lib/time-limit-derivation/source-modules.js";
import { indexTestSources, TEST_DIRECTORY, type Registration, type SourceIndexInput,
  type TestSourceIndex } from "../../src/lib/time-limit-derivation/source-index.js";
import { packageSourcePort } from "../../src/lib/time-limit-derivation/test-sources.js";
import { projectMembership } from "../../src/lib/time-limit-derivation/vitest-projects.js";
import { nestedRunLimit } from "../helpers/call-limit.js";
import { timeLimit, type TimeLimit } from "../helpers/time-limit.js";

const port = packageSourcePort(fileURLToPath(new URL("../../", import.meta.url)));
const table = JSON.parse(readFileSync(new URL("../helpers/time-limits.json", import.meta.url), "utf8")) as
  SourceIndexInput["table"];
let index: TestSourceIndex;
let byId: ReadonlyMap<string, Registration>;

beforeAll(() => {
  index = indexTestSources({ port, table, defaultExclude: configDefaults.exclude });
  byId = new Map(index.registrations.map(registration => [registration.id, registration]));
}, timeLimit("interim60s"));

it("selects each registration, and it alone, at the location the runner records for it", () => {
  expect(byId.size).toBe(index.registrations.length);
  expect(index.registrations.filter(registration => {
    const found = index.locate(registration.file, registration.location);
    return found.found !== "registration" || found.registration !== registration;
  }).map(({ id }) => id)).toEqual([]);
});

it("reads the config's projects and finds no file that two of them collect", () => {
  const membership = projectMembership(index.projects);
  expect(index.projects?.length).toBeGreaterThan(0);
  expect(port.list(TEST_DIRECTORY).filter(isModulePath).filter(file => {
    const member = membership(file);
    return member.kind === "unresolved" && member.reason !== "no-project";
  })).toEqual([]);
});

it("gives each nested limit the values nestedRunLimit gives its inner class on every platform", () => {
  const nested = index.registrations.flatMap(({ id, limit }) => limit?.source.kind === "nested" ? [{ id, ...limit.source }] : []);
  expect(nested.length).toBeGreaterThan(0);
  expect(nested.filter(({ inner, effectiveMs }) => FIT_PLATFORMS.some(platform => effectiveMs[platform]
    !== nestedRunLimit(limitsOf(table, inner.className)[platform] as TimeLimit, platform, undefined)))
    .map(({ id }) => id)).toEqual([]);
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
