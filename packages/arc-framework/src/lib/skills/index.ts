/**
 * skill generation — canonical skills to per-tool copies.
 *
 * re-exports from resolution (directory mapping) and generation (file
 * creation) submodules.
 */

export {
    resolveSkillTargets, detectExistingSkillDirs,
    validateTools, VALID_TOOL_IDS,
    UNIVERSAL_SKILL_DIR, UNIVERSAL_TOOLS,
    NATIVE_SKILL_DIRS, STANDALONE_SKILL_DIRS,
    type ToolId,
    type SupplementType, type SkillGenerationTarget,
} from "./resolution.js";

export {
    generateSkills, writeSkillOutputs, skillGitignoreEntries,
    removeArcSkills, removeUnchangedSkillCopies, usedSkillCopies, writtenSkillDirs, skillSourceName,
    parseSkillFrontmatter, buildCodexYaml,
    type SkillOutput, type SkillGenerationIO, type SkillRemovalIO,
    type SkillGenerationResult, type SkillFrontmatter, type SkillCopyCleanup,
} from "./generation.js";
