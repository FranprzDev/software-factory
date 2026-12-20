/**
 * A log can hold the same fact twice: a commit replayed into another node, or an event exported and
 * merged back. `run.status_changed` set the run's status to the one it carried whatever the run had
 * reached since, so a status change delivered again after the run finished reopened it: a run that
 * had succeeded was waiting for an approval again. A run that reached a terminal status stays there.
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

describe("run.status_changed delivered twice", () => {
  it("does not reopen a run that already finished", async () => {
    const t = await setup();
    const runId = await t.submit();
    await t.drain();
    expect((await t.view(runId)).status).toBe("awaiting_approval");
    expect((await t.decide(runId, "approve")).ok).toBe(true);
    await t.drain();
    expect((await t.view(runId)).status).toBe("succeeded");

    const events = (await t.events(runId)) as FactoryEvent[];
    const waiting = events.find(
      (e): e is Extract<FactoryEvent, { type: "run.status_changed" }> =>
        e.type === "run.status_changed" && e.payload.to === "awaiting_approval",
    );
    if (!waiting) throw new Error("missing the status change to awaiting_approval in the log");

    const once = foldLog(events).get(runId);
    if (!once) throw new Error("no state for the run");
    expect(once.status).toBe("succeeded");

    const twice = foldLog([...events, redelivered(events, waiting)]).get(runId);
    if (!twice) throw new Error("no state for the run");
    expect(twice.status).toBe(once.status);
  }, 60_000);
});
