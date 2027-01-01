/** a merge can be given ahead only where the project turned it on and named the paths it never takes, and its terms are known by what was read, not by how it was written */
import { expect, it } from "vitest";
import { isCanonicalDigest } from "../../../../src/lib/kernel/index.js";
import { parseGivenAheadSettings } from "../../../../src/lib/merge-given-ahead/settings.js";

const SWITCH = "merge.given_ahead", LIST = "merge.given_ahead_excluded_paths", LIMIT = "merge.given_ahead_max_lines";

/** the settings with the step on, but for the lines a case replaces */
function settings(lines: { on?: string; list?: string; limit?: string } = {}) {
  const { on = `${SWITCH}: true`, list = `${LIST}: [.github/*]`, limit = "" } = lines;
  return parseGivenAheadSettings(["merge.strategy: merge", on, list, limit, ""].join("\n"));
}

function digest(list: string, limit?: string): string {
  const read = settings({ list: `${LIST}: ${list}`, limit: limit === undefined ? "" : `${LIMIT}: ${limit}` });
  if (read.state !== "on" || !isCanonicalDigest(read.termsDigest)) throw new Error(`no terms: ${JSON.stringify(read)}`);
  return read.termsDigest;
}

it("is on where the switch is true and the list is named, with the limit the file sets or 400", () => {
  expect(settings()).toMatchObject({ state: "on", excludedPaths: [".github/*"], maxLines: 400 });
  expect(settings({ list: `${LIST}: "[*.env, .github/*]"`, limit: `${LIMIT}: 250` }))
    .toMatchObject({ state: "on", excludedPaths: ["*.env", ".github/*"], maxLines: 250 });
  expect(settings({ list: `${LIST}: []` })).toMatchObject({ state: "on", excludedPaths: [], maxLines: 400 });
});

it.each(["", `${SWITCH}:`, `${SWITCH}: false`, `${SWITCH}: ''`, `${SWITCH}: yes`, `${SWITCH}: True`, `${SWITCH}: true # soon`])(
  "is off where the switch is not true: %j", (on) => {
    expect(settings({ on })).toEqual({ state: "off", reason: expect.stringContaining(`${SWITCH} is `) });
  });

it.each(["", `${LIST}:`])("is off where nobody named a list: %j", (list) => {
  expect(settings({ list })).toEqual({ state: "off", reason: expect.stringMatching(/^merge\.given_ahead_excluded_paths names no list/u) });
});

it.each([".github/*", "[.github/*", ".github/*]", "['.github/*']", "[.github/*] # once [docs/*]", "''"])(
  "is off where the list is in any other form: %s", (value) => {
    expect(settings({ list: `${LIST}: ${value}` }))
      .toEqual({ state: "off", reason: expect.stringMatching(/^merge\.given_ahead_excluded_paths must be paths in brackets/u) });
  });

it.each(["0", "-1", "40.5", "many", "9007199254740992", "''"])("is off where the limit is no whole number of at least 1: %s", (value) => {
  expect(settings({ limit: `${LIMIT}: ${value}` })).toEqual({ state: "off", reason: expect.stringContaining(`${LIMIT} must be`) });
});

it("knows the terms by the list and the limit, whatever their spacing and quotes", () => {
  const terms = digest("[docs/caf\u00e9/*, *.env]");
  for (const same of ["[ docs/caf\u00e9/* ,*.env ]", `"[docs/caf\u00e9/*, *.env]"`, "'[docs/caf\u00e9/*, *.env]'", "[docs/cafe\u0301/*, *.env]"]) {
    expect(digest(same), same).toBe(terms);
  }
  expect(digest("[docs/caf\u00e9/*, *.env]", "400")).toBe(terms);
});

it.each([
  ["a pattern added", "[docs/*, *.env, src/*]", undefined], ["a pattern taken out", "[docs/*]", undefined],
  ["another order", "[*.env, docs/*]", undefined], ["a pattern twice", "[docs/*, *.env, *.env]", undefined],
  ["another case", "[Docs/*, *.env]", undefined], ["no paths", "[]", undefined],
  ["a looser limit", "[docs/*, *.env]", "401"], ["a stricter limit", "[docs/*, *.env]", "399"],
])("knows other terms by another digest: %s", (_change, list, limit) => {
  expect(digest(list, limit)).not.toBe(digest("[docs/*, *.env]"));
});
