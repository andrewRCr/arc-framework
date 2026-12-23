/** unit tests for starting a Windows command in its working folder's real path */
import { describe, expect, it, vi } from "vitest";
import { enterRealWorkingFolder, type WorkingFolderPorts } from "../../../src/lib/real-working-folder.js";

const real = "C:\\Users\\runneradmin\\field-notes";

function ports(entered: string, overrides: Partial<Omit<WorkingFolderPorts, "chdir">> = {}) {
  return { platform: "win32" as const, cwd: () => entered, resolveLinks: (path: string) => path,
    realpath: vi.fn(() => real), ...overrides, chdir: vi.fn<WorkingFolderPorts["chdir"]>() };
}

describe("enterRealWorkingFolder", () => {
  it.each([
    ["an 8.3 short name", "C:\\Users\\RUNNER~1\\FIELD-~1"],
    ["another letter case", "c:\\users\\runneradmin\\Field-Notes"],
  ])("switches a folder entered by %s to its real path", (_spelling, entered) => {
    const folder = ports(entered);
    enterRealWorkingFolder(folder);
    expect(folder.realpath).toHaveBeenCalledWith(entered);
    expect(folder.chdir.mock.calls).toEqual([[real]]);
  });

  it("stays put when the folder is already spelled by its real path", () => {
    const folder = ports(real);
    enterRealWorkingFolder(folder);
    expect(folder.chdir).not.toHaveBeenCalled();
  });

  it("stays put when the folder was entered through a link, so a relative path still names the same file", () => {
    const folder = ports("C:\\views\\field-notes", { resolveLinks: () => real });
    enterRealWorkingFolder(folder);
    expect(folder.chdir).not.toHaveBeenCalled();
  });

  it.each([
    ["a mapped network drive", "Z:\\field-notes", "\\\\server\\share\\field-notes"],
    ["a substituted drive", "S:\\field-notes", real],
  ])("keeps %s, whose real path is on another drive", (_kind, entered, target) => {
    const folder = ports(entered, { realpath: () => target });
    enterRealWorkingFolder(folder);
    expect(folder.chdir).not.toHaveBeenCalled();
  });

  it.each(["linux", "darwin"] as const)("does nothing on %s", (platform) => {
    const folder = ports("/work/field-notes", { platform });
    enterRealWorkingFolder(folder);
    expect(folder.realpath).not.toHaveBeenCalled();
    expect(folder.chdir).not.toHaveBeenCalled();
  });

  it("leaves a fault for the command to report", () => {
    const fault = (): never => { throw Object.assign(new Error("unreadable"), { code: "ENOENT" }); };
    const entered = "C:\\Users\\RUNNER~1\\FIELD-~1";
    expect(() => { enterRealWorkingFolder(ports(entered, { cwd: fault })); }).not.toThrow();
    expect(() => { enterRealWorkingFolder(ports(entered, { resolveLinks: fault })); }).not.toThrow();
    expect(() => { enterRealWorkingFolder(ports(entered, { realpath: fault })); }).not.toThrow();
    expect(() => { enterRealWorkingFolder({ ...ports(entered), chdir: fault }); }).not.toThrow();
  });
});
