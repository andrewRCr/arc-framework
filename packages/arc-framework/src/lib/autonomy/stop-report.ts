/** the text a person reads at a stop: what needs their word first, then what happened, the commits it covers and the one question */
import { escapeReviewFindingDisplayText } from "../../scripts/review-gate/core/finding-records.js";
import { plural } from "../../scripts/review-gate/core/findings-report.js";
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import { quoteShellArgument } from "../release/commit-message-retry.js";
import { parseAutonomyLog, type AutonomyEntry, type LoggedEntry, type ProvisionalDecision } from "../store/kinds/autonomy-log/index.js";
import { describeAutonomyLevel, type LevelRuleFacts } from "./level-rule.js";
import { readAutonomyLog, type AutonomyReversal } from "./log-reading.js";
import type { AutonomySpan, SpanRange, SpanStart } from "./span.js";
import { knownFacts } from "./standing.js";

/** how one check ended. its name and detail are shown as text on one line */
export interface StopCheck { readonly name: string; readonly result: "passed" | "failed" | "not-run"; readonly detail?: string }

/** another stop that waits for an answer: why it stopped, and for a break-out what was recommended */
export interface WaitingStop { readonly reason: string; readonly recommendation?: string | undefined }

/** what every ask of a run shows, whoever composes the ask itself */
export interface StopFacts {
  /** the level in force with what can hold it, each as read now */
  readonly level: LevelRuleFacts;
  /** the text of the work item's log, or null where it has none */
  readonly log: string | null;
  readonly span: AutonomySpan;
  /** the stops beside this one that still have no answer */
  readonly waiting?: readonly WaitingStop[];
}

/** what stopped the run where that is something found, and what the session would do about it */
export interface StopFinding {
  readonly found: string;
  readonly recommendation?: string;
  /** each other work item with the paths it changes too */
  readonly overlap?: readonly { readonly workItem: string; readonly paths: readonly string[] }[];
}

/** what only the caller knows beside that. a member with nothing in it is left out of the report */
export interface StopReportInput extends StopFacts {
  readonly finding?: StopFinding;
  /** the ask's one question, in Markdown */
  readonly question?: string;
  /** the changed behavior as its own output, in Markdown that the caller has checked: a code fence left open here hides what follows */
  readonly changed?: string;
  readonly checks?: readonly StopCheck[];
}

/**
 * compose the whole report for a stop
 * @returns Markdown to relay as it is
 */
export function composeStopReport({ finding, question, changed, checks = [], ...facts }: StopReportInput): string {
  const { decisions, record } = composeParts(facts, finding);
  return joinParts([...decisions, hasText(changed) ? `**What changed**\n\n${changed.trim()}` : null, renderChecks(checks), ...record,
    hasText(question) ? `**Question:** ${question.trim()}` : null]);
}

/**
 * compose what goes above an ask that something else composes, such as review's findings report. that ask follows it
 * unchanged, after a blank line
 * @returns Markdown to relay as it is, which ends in a divider
 */
export function composeAboveAsk(facts: StopFacts): string {
  const { decisions, record } = composeParts(facts);
  return joinParts([...decisions, ...record, "---"]);
}

/** one part of an ask, or null where it has nothing in it */
export type Part = string | null;
/** put the parts that have something in them one under the other */
export function joinParts(parts: readonly Part[]): string { return parts.filter(part => part !== null).join("\n\n"); }
function hasText(value: string | undefined): value is string { return value !== undefined && value.trim() !== ""; }

/** compose the parts both shapes share: the level with what needs a decision, and the record of what happened with the range */
function composeParts({ level, log, span, waiting = [] }: StopFacts, finding?: StopFinding): { readonly decisions: readonly Part[]; readonly record: readonly Part[] } {
  const reading = readAutonomyLog(log), { owedDecisions, reversals } = knownFacts(reading);
  const unread = reading.status === "whole" ? 0 : reading.unknown.length, { entries, when } = readLogged(log, span.range.start, unread);
  return {
    decisions: [
      `**${describeAutonomyLevel(level)}**`,
      renderUnread(unread),
      renderOwed(owedDecisions, span.uncommitted),
      ...finding === undefined ? [] : renderFinding(finding),
      renderWaiting(waiting),
      renderReversals(reversals, new Set(entries.map(({ id }) => id))),
      renderList(concernsTitle(when), renderConcerns(entries)),
    ],
    record: [renderDeviations(entries, when), renderRoutine(entries, when), renderRange(span), renderUncommitted(span.uncommitted)],
  };
}

