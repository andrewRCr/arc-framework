/** the settings that let a merge be given ahead are the commit's own, whatever the checkout holds */
import { expect, it, onTestFinished } from "vitest";
import { readGivenAheadSettings } from "../../src/lib/merge-given-ahead/settings.js";
import { createTempRepo, execFileAsync, join, makeCommit, mkdir, removeGitBackedDir, rm, writeFile } from "../helpers/integration.js";

const ON = "merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [.github/*]\n";
const OFF = "merge.given_ahead: false\nmerge.given_ahead_excluded_paths: [.github/*]\n";

async function repository() {
  const root = await createTempRepo();
  onTestFinished(() => removeGitBackedDir(root));
  const system = join(root, ".arc", "system"), file = join(system, "arc-config.yml");
  await mkdir(system, { recursive: true });
  const commit = async (config: string | Uint8Array) => {
    await writeFile(file, config);
    await execFileAsync("git", ["add", "-A"], { cwd: root });
    return makeCommit(root, "settings");
  };
  return { root, system, file, commit };
}

it("answers from the commit where the checkout's copy differs, from any folder of the checkout", async () => {
  const { root, system, file, commit } = await repository();
  const on = await commit(ON), off = await commit(OFF);
  await writeFile(file, "merge.given_ahead: true\nmerge.given_ahead_excluded_paths: []\n");
  for (const cwd of [root, system]) {
    expect(await readGivenAheadSettings(cwd, on)).toMatchObject({ state: "on", excludedPaths: [".github/*"] });
    expect(await readGivenAheadSettings(cwd, off)).toMatchObject({ state: "off" });
  }
  await rm(file);
  expect(await readGivenAheadSettings(root, on)).toMatchObject({ state: "on", excludedPaths: [".github/*"] });
});

it("is off at a commit with no settings file, whatever the checkout holds", async () => {
  const { root, file } = await repository();
  const bare = await makeCommit(root, "no settings");
  await writeFile(file, ON);
  expect(await readGivenAheadSettings(root, bare))
    .toEqual({ state: "off", reason: `${bare} holds no .arc/system/arc-config.yml` });
});

it("is unread at a commit this clone does not hold", async () => {
  const { root, commit } = await repository();
  await commit(ON);
  const missing = "1".repeat(40);
  expect(await readGivenAheadSettings(root, missing))
    .toEqual({ state: "unread", reason: expect.stringMatching(new RegExp(`^Cannot read \\.arc/system/arc-config\\.yml at ${missing}\\. If this clone does not hold that commit, fetch it\\. .+`, "su")) });
});

it("is unread where the commit's file is not UTF-8, since a replaced byte would name another path", async () => {
  const { root, commit } = await repository();
  const latin1 = await commit(Buffer.from("merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [docs/caf\u00e9/*]\n", "latin1"));
  expect(await readGivenAheadSettings(root, latin1))
    .toEqual({ state: "unread", reason: expect.stringContaining(`Cannot read .arc/system/arc-config.yml at ${latin1}`) });
});
