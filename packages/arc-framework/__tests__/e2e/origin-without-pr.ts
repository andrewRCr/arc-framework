import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { writeFakeProgram } from "../helpers/fake-program.js";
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
  const PATH = await writeFakeProgram(bin, "gh", {
    runtime: "shell", body: "printf '[]\\n'\n", basePath: process.env.PATH ?? "",
  });
  return { PATH };
}
