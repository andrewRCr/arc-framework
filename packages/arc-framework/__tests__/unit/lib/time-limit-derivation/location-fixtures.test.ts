/** the checked-in location report matches what the installed Vitest records for the location fixtures */
import { expect, it } from "vitest";
import { collectLocationReport, readLocationReport } from "../../../helpers/time-limit-locations.js";
import { timeLimit } from "../../../helpers/time-limit.js";

// a Vitest upgrade that moves a row's location fails here, before the index maps a row to the wrong call
it("collects the location fixtures to the checked-in report", async () => {
  expect(await collectLocationReport()).toEqual(await readLocationReport());
}, timeLimit("derived43790ms"));
