/** Check coverage diagnostics and the effects of applying their remedies. */

import { expect, it } from "vitest";
import { checkInstallCoverage } from "../../../src/lib/install-check/coverage.js";
import { literalClaims, makeClaimsTable } from "../../helpers/claims-table.js";

function unexpectedRead(path: string): never {
  throw new Error(`Unexpected content read for "${path}"`);
}

it("reports an unclaimed file and accepts a claim for it", () => {
  const path = "guide.md";

  expect(checkInstallCoverage([path], makeClaimsTable([]), unexpectedRead), "name the unclaimed file and its remedy")
    .toEqual([{
      code: "unclaimed-file",
      path,
      message: 'No claim matches "guide.md".',
      remedy: "Add a claim, or move the file out of arc/.",
    }]);
  expect(checkInstallCoverage([path], literalClaims([path]), unexpectedRead)).toEqual([]);
});

it("reports competing globs and accepts a literal claim that decides the file", () => {
  const path = "docs/guide.md";
  const globs = [
    { target: "docs/*.md", class: "Framework" },
    { target: "docs/g*.md", class: "Scaffolded" },
  ] as const;

  expect(checkInstallCoverage([path], makeClaimsTable([...globs]), unexpectedRead), "name the ambiguous file and its remedy")
    .toEqual([{
      code: "ambiguous-globs",
      path,
      message: 'Multiple glob claims match "docs/guide.md" without a literal claim.',
      remedy: "Give the file a literal claim.",
    }]);
  const repaired = makeClaimsTable([...globs, { target: path, class: "Configurable" }]);
  expect(checkInstallCoverage([path], repaired, unexpectedRead)).toEqual([]);
});

it.each(["docs/guide.md", "docs/*.md"])("reports the duplicate target %s and accepts the merged claim", (target) => {
  const path = "docs/guide.md";
  const claim = { target, class: "Framework" } as const;
  const claims = target === path ? [claim] : [claim, { target: path, class: "Framework" } as const];
  const duplicate = makeClaimsTable([...claims, { target, class: "Scaffolded" }]);

  expect(checkInstallCoverage([path], duplicate, unexpectedRead), "name the duplicate target and its remedy").toEqual([{
    code: "duplicate-target",
    path: target,
    message: `More than one claim has target "${target}".`,
    remedy: "Merge the claims into one.",
  }]);
  expect(checkInstallCoverage([path], makeClaimsTable(claims), unexpectedRead)).toEqual([]);
});

it.each(["docs/missing.md", "docs/*.md"])("reports unused target %s and accepts retargeting it", (target) => {
  const path = "reference/guide.md";
  const claims = makeClaimsTable([{ target, class: "Framework" }]);

  expect(checkInstallCoverage([path], claims, unexpectedRead), "name the unused claim and its remedy")
    .toContainEqual({
      code: "unmatched-claim",
      path: target,
      message: `Claim "${target}" matches no listed source.`,
      remedy: "Remove the claim, or point it at a source.",
    });
  expect(checkInstallCoverage([path], literalClaims([path]), unexpectedRead)).toEqual([]);
});

it("reports a method whose override key is present under another class", () => {
  const path = "system/methods/guide.md";
  const read = (source: string) => source === path
    ? "---\nname: guide\noverride-active: false\n---\n\n# Guide\n"
    : unexpectedRead(source);
  const glob = { target: "system/methods/*.md", class: "Configurable" } as const;
  const before = makeClaimsTable([glob, { target: path, class: "Framework", condition: "pm.mode == external" }]);

  expect(checkInstallCoverage([path], before, read), "report the disagreeing class regardless of the key's value")
    .toEqual([{
      code: "override-method-not-configurable",
      path,
      message: 'Method "system/methods/guide.md" declares override-active but is claimed Framework.',
      remedy: "Claim the method Configurable.",
    }]);
  const repaired = makeClaimsTable([glob, { target: path, class: "Configurable", condition: "pm.mode == external" }]);
  expect(checkInstallCoverage([path], repaired, read)).toEqual([]);
});

