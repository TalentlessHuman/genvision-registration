import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

describe("global stylesheet", () => {
  it("parses as CSS", () => {
    const stylesheet = readFileSync(resolve("app", "globals.css"), "utf8");
    expect(() => postcss.parse(stylesheet)).not.toThrow();
  });
});
