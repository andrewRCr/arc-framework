/** the project's list of areas is free text: names in brackets, checked by how it is written and never by what it says */
import { expect, it } from "vitest";
import { validateConfigFile } from "../../../src/commands/config/validate.js";
import { getArcConfigField, textListNames } from "../../../src/lib/config/schema.js";

const { schema } = getArcConfigField("inbox.areas");
const validate = (value: string) => validateConfigFile({ readPath: "/config.yml", displayPath: "config.yml", readFile: async () => `inbox.areas: ${value}\n` });

it.each([
  ["[]", []], ["[ ]", []], ["[Tests and CI]", ["Tests and CI"]], ["[Tests and CI, Review,  C++ & docs/API ]", ["Tests and CI", "Review", "C++ & docs/API"]],
  ["[Andrew's tools, Review,]", ["Andrew's tools", "Review"]], ["[Review, Review]", ["Review"]],
])("accepts %s", async (value, names) => {
  expect(schema.safeParse(value).success).toBe(true);
  expect(textListNames(value)).toEqual(names);
  expect(await validate(value)).toMatchObject({ errors: 0, warnings: 0, lines: expect.arrayContaining([`PASS  inbox.areas lists ${names.join(", ") || "no areas"}`]) });
});

it.each(["Tests and CI, Review", "Review", "[Tests and CI, Review", "Review]", "[[Review]]", "[\"Tests and CI\", Review]", "['Review', Docs]", "[`Review`]", "[Review] # ours", "''"])(
  "refuses %s, and says how to write it", async value => {
    const { errors, exitCode, lines } = await validate(value);
    expect({ errors, exitCode }).toEqual({ errors: 1, exitCode: 2 });
    expect(lines).toContainEqual(expect.stringMatching(/^ERROR inbox\.areas must be names in brackets with a comma between them and no quotes or backticks around them, such as \[Tests and CI, Review\], or \[\] for none \(got '/u));
  });
