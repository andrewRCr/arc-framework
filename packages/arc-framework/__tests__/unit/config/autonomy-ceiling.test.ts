/** the project's autonomy ceiling allows a grant only where its value can be made out */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { validateConfigFile } from "../../../src/commands/config/validate.js";
import { readAutonomyCeiling } from "../../../src/lib/config/autonomy-ceiling.js";

async function project(config?: string) {
  const root = await mkdtemp(join(tmpdir(), "arc-autonomy-ceiling-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const path = join(root, ".arc", "system", "arc-config.yml");
  await mkdir(join(root, ".arc", "system"), { recursive: true });
  if (config !== undefined) await writeFile(path, config);
  return { root, path };
}

it.each(["task", "merge-ready"])("is the level the project set: %s", async (level) => {
  const { root } = await project(`autonomy.ceiling: ${level}\n`);
  await expect(readAutonomyCeiling(root)).resolves.toEqual({ state: "level", level });
});

it.each(["branch.base: main\n", "autonomy.ceiling:\n", "autonomy.ceiling: ''\n"])(
  "is the default where the project set none, as config validation reports it: %j", async (config) => {
    const { root, path } = await project(config);
    await expect(readAutonomyCeiling(root)).resolves.toEqual({ state: "level", level: "merge-ready" });
    expect((await validateConfigFile({ readPath: path, displayPath: "arc-config.yml" })).lines)
      .toContain("PASS  autonomy.ceiling: [absent, default: merge-ready]");
  });

it.each(["hands-off", "task # no grants", "Task"])("allows no grant where the value is not a level: %s", async (value) => {
  const { root } = await project(`autonomy.ceiling: ${value}\n`);
  await expect(readAutonomyCeiling(root)).resolves.toEqual({ state: "no-grant", cause: "invalid",
    reason: `autonomy.ceiling: '${value}' is not valid (expected: task | merge-ready)` });
});

it("allows no grant where the configuration file cannot be read or is missing", async () => {
  const unreadable = await project();
  await mkdir(unreadable.path);
  const missing = await project();
  for (const { root } of [unreadable, missing]) {
    await expect(readAutonomyCeiling(root)).resolves.toEqual({ state: "no-grant", cause: "unreadable",
      reason: expect.stringContaining("Unable to read arc-config.yml: ") });
  }
});
