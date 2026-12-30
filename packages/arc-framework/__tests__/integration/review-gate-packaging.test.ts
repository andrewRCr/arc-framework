import { access, mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { RETIRED_HOST_POLICY_ASSETS } from "../helpers/retired-host-policy-assets.js";
import { timeLimit } from "../helpers/time-limit.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const root = resolve(import.meta.dirname, "../../../..");

describe("review-gate package boundary", () => {
  it("ships review workflows without repository controller implementation", async () => {
    const packageState = await mkdtemp(join(tmpdir(), "arc-review-package-state-"));
    const isolatedHome = join(packageState, "home");
    const isolatedCache = join(packageState, "npm-cache");
    await mkdir(isolatedHome);
    try {
      const { stdout } = await execaWithTimeLimit(
        "npm",
        // an option, not `npm_config_cache`: on Windows the `NPM_CONFIG_CACHE` an outer npm run exports wins over it
        ["pack", "--dry-run", "--json", "--ignore-scripts", "--workspace", "@arc-framework/cli", "--cache", isolatedCache],
        {
          cwd: root,
          maxBuffer: 10 * 1024 * 1024,
          timeout: timeLimit("derived43790ms"),
          env: { ...process.env, HOME: isolatedHome },
        },
      );
      const packs = JSON.parse(stdout) as Array<{ files: Array<{ path: string }> }>;
      const paths = packs[0]?.files.map(({ path }) => path) ?? [];
      expect(paths).toContain("arc/system/workflows/arc/supplemental/run-errand.md");
      for (const path of RETIRED_HOST_POLICY_ASSETS) expect(paths).not.toContain(`arc/${path}`);
      for (const file of ["README.md", "local.mjs", "local-inputs.mjs", "local-process.mjs", "local-runtime.mjs"]) {
        expect(paths).toContain(`examples/check-runner/${file}`);
      }
      expect(paths.some((path) => path.includes("src/scripts/review-gate"))).toBe(false);
      expect(paths.some((path) => path.startsWith(".github/"))).toBe(false);
      expect(paths.some((path) => path.includes("coordinate-pr-review"))).toBe(false);
      await expect(access(join(isolatedHome, ".npm"))).rejects.toMatchObject({ code: "ENOENT" });
      await expect(access(isolatedCache)).resolves.toBeUndefined();
    } finally {
      await removeGitBackedDir(packageState);
    }
  });


  it("keeps declared dependencies and excludes review-only entry points", async () => {
    const [manifestText, rootManifestText, tsup] = await Promise.all([
      readFile(resolve(root, "packages/arc-framework/package.json"), "utf8"),
      readFile(resolve(root, "package.json"), "utf8"),
      readFile(resolve(root, "packages/arc-framework/tsup.config.ts"), "utf8"),
    ]);
    const manifest = JSON.parse(manifestText) as {
      dependencies: Record<string, string>;
      scripts: Record<string, string>;
    };
    const rootManifest = JSON.parse(rootManifestText) as { scripts: Record<string, string> };
    const cli = await readFile(resolve(root, "packages/arc-framework/src/cli.ts"), "utf8");
    expect(Object.keys(manifest.dependencies).sort()).toEqual([
      "@clack/prompts",
      "commander",
      "execa",
      "js-yaml",
      "node-diff3",
      "semver",
      "string-width",
      "which-command",
      "yaml",
      "zod",
    ]);
    expect(cli).not.toMatch(/review-gate|coderabbit|provider-registry/iu);
    expect(tsup).toContain('entry: ["src/cli.ts"]');
    expect(Object.keys(manifest.scripts).some((name) => name.startsWith("review-gate:"))).toBe(false);
    expect(Object.keys(rootManifest.scripts).some((name) => name.startsWith("review-gate:"))).toBe(false);
    expect(Object.values(manifest.scripts).some((script) => script.includes("src/scripts/review-gate"))).toBe(false);
    expect(Object.values(rootManifest.scripts).some((script) => script.includes("src/scripts/review-gate"))).toBe(false);
  });

  it("has no private review-gate launchers", async () => {
    const launcherRoot = resolve(root, "packages/arc-framework/src/scripts/review-gate");
    const launchers = (await readdir(launcherRoot)).filter((name) => /^run-.*\.ts$/u.test(name)).sort();
    expect(launchers).toEqual([]);
  });
});
