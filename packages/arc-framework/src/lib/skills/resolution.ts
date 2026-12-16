/**
 * skill directory resolution — maps selected tools to output directories.
 *
 * detection-aware: for universal-tier tools, checks for existing native
 * directories before defaulting to `.agents/skills/`. this module is pure
 * logic (no I/O) except for `detectExistingSkillDirs` which takes an
 * injectable access function.
 */

import { join } from "node:path";

// --- types ---

/**
 * tool identifier as used in init prompts and install config.
 *
 * universal tools default to `.agents/skills/` but honor existing
 * tool-specific directories. standalone tools always use their own.
 */
export type ToolId =
  // universal tier — default to .agents/skills/
  | "amp"
  | "cline"
  | "codex"
  | "cursor"
  | "gemini"
  | "copilot"
  | "kimi"
  | "opencode"
  | "warp"
  | "windsurf"
  // standalone tier — always use tool-specific directories
  | "antigravity"
  | "augment"
  | "claude";

/**
 * supplemental file types that provide UX enhancements alongside SKILL.md.
 *
 * these are optional — tools discover skills via SKILL.md alone. supplements
 * add UI metadata or richer integration for specific tools.
 */
export type SupplementType = "codex-yaml";

/**
 * a resolved skill directory target with any supplements to generate.
 *
 * produced by {@link resolveSkillTargets} — each entry represents one
 * unique directory that needs skill files written to it.
 */
export interface SkillGenerationTarget {
  /** output directory relative to repo root (e.g., `.agents/skills`) */
  skillDir: string;
  /** supplemental files to generate for this directory */
  supplements: SupplementType[];
}

// --- constants ---

/** default skill directory for universal-tier tools (when no existing dir found) */
export const UNIVERSAL_SKILL_DIR = ".agents/skills";

/**
 * tools that default to the universal `.agents/skills/` directory.
 *
 * these tools all scan `.agents/skills/`, but many also have native
 * directories. if a native directory already exists in the repo, we
 * honor it instead of creating `.agents/skills/`.
 */
export const UNIVERSAL_TOOLS: ReadonlySet<string> = new Set<ToolId>([
  "amp",
  "cline",
  "codex",
  "cursor",
  "gemini",
  "copilot",
  "kimi",
  "opencode",
  "warp",
  "windsurf",
]);

/**
 * native skill directories for universal-tier tools.
 *
 * used during detection: if the user already has one of these directories,
 * we write skills there instead of `.agents/skills/`.
 */
export const NATIVE_SKILL_DIRS: Readonly<Record<string, string>> = {
  amp: ".amp/skills",
  cline: ".cline/skills",
  codex: ".codex/skills",
  cursor: ".cursor/skills",
  gemini: ".gemini/skills",
  copilot: ".github/skills",
  kimi: ".kimi/skills",
  opencode: ".opencode/skills",
  warp: ".warp/skills",
  windsurf: ".windsurf/skills",
};

/**
 * tools that require their own skill directories.
 *
 * these do NOT scan `.agents/skills/` — skills must be placed in the
 * tool-specific directory for discovery. no detection needed.
 */
export const STANDALONE_SKILL_DIRS: Readonly<Record<string, string>> = {
  antigravity: ".agent/skills",
  augment: ".augment/skills",
  claude: ".claude/skills",
};

/**
 * all valid tool identifiers — union of universal and standalone tiers.
 * used for --tools flag validation in non-interactive mode.
 */
export const VALID_TOOL_IDS: ReadonlySet<string> = new Set([
  ...UNIVERSAL_TOOLS,
  ...Object.keys(STANDALONE_SKILL_DIRS),
]);

/**
 * validate that all tool identifiers are recognized
 *
 * @param tools - tool identifiers to validate
 * @throws Error listing unrecognized tools and the valid set
 */