/** list the other stops that wait. a lead of our own keeps someone's words off the start of a line */
export function renderWaiting(waiting: readonly WaitingStop[]): Part {
  return renderList("**Also waiting for your answer**", waiting.map(({ reason, recommendation }) =>
    `**Stopped:** ${recommendation === undefined ? asText(reason) : `${asSentence(reason)} Recommended: ${asText(recommendation)}`}`));
}

/** say that the log holds entries which this build can't read */
export function renderUnread(count: number): Part {
  return count === 0 ? null : `**This report can leave something out.** The log holds ${count} ${count === 1 ? "entry" : "entries"} this version of ARC can't read. Update ARC, then ask again.`;
}

/** the concerns a person may not have been shown, each as Markdown with its proposed route, and the heading they go under */
export interface UnshownConcerns { readonly title: string; readonly items: readonly string[] }

/**
 * list the concerns that no ask is sure to have shown, for a merge ask and for a run that ends with no report of its own. the
 * same rule picks them as picks what a report shows, and one more: a merge ask shows every concern the log held, so once it
 * has its answer none from before it is given again, whoever could have written
 */
export function listUnshownConcerns(log: string | null): UnshownConcerns {
  const { entries: logged } = parseAutonomyLog(log), reading = readAutonomyLog(log);
  const answered = new Set(logged.flatMap(entry => entry.type === "answer" ? [entry.to] : [])), stops = logged.filter(entry => entry.type === "stop").filter(({ id }) => answered.has(id)), last = stops.at(-1);
  const merge = stops.filter(({ kind }) => kind === "merge").at(-1), whole = reading.status === "whole";
  const { entries, when } = whole && merge !== undefined && !oneCloneWrote(logged) ? { entries: logged.slice(logged.indexOf(merge) + 1), when: "since the last answered merge ask" }
    : readLogged(log, last === undefined ? null : { by: "stop", stop: last.id }, whole ? 0 : reading.unknown.length);
  return { title: concernsTitle(when), items: renderConcerns(entries) };
}

const concernsTitle = (when: string): string => `**Found along the way ${when}.** A route is taken only once a person agrees to it.`;

function renderConcerns(entries: readonly LoggedEntry[]): string[] {
  return entries.flatMap(entry => entry.type === "deviation" && entry.kind === "concern" ? [`**${asSentence(entry.text)}** Proposed route: ${asText(entry.route)}`] : []);
}

/**
 * pick the entries the person has not been shown, with the words for them. no entry says what it was shown with. an entry
 * that was in the log at a stop stands before that stop, so where one clone alone has written, the rest is what came since.
 * a sync can put another clone's entry before a stop that never showed it, so wherever a second clone could have written,
 * every entry is shown again.
 */
function readLogged(log: string | null, start: SpanStart | null, unread: number): { readonly entries: readonly LoggedEntry[]; readonly when: string } {
  const { entries } = parseAutonomyLog(log);
  if (start?.by === "stop" && unread === 0 && oneCloneWrote(entries)) {
    return { entries: entries.slice(entries.findIndex(({ id }) => id === start.stop) + 1), when: "since the last answered stop" };
  }
  const answered = new Set(entries.flatMap(entry => entry.type === "answer" ? [entry.to] : []));
  const reported = entries.some(({ type, id }) => type === "stop" && answered.has(id));
  return { entries, when: reported ? "so far, some perhaps in an earlier report" : "so far" };
}

function renderFinding({ found, recommendation, overlap }: StopFinding): Part[] {
  return [`**What stopped the run:** ${asText(found)}`,
    overlap === undefined ? null : renderOverlap(overlap),
    recommendation === undefined ? null : `**Recommended:** ${asText(recommendation)}`];
}

function renderOverlap(overlap: NonNullable<StopFinding["overlap"]>): Part {
  const items = overlap.map(({ workItem, paths }) => `the work item ${asCode(workItem)} touches ${paths.map(asCode).join(", ")} too.`);
  return items.length === 1 ? `**Overlap:** ${items.join("")}` : `**Overlap**\n\n${items.map(item => `- ${item.charAt(0).toUpperCase()}${item.slice(1)}`).join("\n")}`;
}

/** whether the log shows one clone alone at work: only the clone a grant names can add to the log, until the grant moves or ends */
export function oneCloneWrote(entries: readonly LoggedEntry[]): boolean {
  const changes = entries.flatMap(entry => entry.type === "change" ? [entry.kind] : []);
  return changes.filter(kind => kind === "given").length === 1 && !changes.includes("moved") && !changes.includes("ended")
    && !entries.some(entry => entry.type === "answer" && entry.choice === "end");
}

