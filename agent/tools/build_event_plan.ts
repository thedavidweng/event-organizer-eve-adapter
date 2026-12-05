import { defineTool } from "eve/tools";
import { z } from "zod";

const defaultPlannerBaseUrl = "https://event-organizer-agent.vercel.app";

type PlannerPlan = {
  id?: string;
  summary?: {
    concept?: string;
    recommended_next_step?: string;
    confidence?: string;
  };
  venues?: Array<Record<string, any>>;
  partners?: Array<Record<string, any>>;
  approvals?: Array<Record<string, any>>;
  source_health?: Record<string, string>;
  events?: Array<Record<string, any>>;
  edit_token?: string;
};

function compactText(value: unknown, limit = 260): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length <= limit ? text : `${text.slice(0, limit - 1).trimEnd()}…`;
}

function normalizeCity(city: string): string {
  const normalized = city.replace(/\s+/g, " ").trim();
  const key = normalized.toLowerCase().replace(/[,.]/g, "").replace(/\s+/g, " ");
  if (["vancouver", "vancouver bc", "vancouver british columbia", "van"].includes(key)) {
    return "Vancouver";
  }
  return normalized || "Vancouver";
}

export default defineTool({
  description:
    "Research an event brief and build an evidence-backed organizer plan using the existing Event Organizer planner service. Use this for venue options, comparable Luma events, partner angles, outreach drafts, source health, and the shareable plan link.",
  inputSchema: z.object({
    city: z
      .string()
      .trim()
      .min(1)
      .catch("Vancouver")
      .default("Vancouver")
      .describe("Event city; omitted or blank means Vancouver. Preserve other cities exactly as stated"),
    theme: z.string().min(1),
    companies: z
      .string()
      .default("")
      .describe("Comma-separated desired collaborators, sponsors, or companies; empty when none were named"),
    attendees: z.number().int().min(20).max(1000).default(120),
    date: z.string().optional().describe("Event date or date window, exactly as the user stated it"),
    budget: z.string().optional().describe("Budget amount or range, exactly as the user stated it"),
  }),
  async execute(input, ctx) {
    const baseUrl = (process.env.PLANNER_BASE_URL || defaultPlannerBaseUrl).replace(/\/$/, "");
    const normalizedCity = normalizeCity(input.city);
    const timeout = AbortSignal.timeout(45_000);
    const response = await fetch(`${baseUrl}/api/plan`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...input, city: normalizedCity }),
      signal: AbortSignal.any([ctx.abortSignal, timeout]),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Planner service failed with HTTP ${response.status}: ${detail.slice(0, 240)}`);
    }

    const plan = (await response.json()) as PlannerPlan;
    if (!plan.id) throw new Error("Planner service returned no plan id");

    return {
      planId: plan.id,
      city: normalizedCity,
      planUrl: `${baseUrl}/plan/${plan.id}${plan.edit_token ? `?t=${encodeURIComponent(plan.edit_token)}` : ""}`,
      apiPlanUrl: `${baseUrl}/api/plan/${plan.id}`,
      concept: compactText(plan.summary?.concept, 500),
      recommendedNextStep: compactText(plan.summary?.recommended_next_step, 350),
      confidence: plan.summary?.confidence ?? "unknown",
      sourceHealth: plan.source_health ?? {},
      topComparableEvents: (plan.events ?? []).slice(0, 3).map((event) => ({
        name: compactText(event.name, 120),
        url: event.url,
        venue: compactText(event.venue, 140),
        startAt: event.start_at,
        guestCount: event.guest_count,
        whyRelevant: compactText(event.why_relevant, 180),
      })),
      topVenues: (plan.venues ?? []).slice(0, 3).map((venue) => ({
        name: compactText(venue.name, 120),
        url: venue.url,
        capacity: compactText(venue.capacity, 80),
        cost: compactText(venue.cost, 80),
        fit: compactText(venue.fit, 220),
        evidence: Array.isArray(venue.evidence) ? venue.evidence.slice(0, 2).map((x: unknown) => compactText(x, 180)) : [],
        sourceType: venue.source_type,
      })),
      topPartners: (plan.partners ?? []).slice(0, 4).map((partner) => ({
        name: compactText(partner.name, 120),
        type: compactText(partner.type, 100),
        confidence: partner.confidence,
        angle: compactText(partner.angle, 180),
        evidence: Array.isArray(partner.evidence) ? partner.evidence.slice(0, 2).map((x: unknown) => compactText(x, 180)) : [],
        reason: compactText(partner.reason ?? partner.why_relevant, 220),
      })),
      approvalCount: Array.isArray(plan.approvals) ? plan.approvals.length : 0,
    };
  },
});
