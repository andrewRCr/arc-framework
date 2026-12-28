/** unit tests that read a changed file from disk, matched by the paths their own source names */

const PACKAGE_DIRECTORY = "packages/arc-framework";
const READS_FROM_DISK = /\bread(?:File|dir)(?:Sync)?\b/u;
const USES_FILE_SYSTEM = /\bnode:fs\b/u;
// a test that finds files by its own location may hand them to a helper that reads them
const LOCATES_FILES = /\bimport\.meta\.(?:dirname|url)\b/u;
const STRING_LITERAL = /(["'`])((?:(?!\1)[^\n\\])+)\1/gu;
const RELATIVE_PREFIX = /^(?:\.\.?\/)+/u;

/** one unit test's repository-relative path and source text */
export interface UnitTestSource {
  readonly path: string;
  readonly source: string;
}

/** a file or folder a test names, with whether it was written relative to somewhere */
interface NamedPath {
  readonly path: string;
  readonly relative: boolean;
}

/**
 * select the tests that read files from disk and name a changed file, or a folder holding one.
 * a test that works out a file's name as it runs, or reads it through a helper that names it, is not found.
 * @param tests - unit tests to consider
 * @param changed - repository-relative paths of the changed files, with forward slashes
 * @returns the selected tests' paths, in the order given
 */
export function selectFileReaderTests(tests: readonly UnitTestSource[], changed: readonly string[]): string[] {
  return tests.filter(({ source }) => {
    if (!LOCATES_FILES.test(source) && !(USES_FILE_SYSTEM.test(source) && READS_FROM_DISK.test(source))) return false;
    const named = namedPaths(source);
    return changed.some((file) => named.some((name) => names(name, file)));
  }).map(({ path }) => path);
}

function namedPaths(source: string): NamedPath[] {
  return [...source.matchAll(STRING_LITERAL)].map(([, , literal = ""]) => {
    // what follows a template's last value is the part that names a fixed path
    const fixed = literal.slice(literal.lastIndexOf("}") + 1).replace(/^\/|\/$/gu, "");
    const path = fixed.replace(RELATIVE_PREFIX, "");
    return { path, relative: path !== fixed };
    // the package folder holds most files, so naming it says nothing about what the test reads
  }).filter(({ path }) => path !== "" && path !== PACKAGE_DIRECTORY && !path.startsWith(".."));
}

function names({ path, relative }: NamedPath, file: string): boolean {
  // source files are named by their built extension in imports, and in the tests that list them
  if ([path, path.replace(/\.js$/u, ".ts")].some((name) => file === name || file.endsWith(`/${name}`))) return true;
  // a lone word such as "src" is a folder only when it was written as a relative path
  return (relative || path.includes("/"))
    && (file.startsWith(`${path}/`) || file.startsWith(`${PACKAGE_DIRECTORY}/${path}/`));
}
