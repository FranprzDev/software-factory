/**
 * `factory validate <file>` documents that a name living in another file is skipped, and runners
 * are on that list. The CEL scope declared `runner` only when it could find the runner's file, so a
 * gate template reading `{{ runner.verify_commands.lint }}` failed in single-file mode with a hint
 * pointing at `factory.yaml`'s `defaults.runner`, which `factory init` had already set.
 */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../src/main.ts";

const fixtures = join(import.meta.dirname, "fixtures");
const workflow = "valid-minimal/.factory/workflows/dev.issue-to-pr.yaml";

describe("single-file validation and runners", () => {
  it("checks a runner template without the runner's shape", () => {
    const out = run(["validate", workflow], { cwd: fixtures });
    expect(out.stdout).not.toContain("undeclared reference to 'runner'");
  });

  it("still reports a workflow the whole directory can resolve", () => {
    const out = run(["validate", "valid-minimal"], { cwd: fixtures });
    expect(out.code).toBe(0);
  });
});