it("reports a Configurable method without the key in its frontmatter", () => {
  const path = "system/methods/guide.md";
  const listing = [path];
  const table = literalClaims(listing, "Configurable");
  const body = "\n# Guide\n\noverride-active: true\n";
  const read = (source: string) => source === path ? "---\nname: guide\n---\n" + body : unexpectedRead(source);

  expect(checkInstallCoverage(listing, table, read), "report only the method missing the frontmatter key").toEqual([{
    code: "configurable-method-missing-override",
    path,
    message: 'Method "system/methods/guide.md" is claimed Configurable but has no override-active key.',
    remedy: "Declare the key, or claim the method otherwise.",
  }]);
  const repairedRead = (source: string) => source === path
    ? "---\nname: guide\noverride-active: null\n---\n" + body
    : unexpectedRead(source);
  expect(checkInstallCoverage(listing, table, repairedRead)).toEqual([]);
});

it.each(["system/methods/README.md", "system/arc-config.yml"])("leaves Configurable %s unchecked", (path) => {
  expect(() => checkInstallCoverage([path], literalClaims([path], "Configurable"), unexpectedRead),
    "skip the source outside the method override contract").not.toThrow();
});

it.each([
  {
    path: "user/shared_assets/guide.md",
    target: "user/*/guide.md",
    output: ".arc/user/shared_assets/guide.md",
    pattern: ".arc/user/*/",
    moved: "user/guide.md",
  },
  {
    path: "user/.hidden/guide.md",
    output: ".arc/user/.hidden/guide.md",
    pattern: ".arc/user/*/",
    moved: "user/guide.md",
  },
  {
    path: "system/.internal/pristine.template.json",
    output: ".arc/system/.internal/pristine.json",
    pattern: ".arc/system/.internal/pristine.json",
    moved: "system/.internal/pristine-guide.template.json",
  },
  {
    path: "system/.internal/worktree-marker.json",
    output: ".arc/system/.internal/worktree-marker.json",
    pattern: ".arc/system/.internal/worktree-marker.json",
    moved: "system/.internal/worktree-guide.json",
  },
  {
    path: "active/guide.md",
    output: ".arc/active/guide.md",
    pattern: ".arc/active/",
    moved: "active-guides/guide.md",
  },
  {
    path: "system/.local/guide.md",
    output: ".arc/system/.local/guide.md",
    pattern: ".arc/system/.local/",
    moved: "system/.local-guides/guide.md",
  },
  {
    path: "system/.internal/schemas/guide.json",
    output: ".arc/system/.internal/schemas/guide.json",
    pattern: ".arc/system/.internal/schemas/",
    moved: "system/.internal/schemas-guide/guide.json",
  },
])("reports the ignored install output $output and accepts moving it", ({ path, target = path, output, pattern, moved }) => {
  const table = makeClaimsTable([{ target, class: "Framework" }]);
  expect(checkInstallCoverage([path], table, unexpectedRead), "name the ignored output and its remedy")
    .toEqual([{
      code: "ignored-install-path",
      path,
      message: `Claim "${target}" maps "${path}" to ignored output "${output}" (pattern "${pattern}").`,
      remedy: "Move the file so it installs outside ARC's ignored paths, or move it out of arc/. "
        + "Retarget or remove any claim the move leaves matching nothing.",
    }]);
  expect(checkInstallCoverage([moved], literalClaims([moved]), unexpectedRead)).toEqual([]);
});

const SKILLS_README = "system/.internal/skills/README.md";
const GUIDE_SKILL = "system/.internal/skills/arc-guide/SKILL.md";
const GUIDE_README = "**Default skill set:**\n\n- `arc-guide` — Guide.\n";

function readSkillsReadme(content: string): (path: string) => string {
  return (path) => path === SKILLS_README ? content : unexpectedRead(path);
}

