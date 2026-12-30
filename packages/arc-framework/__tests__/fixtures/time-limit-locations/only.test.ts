/** an only modifier, which leaves its file's other cases skipped */
import { it } from "vitest";
import { timeLimit } from "../../helpers/time-limit.js";

// eslint-disable-next-line no-restricted-properties -- the fixture records where the runner locates a focused case
it.only("only", () => {}, timeLimit("derived12975ms"));
it("left out by only", () => {});
