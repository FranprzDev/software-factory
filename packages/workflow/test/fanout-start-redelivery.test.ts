/**
 * A log can hold the same fact twice: a commit replayed into another node, or an event exported and
 * merged back. `fanout.started` rebuilt the fanout from its payload whatever the run already held,
 * so the same start delivered again sent every branch that had finished back out on a new attempt,
 * on a new ref, with the artifacts it had already produced thrown away. A fanout starts once.
 */
import type { EventEnvelope } from "@agentrail/contracts";
import { describe, expect, it } from "vitest";
import { foldLog } from "../src/index.ts";
import { compileWith, setup } from "./fixture.ts";

const doc = {
  file: ".factory/workflows/fanout.yaml",
  data: {
    apiVersion: "factory/v1beta1",
    kind: "WorkflowTemplate",
    metadata: { name: "acme.fanout", version: 1 },
    spec: {
      artifacts: { change: { type: "git/change" } },
      stages: [
        {
          id: "generate",
          kind: "fanout",
          width: 2,
          gates: ["tests"],
          select: { strategy: "best_by", by: "tests.score" },
          stage: {
            kind: "agent",
            agent: "implementer",
            permissions: "workspace_write",
            outputs: ["change"],
          },
        },
        { id: "review", kind: "approval", policy: "review" },
      ],
      approvals: { review: { approvers: { static: ["user:reviewer"] }, binds_to: "change" } },
      gates: { tests: { kind: "command", run: "bun test", enforcement: "advisory" } },
    },
  },
};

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

describe("fanout.started delivered twice", () => {
  it("keeps the branches it already ran instead of sending them out again", async () => {
    const factory = await compileWith([doc as never]);
    const t = await setup({ factory, specsFrom: "acme.fanout" });
    const runId = await t.submit({ workflow: "acme.fanout" });
    await t.drain();
    expect((await t.view(runId)).status).toBe("awaiting_approval");

    const events = (await t.events(runId)) as EventEnvelope[];
    const started = events.find((e) => e.type === "fanout.started");
    if (!started) throw new Error("missing fanout.started in the log");

    const once = foldLog(events).get(runId);
    if (!once) throw new Error("no state for the run");
    expect(once.fanout?.branches.map((b) => [b.branch, b.attempt, b.phase])).toEqual([
      ["b1", 1, "done"],
      ["b2", 1, "done"],
    ]);

    const twice = foldLog([...events, redelivered(events, started)]).get(runId);
    if (!twice) throw new Error("no state for the run");
    expect(twice.current).toEqual(once.current);
    expect(twice.fanout?.branches.map((b) => [b.branch, b.attempt, b.phase])).toEqual(
      once.fanout?.branches.map((b) => [b.branch, b.attempt, b.phase]),
    );
  }, 60_000);
});
