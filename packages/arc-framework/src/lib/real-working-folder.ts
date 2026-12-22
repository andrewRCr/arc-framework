/**
 * start a Windows command in its working folder's real path.
 *
 * Linux and macOS report a process's folder by its real path, however it was entered. Windows keeps the spelling it was
 * entered by, such as an 8.3 short name (`C:\Users\RUNNER~1`) or another letter case, while Git lists every checkout by
 * its real path, so a comparison between the two misses.
 *
 * @module
 */
import { realpathSync } from "node:fs";
import { win32 } from "node:path";

/** the process and filesystem calls the switch makes */
export interface WorkingFolderPorts {
  readonly platform: NodeJS.Platform;
  cwd(): string;
  /** Node's portable real path, which resolves links but keeps short names and letter case */
  resolveLinks(path: string): string;
  /** the operating system's own real path, which resolves all three */
  realpath(path: string): string;
  chdir(path: string): void;
}

const processPorts: WorkingFolderPorts = {
  platform: process.platform,
  cwd: () => process.cwd(),
  resolveLinks: (path) => realpathSync(path),
  realpath: (path) => realpathSync.native(path),
  chdir: (path) => { process.chdir(path); },
};

/**
 * switch a Windows process to its working folder's real path; other platforms already report it.
 *
 * only a spelling is corrected, so every relative path a caller typed still names the same file. a folder entered
 * through a link stays as entered, because `..` there names the link's parent. so does one whose real path is on
 * another drive, as with a mapped or substituted one, because a network path is not a folder every child process can
 * start in. a folder whose real path cannot be read or entered also stays: the command then meets the same fault and
 * reports it.
 */
export function enterRealWorkingFolder(ports: WorkingFolderPorts = processPorts): void {
  if (ports.platform !== "win32") return;
  try {
    const entered = ports.cwd();
    if (ports.resolveLinks(entered) !== entered) return;
    const real = ports.realpath(entered);
    if (real !== entered && driveOf(real) === driveOf(entered)) ports.chdir(real);
  } catch {
    // the spelling it was entered by still works for everything but a comparison with Git's list
  }
}

function driveOf(path: string): string {
  return win32.parse(path).root.toLowerCase();
}
