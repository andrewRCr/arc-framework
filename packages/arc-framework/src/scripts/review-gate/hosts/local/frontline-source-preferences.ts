/** Machine-local adapter for developer and project frontline source preferences. */

import { join } from "node:path";

import { ARC_CONFIG_SUFFIX } from "../../../../lib/constants.js";
import { parseArcConfig } from "../../../../lib/config/index.js";
import type { GitExec } from "../../../../lib/git/index.js";
import { materializeArcPath, resolveArcPath } from "../../../../lib/layout/index.js";
import type { FrontlineSourcePreferenceReader } from "../../policy/frontline-source.js";
import { parseReviewSourceIds } from "../../policy/lane-policy-config.js";

export const FRONTLINE_SOURCE_GIT_CONFIG_KEY = "arc.frontlineSources";
export const FRONTLINE_SOURCE_YAML_KEY = "review.frontline_sources";

/** Bind the provider-neutral preference port to local git config and tracked ARC config. */
export function createLocalFrontlineSourcePreferenceReader(input: {
  cwd: string;
  exec: GitExec;
  readFile: (path: string) => Promise<string>;
}): FrontlineSourcePreferenceReader {
  return {
    async readDeveloperSourceIds(): Promise<readonly string[]> {
      try {
        const result = await input.exec("git", ["config", "--get-all", FRONTLINE_SOURCE_GIT_CONFIG_KEY]);
        return result.stdout.split(/\r?\n/u).flatMap((value) => parseReviewSourceIds(value));
      } catch {
        return [];
      }
    },
    async readProjectSourceIds(): Promise<readonly string[]> {
      try {
        const arcRoot = materializeArcPath(input.cwd, resolveArcPath({ kind: "arc-root" }));
        const path = join(arcRoot, ...ARC_CONFIG_SUFFIX);
        const value = parseArcConfig(await input.readFile(path))[FRONTLINE_SOURCE_YAML_KEY];
        return parseReviewSourceIds(value);
      } catch {
        return [];
      }
    },
  };
}
