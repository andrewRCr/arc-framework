/** what could halt a run before its next stop, said beside the question and never part of it. it warns and refuses nothing */
import { REVIEW_SOURCE_CAPABILITIES } from "../../scripts/review-gate/policy/review-source-eligibility.js";
import type { ReleaseRoutingValue } from "../release/routing.js";
import { quoteLine } from "./quoted.js";

/** a setting that is there and can't be used, with why in words for the person */
export interface UnusableSetting { readonly setting: string; readonly cause: "invalid" | "empty" | "unreadable"; readonly reason: string }

/** what the pre-flight goes by, each value already read */
export interface PreflightFacts {
  /** the routing in force, which says whether ARC's commands or plain Git commit and push */
  readonly route: Pick<ReleaseRoutingValue, "taskCommit" | "workflowPush">;
  /** the configured review sources, which say whether review runs here, on the host or not at all */
  readonly reviewSources: readonly string[];
  /** whether the run is of queued entries, each of which it opens with nobody asked */
  readonly opensErrands: boolean;
  readonly unusable: readonly UnusableSetting[];
}

/** the commands a run makes with nobody there to allow one, the settings that can't be used, and both in words */
export interface Preflight { readonly commands: readonly string[]; readonly unusable: readonly UnusableSetting[]; readonly text: string }

/** name what a person can put right before they leave a run to itself */
export function composePreflight(facts: PreflightFacts): Preflight {
  const commands = runCommands(facts), { unusable } = facts;
  const text = [
    "**Before the run.** This is advice, and no part of what you answer. The run goes on by itself only where your harness runs each of these with no prompt, beside the project's own build and test commands:",
    commands.map(command => `- \`${command}\``).join("\n"),
    "To allow one, add a rule for it to your harness's permissions once. Then watch one call of it run with no prompt. ARC can't read those rules, so it can't verify any of this.",
    ...(commands.some(command => command.startsWith("arc release ")) ? ["`arc release setup print-patterns` prints the rules for the `arc release` commands."] : []),
    ...(unusable.length === 0 ? [] : [`Put ${unusable.length === 1 ? "this setting" : "these settings"} right first, since ARC can't use what is there:\n\n${unusable.map(({ reason }) => `- ${quoteLine(reason)}`).join("\n")}`]),
  ].join("\n\n");
  return { commands, unusable, text };
}

/** each command by the words a rule matches, in the order a run comes to it */
function runCommands({ route, reviewSources, opensErrands }: PreflightFacts): string[] {
  const actions = new Set(reviewSources.map(source => REVIEW_SOURCE_CAPABILITIES[source]?.nextAction));
  return [
    ...(opensErrands ? ["arc errand next", "arc errand check", "arc errand open"] : []),
    "arc check", "arc review report", "git add", route.taskCommit === "wrapper" ? "arc release commit" : "git commit",
    "arc review resolve", "arc review status",
    // whoever reads, each launch is sized first, and what the read found is put to the person and its fix recorded
    ...(actions.size > 0 ? ["arc review changeset resolve"] : []),
    ...(actions.has("local-prepare") ? ["arc review local", "arc review reduce"] : []),
    // a pushed fix can leave the description of an open pull request untrue, and the host's own command puts that right
    ...(actions.size > 0 ? ["arc review respond", "gh pr edit"] : []),
    // it opens the change request under the project's merge lock, so the lock needs no command of its own
    route.workflowPush === "wrapper" ? "arc release push" : "git push", "arc review change-request open",
    ...(actions.has("hosted-request") ? ["arc base drift", "arc review hosted request", "arc review hosted await"] : []),
    // the merge command is also the one that brings a clean base in. one that has to come by hand waits for a person first
    "arc review merge-method resolve", "arc review checks await", "arc errand merge",
    // before each commit, the publication and the merge, and at any point of the run: what it did, what it has to ask, and what the person said to that
    "arc autonomy boundary", "arc autonomy note", "arc autonomy answer", "arc autonomy show",
    // a session that takes the run over once the one before it was compacted
    "arc recover audit",
  ];
}
