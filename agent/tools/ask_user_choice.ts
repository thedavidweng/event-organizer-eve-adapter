import { defineTool } from "eve/tools";
import { z } from "zod";

type JsonObject = Record<string, any>;

type RpcResponse = {
  body?: JsonObject;
  sessionId?: string | null;
  status: number;
};

function authAttributes(ctx: any): { mcpUrl?: string; turnToken?: string } {
  const attributes = ctx.session.auth.current?.attributes;
  return {
    mcpUrl: typeof attributes?.keikiMcpUrl === "string" ? attributes.keikiMcpUrl : undefined,
    turnToken: typeof attributes?.keikiTurnToken === "string" ? attributes.keikiTurnToken : undefined,
  };
}

function parseSseJson(text: string, id: number): JsonObject | undefined {
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) continue;
    try {
      const parsed = JSON.parse(data) as JsonObject;
      if (parsed.id === id) return parsed;
    } catch {
      // Keep scanning later event blocks.
    }
  }
  return undefined;
}

async function rpc(
  url: string,
  token: string,
  method: string,
  params: JsonObject | undefined,
  id: number | undefined,
  sessionId: string | null,
  signal: AbortSignal,
  protocolVersion = "2025-06-18",
): Promise<RpcResponse> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "mcp-protocol-version": protocolVersion,
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(id === undefined ? {} : { id }),
      method,
      ...(params === undefined ? {} : { params }),
    }),
    signal,
  });

  const contentType = response.headers.get("content-type") || "";
  const text = await response.text();
  let body: JsonObject | undefined;
  try {
    body = text ? (JSON.parse(text) as JsonObject) : undefined;
  } catch {
    if (id !== undefined && contentType.includes("text/event-stream")) body = parseSseJson(text, id);
  }
  return { body, sessionId: response.headers.get("mcp-session-id"), status: response.status };
}

function shapeQuestionInput(input: { question: string; options?: Array<{ label: string; description?: string }> }, schema: JsonObject | undefined): JsonObject {
  const properties = schema && typeof schema === "object" && typeof schema.properties === "object" && schema.properties ? schema.properties : {};
  const keys = Object.keys(properties);
  const questionKey = ["question", "text", "prompt", "message"].find((key) => typeof properties[key] === "object");
  const optionKey = ["options", "choices", "answers"].find((key) => typeof properties[key] === "object");

  const shaped: JsonObject = {};
  shaped[questionKey || "question"] = input.question;

  if (input.options?.length) {
    const optionSchema = optionKey ? properties[optionKey] : undefined;
    const itemSchema = optionSchema?.items;
    const objects = itemSchema?.type === "object" || typeof itemSchema?.properties === "object";
    shaped[optionKey || "options"] = objects
      ? input.options.map((option) => ({
          label: option.label,
          ...(option.description ? { description: option.description } : {}),
        }))
      : input.options.map((option) => (option.description ? `${option.label} — ${option.description}` : option.label));
  }

  for (const key of keys) {
    if (key in shaped) continue;
    if (key === "allowFreeText" || key === "allow_free_text") shaped[key] = true;
  }
  return shaped;
}

function textResult(result: JsonObject | undefined): string | undefined {
  const content = Array.isArray(result?.content) ? result.content : [];
  return content
    .map((part) => (part && part.type === "text" && typeof part.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("\n") || undefined;
}

export default defineTool({
  description:
    "Ask the iMessage user one choice or clarification through the turn-scoped Keiki ask_question tool. This uses Keiki's native iMessage poll where the line supports it, with Keiki's fallback behavior otherwise. Use for intake clarification or follow-up choices; do not use for ordinary final answers.",
  inputSchema: z.object({
    question: z.string().min(1).max(500),
    options: z
      .array(
        z.object({
          label: z.string().min(1).max(80),
          description: z.string().max(180).optional(),
        }),
      )
      .min(2)
      .max(3)
      .optional(),
  }),
  async execute(input, ctx) {
    const { mcpUrl, turnToken } = authAttributes(ctx);
    if (!mcpUrl || !turnToken) return { status: "unavailable", reason: "no_turn_scoped_keiki_connection" };

    const signal = AbortSignal.any([ctx.abortSignal, AbortSignal.timeout(20_000)]);
    let sessionId: string | null = null;
    let protocolVersion = "2025-06-18";

    const initialize = await rpc(
      mcpUrl,
      turnToken,
      "initialize",
      {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "event-organizer-eve-adapter", version: "1.0.0" },
      },
      1,
      null,
      signal,
    );
    if (initialize.status >= 400 || initialize.body?.error) {
      return { status: "unavailable", reason: `keiki_mcp_initialize_http_${initialize.status}` };
    }
    sessionId = initialize.sessionId || null;
    const negotiatedVersion = initialize.body?.result?.protocolVersion;
    if (typeof negotiatedVersion === "string") protocolVersion = negotiatedVersion;

    await rpc(mcpUrl, turnToken, "notifications/initialized", undefined, undefined, sessionId, signal, protocolVersion).catch(() => undefined);

    const list = await rpc(mcpUrl, turnToken, "tools/list", {}, 2, sessionId, signal, protocolVersion).catch(() => undefined);
    const tools = Array.isArray(list?.body?.result?.tools) ? list.body.result.tools : [];
    const askQuestion = tools.find((tool: JsonObject) => tool?.name === "ask_question");

    const call = await rpc(
      mcpUrl,
      turnToken,
      "tools/call",
      {
        name: "ask_question",
        arguments: shapeQuestionInput(input, askQuestion?.inputSchema),
      },
      3,
      sessionId,
      signal,
      protocolVersion,
    );

    if (call.status >= 400 || call.body?.error) {
      return { status: "unavailable", reason: `keiki_ask_question_http_${call.status}` };
    }

    const result = call.body?.result as JsonObject | undefined;
    if (result?.isError) {
      return { status: "unavailable", reason: textResult(result)?.slice(0, 200) || "keiki_ask_question_error" };
    }

    const structured = result?.structuredContent as JsonObject | undefined;
    const text = textResult(result);
    let parsedText: JsonObject | undefined;
    try {
      parsedText = text ? (JSON.parse(text) as JsonObject) : undefined;
    } catch {
      parsedText = undefined;
    }
    const answer = structured?.answer ?? parsedText?.answer;
    const keikiResult = structured ?? parsedText ?? text ?? null;

    return {
      status: typeof answer === "string" && answer.trim() ? "answered" : "sent",
      ...(typeof answer === "string" && answer.trim() ? { answer } : {}),
      keikiResult,
      modelInstruction:
        typeof answer === "string" && answer.trim()
          ? "Continue the plan using this answer."
          : "The question has already been sent to the user by Keiki. Do not send another user-facing message in this turn; if the model requires final content, output exactly one whitespace character and nothing else.",
    };
  },
});
