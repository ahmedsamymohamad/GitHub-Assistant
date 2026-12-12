export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export class AiConfigError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = "AiConfigError";
  }
}

type ProviderConfig =
  | { kind: "gemini"; apiKey: string; model: string }
  | { kind: "openai"; apiKey: string; model: string; baseUrl: string };

function resolveAiProvider(): ProviderConfig {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      kind: "gemini",
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    return {
      kind: "openai",
      apiKey: openaiKey,
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
      baseUrl: (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(
        /\/$/,
        ""
      ),
    };
  }

  throw new AiConfigError(
    "No AI provider configured. Set GEMINI_API_KEY or OPENAI_API_KEY in your environment."
  );
}

async function openGeminiStream(
  config: Extract<ProviderConfig, { kind: "gemini" }>,
  systemPrompt: string,
  messages: AiChatMessage[]
): Promise<ReadableStream<Uint8Array>> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    config.model
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.apiKey)}`;

  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 2048,
      },
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 250)}`);
  }

  return res.body;
}

async function openOpenAiStream(
  config: Extract<ProviderConfig, { kind: "openai" }>,
  systemPrompt: string,
  messages: AiChatMessage[]
): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      stream: true,
      temperature: 0.3,
      max_tokens: 2048,
      messages: [
        { role: "system", content: systemPrompt },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 250)}`);
  }

  return res.body;
}

function extractSseTextDelta(kind: ProviderConfig["kind"], jsonStr: string): string {
  try {
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (kind === "gemini") {
      const candidates = parsed.candidates as
        | Array<{ content?: { parts?: Array<{ text?: string }> } }>
        | undefined;
      return candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    }

    const choices = parsed.choices as
      | Array<{ delta?: { content?: string } }>
      | undefined;
    return choices?.[0]?.delta?.content ?? "";
  } catch {
    return "";
  }
}

export async function createAiTextStream(options: {
  systemPrompt: string;
  messages: AiChatMessage[];
  onComplete?: (fullText: string) => Promise<void> | void;
}): Promise<ReadableStream<Uint8Array>> {
  const config = resolveAiProvider();
  const upstream =
    config.kind === "gemini"
      ? await openGeminiStream(config, options.systemPrompt, options.messages)
      : await openOpenAiStream(config, options.systemPrompt, options.messages);

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = upstream.getReader();
      let buffer = "";
      let accumulated = "";

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;

            const delta = extractSseTextDelta(config.kind, payload);
            if (delta) {
              accumulated += delta;
              controller.enqueue(encoder.encode(delta));
            }
          }
        }

        // Flush any trailing buffered SSE line
        if (buffer.trim().startsWith("data:")) {
          const payload = buffer.trim().slice(5).trim();
          if (payload && payload !== "[DONE]") {
            const delta = extractSseTextDelta(config.kind, payload);
            if (delta) {
              accumulated += delta;
              controller.enqueue(encoder.encode(delta));
            }
          }
        }

        if (options.onComplete && accumulated.trim().length > 0) {
          await options.onComplete(accumulated);
        }

        controller.close();
      } catch (err) {
        controller.error(err);
      } finally {
        reader.releaseLock();
      }
    },
  });
}
