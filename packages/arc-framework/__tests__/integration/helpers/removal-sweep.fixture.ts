/** a file whose own closing teardown meets a directory still in use, as after an operation a time limit abandoned */
import { join } from "node:path";
import { afterAll, it } from "vitest";
import { removeGitBackedDir } from "../../helpers/temp-repo.js";

const held = process.env.ARC_TEST_HELD_DIRECTORY;
if (held === undefined) throw new Error("ARC_TEST_HELD_DIRECTORY names the held directory");

afterAll(async () => {
  await removeGitBackedDir(held, { attempts: 1, remove: async () => {
    throw Object.assign(new Error("in use"), { code: "EBUSY" });
  } });
});

it("leaves its working directory inside the held directory", () => { process.chdir(join(held, "nested")); });
