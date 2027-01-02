/** what other work in flight has in common with a change, and which of it a person has not answered for yet, both from values already read */
import { addAutonomyEntry, parseAutonomyLog, type AutonomyStop, type WorkOverlap } from "../store/kinds/autonomy-log/index.js";

/**
 * list what no person has answered for yet: each path that other work changes too and that no answered break-out names
 * for that same work. it makes no difference what the answer was, or whether ARC or a session raised it
 * @param log - the text of the run's log, or null where there is none
 * @param found - each other work item with the paths it has in common with this change
 */
export function findNewOverlaps(log: string | null, found: readonly WorkOverlap[]): readonly WorkOverlap[] {
  const { entries } = parseAutonomyLog(log), answered = new Set(entries.flatMap(entry => entry.type === "answer" ? [entry.to] : []));
  const known = entries.flatMap(entry => entry.type === "stop" && entry.kind === "break-out" && answered.has(entry.id) ? entry.overlap ?? [] : []);
  return found.flatMap(work => {
    const settled = new Set(known.filter(other => isSameWork(other, work)).flatMap(({ paths }) => paths)), paths = work.paths.filter(path => !settled.has(path));
    return paths.length === 0 ? [] : [{ ...work, paths }];
  });
}

/** compare two by UID, since other work can take a name once its holder has finished. a claim that has no UID goes by its name */
function isSameWork(one: WorkOverlap, other: WorkOverlap): boolean { return one.uid === other.uid && (one.uid !== undefined || one.workItem === other.workItem); }

/**
 * make the one break-out for overlaps that are new. it names as many as an entry of the log holds, in the order given, and
 * its reason counts the rest, which are still new once it has its answer
 * @returns the stop. a path too long for any entry is thrown, since a stop without it would hide it
 */
export function stopForOverlaps(fresh: readonly WorkOverlap[], at: Pick<AutonomyStop, "boundary" | "level" | "head">): AutonomyStop {
  const pairs = fresh.flatMap(({ paths, ...work }, index) => paths.map(path => ({ index, work, path })));
  const naming = (count: number): AutonomyStop => {
    const named = pairs.slice(0, count), overlap = fresh.flatMap((work, index) => {
      const paths = named.filter(pair => pair.index === index).map(({ path }) => path);
      return paths.length === 0 ? [] : [{ ...work, paths }];
    });
    return { type: "stop", kind: "break-out", ...at, reason: describeOverlaps(count, pairs.length), imposedBy: "arc", decision: true, overlap };
  };
  const whole = naming(pairs.length);
  if (fitsEntry(whole)) return whole;
  let count = 0;
  while (fitsEntry(naming(count + 1))) count += 1;
  const [first] = pairs;
  if (count === 0) throw new Error(`The path ${first?.path ?? ""}, which ${first?.work.workItem ?? ""} changes too, is too long for an entry of the run's log. So no stop can name it, and nothing was released.`);
  return naming(count);
}

function describeOverlaps(named: number, all: number): string {
  const found = `Other work in flight changes ${all === 1 ? "a path" : "paths"} that this change touches too.`;
  return named === all ? found : `${found} Of these ${all} overlaps, ${named} are listed here. The other ${all - named} stop the run next, once this has its answer.`;
}

/** every entry of one type and kind has a title and an ID of the same length, so any draw measures it */
function fitsEntry(stop: AutonomyStop): boolean { return addAutonomyEntry(null, stop, { at: new Date(0), random: () => 0 }).status === "added"; }
