import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { GitExec } from "../../../../../src/lib/git/exec.js";
import { ReviewLaunchSchema } from "../../../../../src/lib/store/kinds/review/launch/schema.js";
import { countFixRoundBaseMerges } from "../../../../../src/scripts/review-gate/runtime/fix-round-base-merges.js";

it("starts a design unit's count at its first read after promotion from an Errand", async () => {
  const baseTipSha = "a".repeat(40);
  const headSha = "b".repeat(40);
  const header = { schemaVersion: 1, repositoryId: "project-1", recordedAt: "2026-09-09T20:00:00Z" };
  const earlier = ReviewLaunchSchema.parse({ ...header, id: randomUUID(), binding: { kind: "errand", headSha },
    codeRead: { kind: "local", requestId: `sha256:${"c".repeat(64)}`, logicalPass: 1, baseTipSha,
      retryGeneration: 0, orderedRead: null } });
  const launch = ReviewLaunchSchema.parse({ ...header, id: randomUUID(),
    binding: { kind: "singleton", singleton: { workUnit: "example", uid: randomUUID(), headSha } },
    artifacts: { design: [{ part: "spec", version: "v1" }], taskList: "v1" }, criteria: [],
    criteriaRead: { baseTipSha, diffBaseSha: baseTipSha } });
  const exec = vi.fn<GitExec>();
  await expect(countFixRoundBaseMerges({ exec, cwd: ".", producer: "arc review launch" }, [earlier, launch], { launchId: launch.id }))
    .resolves.toMatchObject({ status: "not-applicable", launches: { previous: null, current: launch.id } });
  expect(exec).not.toHaveBeenCalled();
});
