/**
 * These formatters split a duration into units and then rounded the leftover, so a leftover that
 * rounded up to 60 had nothing to carry it into the next unit and printed "1h 60m", "1m 60s" or
 * "60.0s". Rounding to the smallest unit shown first, then splitting, cannot produce that.
 */
import { describe, expect, it } from "vitest";
import { ms } from "../src/components/ui/trace-waterfall.tsx";
import { minutes } from "../src/lib/format.ts";
import { formatBenchmarkLatency } from "../src/model/benchmarks.ts";

describe("duration formatters", () => {
  it("carries a rounded minute into the hour", () => {
    expect(minutes(59.6)).toBe("1h");
    expect(minutes(119.5)).toBe("2h");
    expect(minutes(1439.6)).toBe("1d 0h");
    expect(minutes(59.4)).toBe("59m");
    expect(minutes(90)).toBe("1h 30m");
  });

  it("carries a rounded second into the minute", () => {
    expect(formatBenchmarkLatency(59_960)).toBe("1m");
    expect(formatBenchmarkLatency(119_500)).toBe("2m");
    expect(formatBenchmarkLatency(59_400)).toBe("59.4s");
    expect(formatBenchmarkLatency(90_000)).toBe("1m 30s");
    expect(formatBenchmarkLatency(999)).toBe("999ms");
  });

  it("carries a rounded second into the minute in a waterfall row", () => {
    expect(ms(59_600)).toBe("1m 0s");
    expect(ms(119_600)).toBe("2m 0s");
    expect(ms(59_400)).toBe("59s");
    expect(ms(9_960)).toBe("10.0s");
    expect(ms(90_000)).toBe("1m 30s");
    expect(ms(999)).toBe("999ms");
  });
});
