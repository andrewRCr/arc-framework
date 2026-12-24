/** read existing projection authority for an advisory without creating projection state */
import { readExistingIndex } from "../store/projection/existing-index.js";
import type { ProjectionIndexRead } from "../store/projection/index-file.js";
import { projectionIndexGroup } from "../store/projection/index-memory.js";

/** missing checkout metadata carries no projection; unreadable authority remains an explicit advisory refusal */
export function readOverlapIndex(checkout: string, paths: readonly string[] = []): Promise<ProjectionIndexRead> {
  return readExistingIndex(checkout, [...new Set(paths.map(projectionIndexGroup))]);
}
