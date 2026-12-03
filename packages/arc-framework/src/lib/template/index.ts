/**
 * Template domain — rendering, recipe evaluation, file operations.
 *
 * @module
 */

export { renderTokens, renderConditionals, renderConfigOverrides } from "./render.js";
export { preflightIgnoreFiles } from "./ignore-files.js";

export {
  parsePredicate,
  evaluatePredicate,
  type Predicate,
  type PredicateOperator,
  type PredicateParseResult,
} from "./predicate.js";

export {
  validateRecipe,
  evaluateCondition,
  getInitTokenNames,
  findResidualInitTokens,
  loadRecipeFile,
  type RecipeValidationResult,
} from "./recipe.js";

export {
  ensureDir,
  copyWithRendering,
  writeArcManagedBlock,
  writeArcGitignoreBlock,
  writeArcGitattributesBlock,
  writeArcIgnoreBlocks,
  type MkdirFn,
  type ReadFileFn,
  type WriteFileFn,
} from "./files.js";
