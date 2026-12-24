/** cases that take their project's default limit, in a file that does not import the class function */
import { it } from "vitest";

it("takes the default", () => {});
it("takes the default with options", { retry: 0 }, () => {});
