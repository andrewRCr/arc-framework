/** the record of a run as a person reads it: what a term, a state and an entry are called here, and every value set apart */
import type { AutonomyGrant } from "../store/kinds/autonomy/index.js";
import type { LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import { termLabel } from "./confirmation.js";
import { describeAutonomyLevel } from "./level-rule.js";
import { kindOf, type ShownLogEntry } from "./log-entries.js";
import { listWaiting } from "./offered-answers.js";
import { quoteBlock, quoteLine } from "./quoted.js";
import type { RunRecord } from "./show.js";
import { knownFacts } from "./standing.js";
import { asText } from "./stop-report.js";
import { GRANT_TERMS, SUSPENDING_TERMS, type AutonomyCoordinate, type GrantTermName } from "./terms.js";

/** put one record into words: the level, what has become of the grant, what waits for an answer, each term and the log */
export function composeRunRecord(record: RunRecord): string {
  const { workItem: { name, uid, kind } } = record;
  return [
    `**The run of ${kind === "errand" ? "Errand" : "design unit"} ${quoteLine(name)}** (UID ${quoteLine(uid)})`,
    levelWords(record), ...stateWords(record), ...waitingWords(record), ...grantWords(record), ...logWords(record.log),
  ].join("\n\n");
}

/** the level's words where no setting holds anything, for a run whose settings of the time no record keeps */
function givenLevel(level: AutonomyGrant["level"]): string {
  return describeAutonomyLevel({ level, ceiling: { state: "level", level }, commitInterlock: { state: "chosen", value: "on-workflow" }, pushInterlock: { state: "chosen", value: "on-workflow" } });
}

function levelWords({ workItem: { kind, finished }, level, standing: { records: { grant } } }: RunRecord): string {
  if (level !== null) return `**${describeAutonomyLevel(level)}**`;
  const given = grant.status === "whole" ? ` Its run was given at ${givenLevel(grant.grant.level)}.` : "";
  return finished ? `**This ${kind === "errand" ? "Errand" : "design unit"} is finished.**${given}` : `**No level applies to a design unit yet.**${given}`;
}

function stateWords({ standing }: RunRecord): string[] {
  const { grant: stored } = standing.records, its = stored.status === "whole" ? `Its grant ${quoteLine(stored.grant.id)}` : "Its grant";
  return [stateLine(standing, its, stored.status === "whole" ? stored.grant.subject.claimId : ""),
    ...standing.owed.status === "holds-unknown" ? ["The log holds an entry this version of ARC can't read, so nothing is released. Update ARC."] : []];
}

function stateLine(standing: RunRecord["standing"], its: string, claimId: string): string {
  switch (standing.state) {
    case "in-force": return `${its} is in force, and runs in ${standing.run?.here === true ? "this clone" : `the clone ${quoteLine(standing.run?.clone ?? "")} and not in this one. What is held above goes by this machine's settings`}.`;
    case "suspended": {
      const logged = standing.logged.map(({ id }) => quoteLine(id)).join(", ");
      const why = standing.changed.length > 0 ? `What has changed: ${standing.changed.map(coordinateWords).join(", ")}.` : `Everything is back as it was. The log's suspension ${logged} still stands.`;
      return `${its} is suspended, so it releases nothing until a person answers. ${why}`;
    }
    case "in-conflict": case "unreadable": return `${its} releases nothing until a person answers. ${asText(standing.condition)} ${asText(standing.remedy.text)}`;
    case "none": return standing.because === "no-record" ? "It has no grant." : standing.because === "ended" ? `${its} has ended.`
      : `${its} was given for the claim ${quoteLine(claimId)}, which is not one of an open Errand now.`;
  }
}

/** name what suspended a grant as the confirmation names it: a term by its label, a setting by its key */
function coordinateWords(coordinate: AutonomyCoordinate): string {
  const term = SUSPENDING_TERMS.find(({ name }) => name === coordinate);
  return term === undefined ? `the project's \`${coordinate === "ceiling" ? "autonomy.ceiling" : "branch.protection"}\`` : termLabel(term.name).toLowerCase();
}

/** each question with the commands that answer it. a finished Errand takes no answer, so its questions stay in the log alone */
function waitingWords({ workItem: { finished }, standing: { owed } }: RunRecord): string[] {
  const waiting = finished ? [] : listWaiting(knownFacts(owed));
  if (waiting.length === 0) return [];
  const items = waiting.map(({ entry, about, recommendation, answers }) => [`- ${quoteLine(entry)} ${asText(about)}`,
    ...recommendation === undefined ? [] : [`  - Recommended: ${asText(recommendation)}`], ...answers.map(({ command }) => `  - ${quoteLine(command.join(" "))}`)].join("\n"));
  return [`**Waiting for an answer.** Nothing is released while a stop is among them.\n\n${items.join("\n")}`];
}

function grantWords({ standing: { records: { grant } }, grantText, otherVersions }: RunRecord): string[] {
  const own = grant.status === "whole" ? [`**The grant ${quoteLine(grant.grant.id)}**`, ...termWords(grant.grant)]
    : grantText === null ? [] : ["**The grant as it is stored**", quoteBlock(grantText)];
  return [...own, ...otherVersions.flatMap(version => version.status === "whole"
    ? [`**Another version of the grant, ${quoteLine(version.grant.id)}**`, ...termWords(version.grant)]
    : [`**Another version of the grant, which this version of ARC can't read.** ${asText(version.condition)}`, quoteBlock(version.text)])];
}

interface Entry { readonly entry: string; readonly version: string }
const nameEntry = ({ entry, version }: Entry): string => `${quoteLine(entry)} at version ${quoteLine(version)}`;
const nameEntries = (entries: readonly Entry[]): string => entries.map(nameEntry).join(", ");

/** the words for each term. one added to `GRANT_TERMS` does not compile until it has words here */
const TERM_WORDS: Readonly<Record<GrantTermName, (grant: AutonomyGrant) => string>> = {
  work: ({ subject: { slug, uid, claimId }, source }) => `Errand ${quoteLine(slug)}, UID ${quoteLine(uid)}, under its claim ${quoteLine(claimId)}.`
    + (source === null ? " It was not given for a queue entry." : ` It was given for the inbox ${source.length === 1 ? "entry" : "entries"} ${nameEntries(source)}.`),
  owner: ({ coordinates }) => `${quoteLine(coordinates.owner)}.`,
  concern: ({ coordinates: { concern: { text, description } } }) => `The run was given for it as it stood then:\n\n${quoteBlock(text)}\n\n${description.length === 0 ? "Its description held no inbox entry."
    : `Its description held ${nameEntries(description)}.`}`,
  plan: ({ plan }) => plan === null ? "None came with this run." : `The run is held to it:\n\n${quoteBlock(plan)}`,
  acts: ({ acts }) => `It hands over ${acts.map(quoteLine).join(", ")}.`,
  publication: ({ coordinates: { publication: { repository, baseBranch, changeRequest } } }) =>
    `To ${quoteLine(repository)}, into ${quoteLine(baseBranch)}. ${changeRequest === null ? "No change request is recorded." : `Change request #${changeRequest}.`}`,
  "review-sources": ({ coordinates: { reviewSources } }) => reviewSources.length === 0 ? "Nobody: review was switched off." : `${reviewSources.map(quoteLine).join(", ")}.`,
  "chosen-review-source": ({ chosenReviewSource }) => chosenReviewSource === null ? "None." : `${quoteLine(chosenReviewSource)}.`,
  "pass-ceiling": ({ passCeiling }) => `At most ${passCeiling}.`,
};

function termWords(grant: AutonomyGrant): string[] {
  const { giver, level, clone, generation, spanStart, confirmation } = grant;
  return [
    [`- Given by ${quoteLine(giver.identity)} at ${quoteLine(giver.at)}${giver.relayed ? ", in words that a session passed on" : ""}`, `- Level ${quoteLine(level)}`,
      `- Runs in the clone ${quoteLine(clone)}`, `- Generation ${quoteLine(generation)}`,
      spanStart === null ? "- Reports start where the change leaves its base branch" : `- Reports start at the commit ${quoteLine(spanStart)}`,
      `- Confirmed by ${quoteLine(confirmation.id)}, whose whole text is in the JSON`].join("\n"),
    ...GRANT_TERMS.map(({ name }) => `**${termLabel(name)}.** ${TERM_WORDS[name](grant)}`),
  ];
}

function logWords(log: readonly ShownLogEntry[]): string[] {
  return log.length === 0 ? ["**The log.** It has no entries."] : ["**The log.** Every entry, in the order it is stored.", ...log.map(entryWords)];
}

// what its title says already
const IN_TITLE = new Set(["id", "type", "kind", "choice", "end"]);

function entryWords({ id, at, entry, grant, text }: ShownLogEntry): string {
  if (entry === null) return `${id === null ? "**Text in the log that no entry holds**" : `**An entry this version of ARC can't read,** ${quoteLine(id)}`}\n\n${quoteBlock(text)}`;
  const members = Object.entries(entry).filter(([name]) => !IN_TITLE.has(name)).map(([name, value]) => `- ${memberWords(name)}: ${generationWords(name, value, grant)}`);
  return [`**${titleOf(entry)}** ${quoteLine(entry.id)}, ${at ?? "at a time its title does not say"}`, members.join("\n")].filter(part => part !== "").join("\n\n");
}

/** an act's generation leads to its grant, and the change that ended the grant is its own entry */
function generationWords(name: string, value: unknown, grant: string | null | undefined): string {
  if (name !== "generation") return valueWords(value);
  return `${valueWords(value)}${grant === undefined || grant === null ? ", which no change in this log gave" : `, of the grant ${quoteLine(grant)}`}`;
}

/** what an entry is called, as its title in the log calls it */
function titleOf(entry: LoggedEntry): string {
  return `${entry.type.charAt(0).toUpperCase()}${entry.type.slice(1)}: ${kindOf(entry)}`;
}

const memberWords = (name: string): string => name.replace(/[A-Z]/gu, letter => ` ${letter.toLowerCase()}`);

/** every value is shown, so a member that a later entry gains is not left out. someone's words are text, and the rest are names */
function valueWords(value: unknown): string {
  if (value === null) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return /\s/u.test(value) ? asText(value) : quoteLine(value);
  if (Array.isArray(value)) return value.map(valueWords).join(", ");
  if (typeof value === "object") return Object.entries(value).map(([name, inside]) => `${memberWords(name)} ${valueWords(inside)}`).join(", ");
  throw new Error("An entry holds only what JSON can");
}