/** list each decision that waits for a word, with what was open, chosen and set aside, and where it is */
export function renderOwed(decisions: readonly LoggedEntry<ProvisionalDecision>[], uncommitted: AutonomySpan["uncommitted"]): Part {
  if (decisions.length === 0) return null;
  const items = decisions.map((decision, index) => {
    const indent = " ".repeat(`${index + 1}. `.length);
    return [`${index + 1}. **${asText(decision.text)}**`, ...[`Undecided: ${asText(decision.undecided)}`, `Chosen: ${asText(decision.chosen)}`,
      `Set aside: ${asText(decision.setAside)}`, locateDecision(decision, uncommitted)].map(line => `${indent}- ${line}`)].join("\n");
  });
  return `**To confirm or reverse**\n\n${items.join("\n")}`;
}

/** say where a decision is: in its commit, or in files that still wait for one */
function locateDecision(decision: ProvisionalDecision, { changed, added }: AutonomySpan["uncommitted"]): string {
  if ("commit" in decision) return `Commit: \`git show ${shorten(decision.commit)}\``;
  const names = decision.files.map(file => `${asCode(file)}${added.includes(file) ? " (new)" : ""}`).join(", ");
  // the command shows neither a new file nor one that is committed by now, and a name it can't print whole would be another file's
  const shown = decision.files.filter(file => changed.includes(file) && showHidden(file) === file);
  // a colon at the start would make the name a pattern
  const paths = shown.map(file => quoteShellArgument(file.startsWith(":") ? `./${file}` : file));
  return `Files: ${names}${paths.length === 0 ? "" : `. ${asCode(`git diff HEAD -- ${paths.join(" ")}`)}`}`;
}

/** list each reversal that the person has not seen carried out: one with nothing done yet, or with an entry they have not seen */
export function renderReversals(reversals: readonly AutonomyReversal[], unseen: ReadonlySet<string>): Part {
  const open = reversals.filter(({ answers, done }) => done.length === 0 || [...answers, ...done].some(({ id }) => unseen.has(id)));
  return renderList("**Reversed**", open.map(({ of, decision, answers, done }) => [
    decision === null ? `**A decision this log does not hold,** ${asCode(of)}.` : `**${asSentence(decision.text)}** Chosen: ${asSentence(decision.chosen)}`,
    ...answers.map(({ text }) => `The answer: ${asSentence(text)}`),
    ...done.length === 0 ? ["Nothing has been done about it yet."] : done.map(({ text }) => `Done: ${asSentence(text)}`),
  ].join(" ")));
}

/** one line where every check passed, and otherwise a line for each that did not and one for the rest */
function renderChecks(checks: readonly StopCheck[]): Part {
  const clean = checks.filter(({ result }) => result === "passed"), passed = `${clean.length} passed (${clean.map(({ name }) => asText(name)).join(", ")})`;
  if (clean.length === checks.length) return clean.length === 0 ? null : `**Checks:** ${passed}`;
  const others = checks.filter(({ result }) => result !== "passed").map(({ name, result, detail }) => {
    const ended = `${asText(name)} ${result === "failed" ? "failed" : "did not run"}`;
    return hasText(detail) ? `**${ended}:** ${asText(detail)}` : `**${ended}**`;
  });
  return renderList("**Checks**", clean.length === 0 ? others : [...others, passed]);
}

const DEVIATION_NAMES = { signal: "Signal", reading: "Reading", stall: "Stall", correction: "Correction" } as const;

function renderDeviations(entries: readonly LoggedEntry[], when: string): Part {
  return renderList(`**Deviations ${when}**`, entries.flatMap(entry => {
    // a decision, a concern and a correction that a reversal asked for each have a part of their own
    if (entry.type !== "deviation" || entry.kind === "provisional" || entry.kind === "concern" || "reverses" in entry) return [];
    return [`${DEVIATION_NAMES[entry.kind]}: ${asText(entry.text)}`];
  }));
}

type AutonomyAct = Extract<AutonomyEntry, { type: "act" }>;
const ACT_NAMES: Readonly<Record<AutonomyAct["kind"], readonly [name: string, suffix: string]>> = {
  commit: ["commit", "s"], review: ["review launch", "es"], "base-merge": ["base merge", "s"], publish: ["publication", "s"], merge: ["merge", "s"],
};

/** count the acts the grant released. one that was interrupted is logged again when it is retried, for the same target */
function renderRoutine(entries: readonly LoggedEntry[], when: string): Part {
  const acts = entries.filter(entry => entry.type === "act");
  const counts = Object.entries(ACT_NAMES).flatMap(([kind, [name, suffix]]) => {
    const targets = new Set(acts.filter(act => act.kind === kind).map(({ target }) => canonicalize(target)));
    return targets.size === 0 ? [] : [plural(targets.size, name, suffix)];
  });
  return counts.length === 0 ? null : `**Routine acts ${when}:** ${counts.join(", ")} (\`arc autonomy show\` lists each)`;
}

