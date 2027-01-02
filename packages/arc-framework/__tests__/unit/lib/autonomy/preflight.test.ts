/** what a person is told beside a confirmation: the commands a run makes alone, and the settings that can't be used */
import { describe, expect, it } from "vitest";
import { composePreflight, type PreflightFacts } from "../../../../src/lib/autonomy/preflight.js";

const facts = (changes: Partial<PreflightFacts> = {}): PreflightFacts => ({ route: { taskCommit: "raw", workflowPush: "raw" }, reviewSources: ["delegated-agent"], opensErrands: false, unusable: [], ...changes });
const LOCAL = ["arc review local", "arc review reduce"], HOSTED = ["arc base drift", "arc review hosted request", "arc review hosted await"];
/** what a run does with either reader: size what is read, and answer what it found */
const EITHER = ["arc review changeset resolve", "arc review respond"];
const QUEUE = ["arc errand next", "arc errand check", "arc errand open"];

describe("the commands a pre-flight names", () => {
  it.each<[string, PreflightFacts["route"], runs: string[], not: string[]]>([
    ["plain Git", { taskCommit: "raw", workflowPush: "raw" }, ["git commit", "git push"], ["arc release commit", "arc release push"]],
    ["ARC's own commands", { taskCommit: "wrapper", workflowPush: "wrapper" }, ["arc release commit", "arc release push"], ["git commit", "git push"]],
    ["one of each", { taskCommit: "wrapper", workflowPush: "raw" }, ["arc release commit", "git push"], ["git commit", "arc release push"]],
  ])("follow the routing in force: %s", (_what, route, runs, not) => {
    const { commands, text } = composePreflight(facts({ route }));
    expect(commands).toEqual(expect.arrayContaining(runs));
    expect(commands.filter(command => not.includes(command))).toEqual([]);
    expect(text.includes("arc release setup print-patterns")).toBe(runs.some(command => command.startsWith("arc release")));
  });
  it.each<[string, string[], runs: string[], not: string[]]>([
    ["a local source", ["delegated-agent"], [...LOCAL, ...EITHER], HOSTED], ["a hosted source", ["codex-pr"], [...HOSTED, ...EITHER], LOCAL],
    ["both", ["delegated-agent", "codex-pr"], [...LOCAL, ...HOSTED, ...EITHER], []], ["review off", [], [], [...LOCAL, ...HOSTED, ...EITHER]],
  ])("cover the review that the project has: %s", (_what, reviewSources, runs, not) => {
    const { commands } = composePreflight(facts({ reviewSources }));
    expect(commands).toEqual(expect.arrayContaining(runs));
    expect(commands.filter(command => not.includes(command))).toEqual([]);
  });
  it.each<[string, boolean, runs: string[], not: string[]]>([["one Errand", false, [], QUEUE], ["queued entries", true, QUEUE, []]])("open an Errand only where the run is of %s", (_what, opensErrands, runs, not) => {
    const { commands } = composePreflight(facts({ opensErrands }));
    expect(commands).toEqual(expect.arrayContaining(runs));
    expect(commands.filter(command => not.includes(command))).toEqual([]);
  });
  it("cover the checks, the change request, the base merge, the wait before the merge, the boundaries, the log and a recovery, and each is in the text as well", () => {
    const { commands, text } = composePreflight(facts());
    expect(commands).toEqual(expect.arrayContaining(["arc check", "arc review report", "git add", "arc review resolve", "arc review change-request open", "arc review checks await", "arc review merge-method resolve", "arc errand merge",
      "arc autonomy boundary", "arc autonomy note", "arc autonomy answer", "arc autonomy show", "arc recover audit"]));
    for (const command of commands) expect(text).toContain(`- \`${command}\`\n`);
  });
  it("leave out what only a person's own answer starts", () => {
    const { commands } = composePreflight(facts({ reviewSources: ["delegated-agent", "codex-pr"], opensErrands: true }));
    for (const command of ["arc review stop", "arc review hosted dismiss", "arc review hosted settle", "arc autonomy set", "arc merge lock release", "git merge"]) expect(commands).not.toContain(command);
  });
  it("come with how a person allows one, and with what ARC can't verify", () => {
    const { text } = composePreflight(facts());
    expect(text).toMatch(/add a rule for it to your harness's permissions once\. Then watch one call of it run with no prompt\./u);
    expect(text).toContain("ARC can't read those rules, so it can't verify any of this.");
    expect(text).toContain("no part of what you answer");
  });
});

describe("the settings a pre-flight names", () => {
  it("are each one that is invalid, empty or unreadable, with what is wrong quoted", () => {
    const unusable = [{ setting: "arc.commitInterlock", cause: "invalid", reason: "arc.commitInterlock: '**yes**' is not valid" },
      { setting: "arc.pushInterlock", cause: "empty", reason: "arc.pushInterlock is set but empty" }] as const;
    const preflight = composePreflight(facts({ unusable }));
    expect(preflight.unusable).toEqual(unusable);
    for (const { reason } of unusable) expect(preflight.text).toContain(`- \`${reason}\``);
  });
  it("are left out of the text where there are none", () => { expect(composePreflight(facts()).text).not.toContain("can't use what is there"); });
});
