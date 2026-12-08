/** The cutover window tools remain repository-only across every publication channel. */
import { readdir, readFile } from "node:fs/promises";
import { join, matchesGlob, resolve } from "node:path";
import { expect, it } from "vitest";
import { loadRecipe } from "../helpers/init-temp-repo.js";
import { referenceBundleInputs, type ReferenceMetafile } from "../helpers/store/ship-guard.js";

const packageRoot = resolve(import.meta.dirname, "../..");
const family = "src/scripts/cutover-window";

it("excludes the tools from bundle inputs, published files, and the install recipe", async () => {
  const metadata = JSON.parse(await readFile(join(packageRoot, "dist/metafile-esm.json"), "utf8")) as ReferenceMetafile;
  const manifest = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8")) as { files: string[] };
  const { claims } = await loadRecipe();
  const members = (await readdir(join(packageRoot, family), { recursive: true })).map(path => `${family}/${path}`);
  const prefixes = [".", "src", "src/scripts", family, ...members];
  const published = manifest.files.filter(pattern => prefixes.some(path =>
    matchesGlob(path, pattern.replace(/^\.\//u, "").replace(/\/$/u, ""))));
  expect({
    bundle: referenceBundleInputs(metadata, packageRoot, join(packageRoot, family)),
    published,
    recipe: claims.filter(({ target }) => target.includes("scripts/cutover-window")),
  }).toEqual({ bundle: [], published: [], recipe: [] });
});
