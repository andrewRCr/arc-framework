import { subscribe } from "node:diagnostics_channel";
import { appendFileSync } from "node:fs";
import { env } from "node:process";

const { ARC_TEST_MEASURE_CLI_CHANNELS: channels, ARC_TEST_MEASURE_CLI_DIAGNOSTICS: diagnostics } = env;
if (channels === undefined || diagnostics === undefined) throw new Error("The CLI measurement preload requires its channel list and output file");
for (const channel of new Set(channels.split(",").filter(Boolean))) {
  subscribe(`arc:store:${channel}`, payload => {
    appendFileSync(diagnostics, `${JSON.stringify({ channel, payload })}\n`);
  });
}
