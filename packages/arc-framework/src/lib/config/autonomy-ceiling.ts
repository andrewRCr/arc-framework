/** the highest autonomy level a project lets a person grant */
import { readFile } from "node:fs/promises";

import { parseArcConfig } from "./index.js";
import { getArcConfigField, type ArcConfigEnumValue } from "./schema.js";
import { configSettingsPath } from "./status-reader.js";

const CEILING_FIELD = getArcConfigField("autonomy.ceiling");

/** an autonomy level a project can set as its ceiling */
export type AutonomyCeilingLevel = ArcConfigEnumValue<"autonomy.ceiling">;

/** the project's ceiling, or why the setting can't be made out, which allows no grant */
export type AutonomyCeiling =
  | { readonly state: "level"; readonly level: AutonomyCeilingLevel }
  | {
    readonly state: "no-grant";
    readonly cause: "invalid" | "unreadable";
    /** names what is wrong, for the person to read */
    readonly reason: string;
  };

/**
 * read the project's autonomy ceiling from a checkout's `arc-config.yml`.
 *
 * the shared settings reader gives an invalid value as written, and every default for a file it can't read. the default
 * here is the value that allows grants, so this read keeps both apart from a ceiling the project set or left unset.
 *
 * @param cwd - checkout root
 * @returns the level, the default where the project set none, or why no grant is allowed
 */
export async function readAutonomyCeiling(cwd: string): Promise<AutonomyCeiling> {
  let configured: string | undefined;
  try {
    configured = parseArcConfig(await readFile(configSettingsPath(cwd), "utf8"))[CEILING_FIELD.key];
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { state: "no-grant", cause: "unreadable", reason: `Unable to read arc-config.yml: ${detail}` };
  }
  // an empty value is an unset one for every setting of this kind, and config validation reports it so
  if (configured === undefined || configured === "") return { state: "level", level: CEILING_FIELD.defaultValue };
  const level = CEILING_FIELD.policy.values.find((value) => value === configured);
  if (level !== undefined) return { state: "level", level };
  return { state: "no-grant", cause: "invalid", reason: `${CEILING_FIELD.key}: '${configured}' is not valid `
    + `(expected: ${CEILING_FIELD.policy.values.join(" | ")})` };
}
