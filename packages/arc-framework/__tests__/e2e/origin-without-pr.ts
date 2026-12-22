import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { git } from "./helpers.js";

export const ORIGIN_WITHOUT_PR_REPOSITORY = "arc-framework/example";

/** keep origin reachable while the host reports no open change request */
export async function attachOriginWithoutPr(repository: string): Promise<Record<string, string>> {
  const remote = join(repository, ".git", "fixture-origin.git");
  const bin = join(repository, ".git", "fixture-bin");
  const originUrl = `https://arc-fixture.example/${ORIGIN_WITHOUT_PR_REPOSITORY}.git`;
  await git(repository, ["init", "--bare", remote]);
  await git(repository, ["remote", "add", "origin", originUrl]);
  await git(repository, ["config", `url.file://${remote}.insteadOf`, originUrl]);
  await mkdir(bin);
  const gh = join(bin, "gh");
  await writeFile(gh, "#!/bin/sh\nprintf '[]\\n'\n");
  await chmod(gh, 0o755);
  await writeFile(join(bin, "gh.cmd"), "@echo []\r\n");
  return { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
}
