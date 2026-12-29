/** branch policy as observed by a host adapter */

import type { MergeMethod } from "./merge-method.js";

/** the rules that apply to a branch, with uncertainty where a read could not settle an answer */
export interface BranchRules {
  requiredStatusCheck: "named" | "none" | "unknown";
  threadsMustBeResolved: boolean | null;
  mergeQueue: boolean | null;
  mergeMethods: Record<MergeMethod, boolean | null>;
  otherRules: string[];
  unread: string[];
}

/** reads the rules for one target branch */
export interface BranchRulesPort {
  read(repository: string, branch: string, signal: AbortSignal): Promise<BranchRules>;
}
