import { expect, it, onTestFinished, vi } from "vitest";

import { checkReplacementRefs } from "../../../src/lib/git/replacement-refs.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";

const listing = ["replace", "--list", "--format=short"];
const cwd = "/repo";
const environmentRefusal = {
  kind: "refused", reason: "replace-ref-base", variable: "GIT_REPLACE_REF_BASE", remedy: "unset-variable",
};

it.each(["refs/custom-replace/", ""])("refuses an injected GIT_REPLACE_REF_BASE set to %j", async value => {
  const { exec } = scriptGitExec([{ match: listing, responses: [{ stdout: "" }] }]);

  await expect(checkReplacementRefs(exec, cwd, { GIT_REPLACE_REF_BASE: value })).resolves.toEqual(environmentRefusal);
});

it("reads the process environment by default and honors an explicit environment", async () => {
  const { exec } = scriptGitExec([{ match: listing, responses: [{ stdout: "" }] }]);
  vi.stubEnv("GIT_REPLACE_REF_BASE", "refs/custom-replace/");
  onTestFinished(() => { vi.unstubAllEnvs(); });

  await expect(checkReplacementRefs(exec, cwd)).resolves.toEqual(environmentRefusal);
  await expect(checkReplacementRefs(exec, cwd, {})).resolves.toEqual({ kind: "pass" });
});

it("returns a retry after a listing failure and passes when the listing works", async () => {
  const { exec } = scriptGitExec([{
    match: listing,
    responses: [{ failure: { exitCode: 128, stderr: "fatal: not a git repository\n" } }, { stdout: "" }],
  }]);

  await expect(checkReplacementRefs(exec, cwd, {})).resolves.toEqual({
    kind: "could-not-run", detail: expect.stringContaining("fatal: not a git repository"), remedy: "retry",
  });
  await expect(checkReplacementRefs(exec, cwd, {})).resolves.toEqual({ kind: "pass" });
});

it.each([
  { caseName: "a truncated line", stdout: "valid" },
  { caseName: "a blank record", stdout: "\n" },
  { caseName: "an invalid name after a valid one", stdout: "valid\nbad ref\n" },
  { caseName: "a duplicate name", stdout: "valid\nvalid\n" },
  { caseName: "a diagnostic with no output", stdout: "", stderr: "warning: ignoring ref with broken name\n" },
])("returns a retry when Git returns $caseName", async ({ stdout, stderr }) => {
  const { exec } = scriptGitExec([{ match: listing, responses: [{ stdout, stderr }, { stdout: "" }] }]);

  await expect(checkReplacementRefs(exec, cwd, {})).resolves.toMatchObject({
    kind: "could-not-run", detail: expect.stringMatching(/\S/u), remedy: "retry",
  });
  await expect(checkReplacementRefs(exec, cwd, {})).resolves.toEqual({ kind: "pass" });
});

it("passes on the same call after GIT_REPLACE_REF_BASE is unset", async () => {
  const { exec } = scriptGitExec([{ match: listing, responses: [{ stdout: "" }] }]);
  const environment: NodeJS.ProcessEnv = { GIT_REPLACE_REF_BASE: "refs/custom-replace/" };
  const check = () => checkReplacementRefs(exec, cwd, environment);

  await expect(check()).resolves.toEqual(environmentRefusal);
  delete environment.GIT_REPLACE_REF_BASE;
  await expect(check()).resolves.toEqual({ kind: "pass" });
});
