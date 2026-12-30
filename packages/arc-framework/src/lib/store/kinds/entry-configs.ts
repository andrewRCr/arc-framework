/** Kind-owned grammar data, independent of registration and backend modules. */
import { PERSONAL_FIELDS } from "./entry-fields.js";
import type { EntryListConfig, OutcomeListConfig } from "../concurrency/entries.js";

/** each entry kind's section and managed-field declarations */
export const ENTRY_CONFIGS = {
  "personal/inbox": { shape: "heading", sections: ["Errand", "Work Unit"], managedFields: PERSONAL_FIELDS, boldTitles: true },
  "personal/working-memory": { shape: "field-header", sections: ["Memories"], managedFields: ["Remove when"] },
  "project-inbox/inbox": { shape: "heading", sections: ["Inbox"], managedFields: ["Created", "Kind", "Area", "Waits on", "Captured by", "Reviewed"] },
  "work-item/inbound": { shape: "heading", sections: ["Inbound"], managedFields: ["Created", "Captured by", "Reviewed", "Shapes", "Cites"] },
  "work-item/description": { shape: "heading", sections: ["Description"], managedFields: [...PERSONAL_FIELDS, "Cites"] },
  "personal/errand-queue": { shape: "heading", sections: ["Queue"], managedFields: ["Inbox", "Rank"] },
  "work-item/autonomy-log": { shape: "heading", sections: ["Log"], managedFields: [] },
} as const satisfies Record<string, EntryListConfig>;
/** A kind with a declared entry grammar. */
export type EntryKind = keyof typeof ENTRY_CONFIGS;

/** the grammar that a project's direction document shares with each person's own: outcomes, the entries that serve them,
 * and a last list of entries that serve none */
export const DIRECTION_CONFIG = {
  shape: "outcomes", lastList: "No outcome",
  outcomeFields: ["Why here", "By", "Done when"], entryFields: ["Why here", "Work"], topFields: ["Order confirmed"],
} as const satisfies OutcomeListConfig;
