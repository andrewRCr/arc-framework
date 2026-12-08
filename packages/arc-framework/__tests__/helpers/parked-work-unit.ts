/** Seed the tracked pointer for a shelved Active work unit in a test repository. */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { parseMetaRecord } from "../../src/lib/active/meta-reader.js";
import { MetaPrioritySchema, MetaWorkClassSchema } from "../../src/lib/active/meta-schema.js";
import { renderRoadmapFromIndexViewResult } from "../../src/lib/status/roadmap-regeneration-assert.js";
import { commitAll, makeGitExec } from "./integration.js";
import { makeMetaFixture } from "./meta-fixture.js";

interface ParkedWorkUnitFixture {
  repo: string;
  slug: string;
  worktree: string;
  reason: string;
}

/** Remove a clean fixture worktree and commit its parked pointer on the base checkout. */
export async function seedParkedWorkUnit({ repo, slug, worktree, reason }: ParkedWorkUnitFixture): Promise<void> {
  const source = parseMetaRecord(await readFile(join(worktree, ".arc", "active", `meta-${slug}.md`), "utf8"));
  const { branch, cohort, dependsOn, design, origin, owner, promotionReceipt } = source;
  const meta = makeMetaFixture(slug, {
    state: "Active",
    branch,
    cohort,
    dependsOn,
    design,
    origin: origin ?? "internal",
    owner: owner ?? undefined,
    promotionReceipt,
    workClass: MetaWorkClassSchema.parse(source.workClass),
    priority: MetaPrioritySchema.parse(source.priority),
  });
  const pointer = [
    `> **Parked** — Active-phase work shelved here; authoritative artifacts on branch \`${branch}\`.`,
    `> Reason: ${reason}`,
    "> Regenerated pointer — do not hand-edit.",
    "",
    meta,
  ].join("\n");

  const exec = makeGitExec(repo);
  await exec("git", ["worktree", "remove", worktree]);
  const pointerPath = join(".arc", "backlog", "planned", cohort ?? "", slug, `meta-${slug}.md`);
  await mkdir(join(repo, dirname(pointerPath)), { recursive: true });
  await writeFile(join(repo, pointerPath), pointer);
  await exec("git", ["add", "--", pointerPath]);

  const { result: { markdown } } = await renderRoadmapFromIndexViewResult({ cwd: repo, exec });
  await writeFile(join(repo, ".arc", "backlog", "ROADMAP.md"), markdown.endsWith("\n") ? markdown : `${markdown}\n`);
  await commitAll(repo, `park ${slug}`);
}
