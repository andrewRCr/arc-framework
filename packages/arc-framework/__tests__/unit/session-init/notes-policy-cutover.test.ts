/** Worktree pull recommendations follow the configured policy. */
import { expect, it } from "vitest";
import { inferSessionInitRecommendations } from "../../../src/lib/session-init/recommended-action.js";

it.each(["manual", "prompt"] as const)("preserves the %s worktree pull recommendation", worktreePullPolicy => {
  const recommendation = inferSessionInitRecommendations({
    worktree: { state: "remote-ahead", ahead: 0, behind: 3, branch: "feature" },
    worktreePullPolicy,
    dirty: { state: "clean", fileCount: 0 },
    supersession: null,
  });
  expect(recommendation).toEqual({ worktree: worktreePullPolicy === "prompt"
    ? { recommendedAction: "prompt", recommendedPromptText: "Worktree: branch is behind origin by 3 commit(s).\nPull?" }
    : { recommendedAction: "surface", recommendedPromptText: "" } });
});
