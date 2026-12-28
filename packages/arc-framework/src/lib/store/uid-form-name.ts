/** names with the form of a UID, which every command that takes a name or a UID reads as a UID */
import { StoredUidSchema } from "./identity.js";

/**
 * say why a new work item or cohort cannot take a name that has the form of a UID
 *
 * @param name - proposed name, already a valid slug
 * @returns the condition to report, or `undefined` when no command reads the name as a UID
 */
export function uidFormCondition(name: string): string | undefined {
  return StoredUidSchema.safeParse(name).success
    ? `Slug \`${name}\` has the form of a UID, so a command given it would select whatever has that UID.` : undefined;
}