/** say which commits a person is asked about, with the command that shows them */
export function renderRange({ to, range }: AutonomySpan): Part {
  if (range.start === null) return `**Range:** up to ${asCode(shorten(to))}, from a start that can't be found. ${asText(range.condition)}`;
  const { start, from, commits } = range, where = `${asCode(shorten(from))}, ${describeStart(start)}`;
  const unfetched = start.by === "review" && !start.fetched ? `${asCode(start.baseBranch)} could not be fetched. This starts from the copy this clone last fetched, `
    + `so it can list commits ${asCode(start.baseBranch)} already holds.` : null;
  if (commits.length === 0) return joinParts([`**Range:** no commits since ${where}`, unfetched]);
  return joinParts([`**Range:** ${plural(commits.length, "commit")} after ${where}, up to ${asCode(shorten(to))}`, unfetched,
    commits.map(({ commit, subject }) => `- ${asCode(shorten(commit))} ${subject.trim() === "" ? "(no subject)" : asCode(subject)}`).join("\n"),
    ...renderCommand(range, to)]);
}

function describeStart(start: SpanStart): string {
  if (start.by === "stop") return "where the last answered stop was shown";
  return start.by === "grant" ? "where the run started" : `where this change leaves ${asCode(start.baseBranch)}`;
}

/** the command that shows the range. ARC never runs it, and the person's own one shows one diff, which a merge would fill with other changes */
function renderCommand({ from, merged, diffCommand }: SpanRange, to: string): string[] {
  if (merged === null) return ["As one diff:", asBlock((diffCommand ?? "git diff {from} {to}").replaceAll("{from}", from).replaceAll("{to}", to))];
  const alone = "so this shows each listed commit alone:";
  const why = merged.baseCommits > 0 ? `The base branch's own ${plural(merged.baseCommits, "commit")} ${merged.baseCommits === 1 ? "is" : "are"} not listed. One diff would show `
    + `${merged.baseCommits === 1 ? "it" : "them"} too, ${alone}`
    : `A merge brought some of these in${merged.base === null ? ", and this clone has no copy of the base branch to tell its commits by" : ""}. One diff would mix them, ${alone}`;
  return [why, asBlock(`git log --reverse -p --cc ${from}..${to}${merged.base === null ? "" : ` ^${merged.base}`}`)];
}

/** list what is not committed: the command that shows it, and the new files which that command leaves out */
export function renderUncommitted({ changed, added, merging }: AutonomySpan["uncommitted"]): Part {
  const command = "`git diff HEAD`";
  return renderList("**Not committed yet**", [
    ...merging === true ? ["A merge is in progress, so these hold the base's changes as well as this work's own, and nothing here tells the two apart"] : [],
    ...changed.length === 0 ? [] : [`${plural(changed.length, "changed file")}, shown by ${command}`],
    ...added.length === 0 ? [] : [`${plural(added.length, "new file")}, which ${changed.length === 0 ? command : "that command"} does not show: ${added.map(asCode).join(", ")}`],
  ]);
}

/** put items under a title, or give nothing where there are none */
export function renderList(title: string, items: readonly string[]): Part {
  return items.length === 0 ? null : `${title}\n\n${items.map(item => `- ${item}`).join("\n")}`;
}

/** enough of a commit's ID to find it by */
export function shorten(commit: string): string { return commit.slice(0, 12); }

/** show a character that prints as nothing, or changes how the rest prints, by its number */
function showHidden(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, character => `\\u{${character.codePointAt(0)?.toString(16) ?? ""}}`);
}

/** put someone's words on one line, with nothing in them that Markdown would act on. they never open a line, where a `#` or a `-` still would */
export function asText(value: string): string { return escapeReviewFindingDisplayText(showHidden(value.replace(/\s+/gu, " ").trim())); }

/** the same, ended so that another sentence can follow */
export function asSentence(value: string): string {
  const text = asText(value);
  return /[.!?]$/u.test(text) ? text : `${text}.`;
}

/** set a name or a commit's subject apart as a code span, which no backtick of its own can end */
export function asCode(value: string): string {
  const text = showHidden(value), fence = "`".repeat(longestBackticks(text) + 1), pad = /^[` ]|[` ]$/u.test(text) ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** set a command apart to copy, in a code block that no line of its own can end */
function asBlock(command: string): string {
  const fence = "`".repeat(Math.max(3, longestBackticks(command) + 1));
  return `${fence}\n${command}\n${fence}`;
}

function longestBackticks(text: string): number { return Math.max(0, ...Array.from(text.matchAll(/`+/gu), ([run]) => run.length)); }