it("reports a conditioned skill glob even when a literal decides the skill", () => {
  const target = "system/.internal/skills/*/SKILL.md";
  const listing = [GUIDE_SKILL, SKILLS_README];
  const literal = { target: GUIDE_SKILL, class: "Framework" } as const;
  const readme = { target: SKILLS_README, class: "Framework" } as const;
  const glob = { target, class: "Framework" } as const;
  const table = makeClaimsTable([{ ...glob, condition: "pm.mode == external" }, literal, readme]);
  const read = readSkillsReadme(GUIDE_README);

  expect(checkInstallCoverage(listing, table, read), "name the conditioned skill claim and its remedy").toEqual([{
    code: "conditioned-skill-claim",
    path: target,
    message: `Skill claim "${target}" carries a condition.`,
    remedy: "Drop the condition.",
  }]);
  expect(checkInstallCoverage(listing, makeClaimsTable([glob, literal, readme]), read)).toEqual([]);
});

it.each(["project-tool", ".project-tool"])("reports a claimed skill without the prefix in %s", (name) => {
  const path = `system/.internal/skills/${name}/SKILL.md`;
  const read = readSkillsReadme("**Default skill set:**\n");
  const listing = [path, SKILLS_README];

  expect(checkInstallCoverage(listing, literalClaims(listing), read), "name the unprefixed skill source and its remedy")
    .toEqual([{
      code: "unprefixed-skill-source",
      path,
      message: `Claim "${path}" matches skill source "${path}" outside the arc- namespace.`,
      remedy: "Rename the skill directory with the arc- prefix, or move it out of arc/. "
        + "Retarget or remove any claim the move leaves matching nothing.",
    }]);
  const repaired = [`system/.internal/skills/arc-${name}/SKILL.md`, SKILLS_README];
  const repairedRead = readSkillsReadme(GUIDE_README.replace("arc-guide", `arc-${name}`));
  expect(checkInstallCoverage(repaired, literalClaims(repaired), repairedRead)).toEqual([]);
});

it.each(["**Default skill set:**", "## Default skill set"])("reports a claimed skill missing from %s", (heading) => {
  const listing = [GUIDE_SKILL, SKILLS_README];
  const table = literalClaims(listing);
  const otherSection = "## Examples\n\n- `arc-guide`\n\n";
  const before = readSkillsReadme(otherSection + heading + "\n");

  expect(checkInstallCoverage(listing, table, before), "name the missing skill and print the line to add").toEqual([{
    code: "undocumented-skill",
    path: SKILLS_README,
    message: `"${SKILLS_README}" omits claimed skill "arc-guide" from its Default skill set.`,
    remedy: "Add the line: - `arc-guide`",
  }]);
  const repaired = readSkillsReadme(otherSection + heading + "\n\n- `arc-guide`\n");
  expect(checkInstallCoverage(listing, table, repaired)).toEqual([]);
});

it("reports a default-list bullet that names no skill in a code span", () => {
  const listing = [GUIDE_SKILL, SKILLS_README];
  const table = literalClaims(listing);
  const plain = "- arc-forgotten — Description.\n";

  expect(checkInstallCoverage(listing, table, readSkillsReadme(GUIDE_README + plain)), "print the unreadable line")
    .toEqual([{
      code: "unreadable-readme-skill",
      path: SKILLS_README,
      message: `"${SKILLS_README}" has a Default skill set line that names no skill in a code span: ${plain.trimEnd()}`,
      remedy: "Write the skill name in a code span, as in - `arc-example`, or remove the line.",
    }]);
  expect(checkInstallCoverage(listing, table, readSkillsReadme(GUIDE_README))).toEqual([]);
});

it("reports an unclaimed skill in the default list and prints its full bullet for removal", () => {
  const listing = [GUIDE_SKILL, SKILLS_README];
  const table = literalClaims(listing);
  const extra = "- `arc-removed` — Description with `other code`.\n";
  const otherSection = "\n## Project examples\n\n- `local-tool`\n";
  const read = readSkillsReadme(GUIDE_README + extra + otherSection);

  expect(checkInstallCoverage(listing, table, read), "name the unclaimed skill and print the line to remove").toEqual([{
    code: "unclaimed-readme-skill",
    path: SKILLS_README,
    message: `"${SKILLS_README}" lists unclaimed skill "arc-removed" in its Default skill set.`,
    remedy: "Remove the line: " + extra.trimEnd(),
  }]);
  expect(checkInstallCoverage(listing, table, readSkillsReadme(GUIDE_README + otherSection))).toEqual([]);
});
