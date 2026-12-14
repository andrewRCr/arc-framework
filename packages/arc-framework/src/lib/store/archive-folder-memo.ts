/** Retain an archive folder's decoded values and preserve ownership of its path bytes. */
import type { ArchivedFolder } from "./ref/archive-read.js";
import type { CapturedRefDiagnostic } from "./ref/capture-diagnostic.js";
import { freezeValueLike } from "./ref/freeze-value.js";

type ArchiveOutcome = ArchivedFolder | CapturedRefDiagnostic | undefined;

export class ArchiveFolderMemo {
  private readonly outcomes = new Map<string, ArchiveOutcome>();

  /** Decode a newly acquired folder once, returning private copies of any raw path bytes. */
  read(key: string, decode: () => ArchiveOutcome): ArchiveOutcome {
    if (!this.outcomes.has(key)) this.outcomes.set(key, freezeArchiveOutcome(decode()));
    return copyFolderRawPaths(this.outcomes.get(key));
  }
}

function freezeArchiveOutcome(result: ArchiveOutcome): ArchiveOutcome {
  if (result && "entries" in result) {
    const { entries, ...controls } = result;
    freezeValueLike(controls);
    entries.forEach(entry => Object.freeze(entry));
    Object.freeze(entries);
    Object.freeze(result);
  } else freezeValueLike(result);
  return result;
}

function copyFolderRawPaths(result: ArchiveOutcome): ArchiveOutcome {
  if (!result || !("entries" in result) || !result.entries.some(({ rawPath }) => rawPath !== undefined)) return result;
  const entries = result.entries.map(entry => entry.rawPath === undefined
    ? entry : Object.freeze({ ...entry, rawPath: new Uint8Array(entry.rawPath) }));
  Object.freeze(entries);
  return Object.freeze({ ...result, entries });
}
