/** what a person's reply to a merge ask releases where no grant stands: one commit that corrects a decision the reply reversed. the log alone says so */
import { parseAutonomyLog, type AutonomyEntry, type AutonomyStop, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";

type MergeStop = Extract<AutonomyStop, { kind: "merge" }>;

/** whether a grant released a commit on top of a head */
export function isCommitOn(entry: AutonomyEntry, parent: string | null): boolean { return entry.type === "act" && entry.kind === "commit" && entry.target.parent === parent; }

/**
 * find each answered merge ask whose reply reversed a decision that rode on it, whatever the ask itself was answered. that
 * reply approves the correction at the head the ask was shown at, as a look's answer approves its fixes. the reply ends at
 * the next stop, which takes its own. nothing is left of it once a grant released a commit on that head, or once anything
 * else was asked there
 */
export function findReversedAsks(log: string | null): readonly LoggedEntry<MergeStop>[] {
  const { entries } = parseAutonomyLog(log), answered = new Set(entries.flatMap(entry => entry.type === "answer" ? [entry.to] : []));
  if (!showsOrder(entries)) return [];
  return entries.flatMap((ask, place) => {
    if (ask.type !== "stop" || ask.kind !== "merge" || !ask.decision || !answered.has(ask.id) || entries.some(entry => isCommitOn(entry, ask.head))) return [];
    const rode = new Set(entries.slice(0, place).map(({ id }) => id)), later = entries.slice(place + 1), next = later.findIndex(({ type }) => type === "stop");
    if (later.some(entry => entry.type === "stop" && entry.head === ask.head)) return [];
    return later.slice(0, next === -1 ? later.length : next).some(entry => entry.type === "answer" && entry.choice === "reverse" && rode.has(entry.to)) ? [ask] : [];
  });
}

/** whether a reply to a merge ask in this log could release a correction, so that the ask promises no more than the check will find */
export function canCoverCorrection(log: string | null): boolean { return showsOrder(parseAutonomyLog(log).entries); }

/**
 * whether each entry's place is taken to say what came before it. a sync puts a second clone's entries among the others, and
 * a run that was given again, was moved or has two ends shows one. any clone that holds the Errand can write once its run has
 * ended, and no entry says which did, so one end alone is no sign of a second
 */
function showsOrder(entries: readonly LoggedEntry[]): boolean {
  const changes = entries.flatMap(entry => entry.type === "change" ? [entry.kind] : []), count = (kind: string): number => changes.filter(each => each === kind).length;
  return count("given") === 1 && count("moved") === 0 && count("ended") <= 1;
}