export function validateTools(tools: string[]): void {
  const invalid = tools.filter((t) => !VALID_TOOL_IDS.has(t));
  if (invalid.length > 0) {
    const sorted = [...VALID_TOOL_IDS].sort();
    throw new Error(
      `Unknown tool${invalid.length > 1 ? "s" : ""}: ${invalid.join(", ")}. Valid tools: ${sorted.join(", ")}`,
    );
  }
}

// --- directory resolution ---

/**
 * resolve selected tools to unique skill directory targets.
 *
 * detection-aware: for universal-tier tools, checks `existingDirs` for
 * a pre-existing native directory before defaulting to `.agents/skills/`.
 * this honors the user's existing project layout — if they already have
 * `.gemini/skills/`, their skills stay consolidated there.
 *
 * resolution order for each universal-tier tool:
 * 1. native tool dir exists (e.g., `.cursor/skills`) → use it
 * 2. `.agents/skills/` exists → use it
 * 3. neither exists → use `.agents/skills/` (universal default)
 *
 * the caller detects existing directories on disk and passes them in.
 * this keeps resolution logic pure and testable without filesystem access.
 *
 * @param tools - selected tool identifiers from init prompts
 * @param existingDirs - skill directories that already exist in the repo
 *   (relative to repo root, e.g., `[".cursor/skills", ".agents/skills"]`)
 * @returns deduplicated list of directories to generate skills into
 */
export function resolveSkillTargets(
  tools: string[],
  existingDirs: string[],
): SkillGenerationTarget[] {
  const existing = new Set(existingDirs);
  const targetDirs = new Map<string, SupplementType[]>();

  // resolve universal-tier tools
  for (const tool of tools) {
    if (!UNIVERSAL_TOOLS.has(tool)) continue;

    const nativeDir = NATIVE_SKILL_DIRS[tool];
    let resolvedDir: string;

    if (nativeDir && existing.has(nativeDir)) {
      // honor existing tool-specific directory
      resolvedDir = nativeDir;
    } else {
      // fall back to universal directory
      resolvedDir = UNIVERSAL_SKILL_DIR;
    }

    // merge into target map (deduplicates when multiple tools resolve to same dir)
    if (!targetDirs.has(resolvedDir)) {
      targetDirs.set(resolvedDir, []);
    }

    // add codex-yaml supplement when Codex resolves to a directory
    if (tool === "codex") {
      const supplements = targetDirs.get(resolvedDir) ?? [];
      if (!supplements.includes("codex-yaml")) {
        supplements.push("codex-yaml");
      }
    }
  }

  // resolve standalone-tier tools (fixed directories, no detection)
  for (const tool of tools) {
    const dir = STANDALONE_SKILL_DIRS[tool];
    if (dir && !targetDirs.has(dir)) {
      targetDirs.set(dir, []);
    }
  }

  // convert map to target array
  const targets: SkillGenerationTarget[] = [];
  for (const [skillDir, supplements] of targetDirs) {
    targets.push({ skillDir, supplements });
  }

  return targets;
}

/**
 * detect which skill directories already exist in the repo.
 *
 * checks all known native and standalone directories plus the universal
 * default. used by both init and update to pass accurate `existingDirs` to
 * `resolveSkillTargets`.
 *
 * @param cwd - repository root
 * @param accessFn - injectable access check (resolves if path exists)
 * @returns directories that exist (relative to repo root)
 */
export async function detectExistingSkillDirs(
  cwd: string,
  accessFn: (path: string) => Promise<void>,
): Promise<string[]> {
  const allDirs = [
    UNIVERSAL_SKILL_DIR,
    ...Object.values(NATIVE_SKILL_DIRS),
    ...Object.values(STANDALONE_SKILL_DIRS),
  ];
  const existing: string[] = [];
  for (const dir of allDirs) {
    try {
      await accessFn(join(cwd, dir));
      existing.push(dir);
    } catch {
      // doesn't exist
    }
  }
  return existing;
}
