import assert from "node:assert/strict";
import test from "node:test";
import planner from "../agent/tools/build_event_plan.ts";

const base = "https://planner.example";
const ctx = { abortSignal: new AbortController().signal };
const brief = { theme: "Founder mixer" };

test("the tool sends the default brief and normalizes only Vancouver aliases", async (t) => {
  const previous = process.env.PLANNER_BASE_URL;
  process.env.PLANNER_BASE_URL = base + "/";
  t.after(() => {
    if (previous === undefined) delete process.env.PLANNER_BASE_URL;
    else process.env.PLANNER_BASE_URL = previous;
  });
  const requests = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "example" })
  );

  const cases = [
    [{}, "Vancouver"],
    [{ city: "  " }, "Vancouver"],
    [{ city: "Vancouver BC" }, "Vancouver"],
    [{ city: "Vancouver, British Columbia" }, "Vancouver"],
    [{ city: "Montréal, QC", attendees: 65, companies: "Partner", date: "May", budget: "CAD 500" }, "Montréal, QC"],
  ];
  for (const [input, city] of cases) {
    const result = await planner.execute(planner.inputSchema.parse({ ...brief, ...input }), ctx);
    const [url, options] = requests.mock.calls.at(-1).arguments;
    assert.equal(url, base + "/api/plan");
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), {
      companies: "", attendees: 120, ...brief, ...input, city,
    });
    assert.equal(result.city, city);
  }
  assert.equal(requests.mock.callCount(), cases.length);
});

test("the tool returns a bounded shortlist and the editable, human-facing plan URL", async (t) => {
  const items = Array.from({ length: 6 }, (_, index) => ({ name: "Lead " + index }));
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    id: "example",
    edit_token: "a b&c",
    venues: items,
    partners: items,
    events: items,
    source_health: { luma: "cached" },
  }));
  const plan = await planner.execute(planner.inputSchema.parse(brief), ctx);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(new URL(plan.planUrl).pathname, "/plan/example");
  assert.equal(new URL(plan.planUrl).searchParams.get("t"), "a b&c");
  assert.equal(new URL(plan.apiPlanUrl).pathname, "/api/plan/example");
  assert.equal(new URL(plan.apiPlanUrl).search, "");
  assert.deepEqual(plan.sourceHealth, { luma: "cached" });
  assert.deepEqual(plan.topVenues.map(({ name }) => name), ["Lead 0", "Lead 1", "Lead 2"]);
  assert.equal(plan.topComparableEvents.length, 3);
  assert.equal(plan.topPartners.length, 4);
});

test("the tool does not return a plan link on a failed or incomplete response", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("unavailable", { status: 503 }));
  const parsed = planner.inputSchema.parse(brief);
  await assert.rejects(planner.execute(parsed, ctx), /HTTP 503/);
  fetch.mock.mockImplementation(async () => Response.json({}));
  await assert.rejects(planner.execute(parsed, ctx), /no plan id/);
});
