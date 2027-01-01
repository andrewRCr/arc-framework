/** a person's diff command is its text, or none wherever there is nothing usable to print */
import { expect, it } from "vitest";
import { readDiffCommand } from "../../../src/lib/config/diff-command.js";
import { scriptGitExec, type GitFailureEvidence } from "../../helpers/git-exec-fake.js";

const reading = (response: { stdout: string } | { failure: GitFailureEvidence }) =>
  readDiffCommand(scriptGitExec([{ match: ["config", "--get", "arc.diffCommand"], responses: [response] },
    { match: { prefix: [] }, responses: [{ failure: { exitCode: 1 } }] }]).exec);

it("is the command as the person wrote it", async () => {
  await expect(reading({ stdout: "git difftool -d {from} {to}\n" })).resolves.toBe("git difftool -d {from} {to}");
});

it("is none where it is unset or empty", async () => {
  await expect(reading({ failure: { exitCode: 1 } })).resolves.toBeNull();
  await expect(reading({ stdout: "\n" })).resolves.toBeNull();
});

it("is none where Git cannot read it, so the report it goes in still comes out", async () => {
  await expect(reading({ failure: { exitCode: 128, stderr: "fatal: bad config line 1" } })).resolves.toBeNull();
});
