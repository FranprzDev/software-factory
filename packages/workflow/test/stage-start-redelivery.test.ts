/**
 * A log can hold the same fact twice: a commit replayed into another node, or an event exported and
 * merged back. `stage.started` set the run's current state to that stage whatever it was, so a
 * start delivered again after the run moved on pulled it back to a stage that was no longer
 * running, and the run waited on an attempt nobody was making. A stage starts once per attempt.
 */
import type { EventEnvelope, FactoryEvent } from "@agentrail/contracts";
import { describe, expect, it } from "vitest";
import { foldLog } from "../src/index.ts";
import { setup } from "./fixture.ts";

/** The envelope fields a redelivered event needs to look like a later event of the same stream. */
function redelivered(events: readonly EventEnvelope[], event: EventEnvelope): EventEnvelope {
  const last = events.at(-1);
  if (!last) throw new Error("the run wrote no events");
  const at = Date.parse(last.occurredAt) + 1000;
  return {
    ...event,
    id: `${last.node}:${last.seq + 1}` as EventEnvelope["id"],
    seq: last.seq + 1,
    hlc: `${String(at).padStart(16, "0")}-0000000000-${last.node}`,
    occurredAt: new Date(at).toISOString(),
  };
}

describe("stage.started delivered twice", () => {
  it("does not move the run back to a stage that already started", async () => {
    const t = await setup();
    const runId = await t.submit();
    await t.drain();
    expect((await t.view(runId)).status).toBe("awaiting_approval");

    const events = (await t.events(runId)) as FactoryEvent[];
    const started = events.find(
      (e): e is Extract<FactoryEvent, { type: "stage.started" }> =>
        e.type === "stage.started" && e.payload.stage.id === "implement",
    );
    if (!started) throw new Error("missing the implement stage.started in the log");

    const once = foldLog(events).get(runId);
    if (!once) throw new Error("no state for the run");
    expect(once.current.kind).toBe("approval");

    const twice = foldLog([...events, redelivered(events, started)]).get(runId);
    if (!twice) throw new Error("no state for the run");
    expect(twice.current).toEqual(once.current);
  }, 60_000);
});
