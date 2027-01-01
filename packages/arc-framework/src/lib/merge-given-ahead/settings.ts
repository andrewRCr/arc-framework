/** the settings that decide whether a merge can be given ahead, as they stand at one commit */
import { posix } from "node:path";

import { parseArcConfig } from "../config/index.js";
import { getArcConfigField, PATH_LIST_FORM, pathListPatterns } from "../config/schema.js";
import { ARC_CONFIG_SUFFIX } from "../constants.js";
import { readGitBlobEntries } from "../io-context.js";
import { canonicalDigest, type CanonicalDigest } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";

const SWITCH = getArcConfigField("merge.given_ahead");
const LIST = getArcConfigField("merge.given_ahead_excluded_paths");
const LIMIT = getArcConfigField("merge.given_ahead_max_lines");
const SETTINGS_PATH = posix.join(resolveArcPath({ kind: "arc-root" }), ...ARC_CONFIG_SUFFIX);

/** whether a merge can be given ahead, with the terms it goes by, or why it can't or can't be told */
export type GivenAheadSettings =
  | {
    readonly state: "on";
    /** the patterns no changed path may match, in the order written */
    readonly excludedPaths: readonly string[];
    /** the most changed lines the merge may take */
    readonly maxLines: number;
    /** names the list and the limit together, so a caller can tell later whether either has changed */
    readonly termsDigest: CanonicalDigest;
  }
  | { readonly state: "off"; readonly reason: string }
  | { readonly state: "unread"; readonly reason: string };

/**
 * decide from the text of a settings file whether a merge can be given ahead
 *
 * @param text - the whole `arc-config.yml`
 * @returns on with its terms, or off with the first setting that keeps it off
 */
export function parseGivenAheadSettings(text: string): Exclude<GivenAheadSettings, { state: "unread" }> {
  const config = parseArcConfig(text);
  // a quoted empty switch is an unset one, as config validation reports it
  const given = config[SWITCH.key] || SWITCH.defaultValue;
  if (given !== "true") return { state: "off", reason: `${SWITCH.key} is '${given}', not 'true'` };

  const list = config[LIST.key];
  if (list === undefined) return { state: "off", reason: `${LIST.key} names no list` };
  const excludedPaths = pathListPatterns(list);
  if (excludedPaths === undefined) return { state: "off", reason: `${LIST.key} must be ${PATH_LIST_FORM} (got '${list}')` };

  const limit = config[LIMIT.key] ?? LIMIT.defaultValue;
  if (!LIMIT.schema.safeParse(limit).success) {
    return { state: "off", reason: `${LIMIT.key} must be a positive integer (got '${limit}')` };
  }
  const maxLines = Number(limit);
  return { state: "on", excludedPaths, maxLines, termsDigest: canonicalDigest({ excludedPaths, maxLines }) };
}

/**
 * read from Git whether a merge can be given ahead under the settings a commit holds.
 *
 * the checkout's own copy never counts, so a change can't loosen the settings for its own merge, and every clone that
 * holds the commit gets the same answer. nothing is fetched.
 *
 * @param cwd - any folder of the checkout whose repository holds the commit
 * @param commit - the commit to read the settings at
 * @returns on with its terms, off with the reason, or unread where Git can't read the file there or it isn't UTF-8
 */
export async function readGivenAheadSettings(cwd: string, commit: string): Promise<GivenAheadSettings> {
  let text: string;
  try {
    const file = (await readGitBlobEntries(cwd, commit, [SETTINGS_PATH], { objectAccess: "local-only" })).get(SETTINGS_PATH);
    if (file === undefined) return { state: "off", reason: `${commit} holds no ${SETTINGS_PATH}` };
    // a byte replaced in decoding would change the path a pattern names, so a file that isn't UTF-8 is not read at all
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(file.bytes);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { state: "unread",
      reason: `Cannot read ${SETTINGS_PATH} at ${commit}. If this clone does not hold that commit, fetch it. ${detail}` };
  }
  return parseGivenAheadSettings(text);
}
