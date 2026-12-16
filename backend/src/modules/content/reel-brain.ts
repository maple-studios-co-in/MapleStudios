import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { generate, preflight, ProviderResultError, type Provider } from "./automation-provider.js";
import { reservationMicros } from "./model-catalog.js";

/**
 * Where the reel team's thinking happens. The team asks a "brain" for one JSON answer at a time and never knows which
 * provider gave it.
 *
 * - The company brain is the text provider chosen in Settings. It costs money, so every question has a ceiling worked out
 *   before it is sent, and the caller reserves that ceiling in the budget first.
 * - The local brain is a model running on this computer (Ollama, on the loopback address and nowhere else). It costs
 *   nothing and sends nothing out. It exists for development: it is off unless CONTENT_REEL_LOCAL_AI is "true", and it can
 *   never be switched on in production.
 *
 * A question is asked once. A question that may have reached a paid provider and has no answer is never asked again here.
 */
export type Question = { role: string; system: string; prompt: string; shape: z.ZodTypeAny; image?: Buffer; maxOutputTokens?: number };
export type Answer = { output: unknown; model: string; costMicros: number; usage: unknown; ms: number };
export type Brain = {
  id: "company" | "local";
  /** Said on screen, so nobody mistakes a development draft for the paid model's work. */
  label: string;
  model: string;
  /** The model that can look at a picture, or null when this brain cannot. */
  sees: string | null;
  paid: boolean;
  /** The most one question can cost, in millionths of a dollar. */
  ceiling(promptBytes: number, outputTokens: number): number;
  ask(q: Question, beforeSend?: () => Promise<void>): Promise<Answer>;
};

type Schema = { [k: string]: unknown };
/** The shape of an answer as JSON Schema, for the handful of types the team uses. */
export function jsonShape(t: z.ZodTypeAny): Schema {
  const d = t._def as { typeName: string; [k: string]: any };
  switch (d.typeName) {
    case "ZodObject": {
      const shape = (t as z.ZodObject<z.ZodRawShape>).shape, names = Object.keys(shape);
      return { type: "object", properties: Object.fromEntries(names.map((n) => [n, jsonShape(shape[n]!)])), required: names, additionalProperties: false };
    }
    case "ZodArray":
      return { type: "array", items: jsonShape(d.type), ...(d.minLength ? { minItems: d.minLength.value } : {}), ...(d.maxLength ? { maxItems: d.maxLength.value } : {}) };
    case "ZodEnum":
      return { type: "string", enum: d.values };
    case "ZodNumber":
      return { type: (d.checks as { kind: string }[]).some((c) => c.kind === "int") ? "integer" : "number" };
    case "ZodBoolean":
      return { type: "boolean" };
    case "ZodString": {
      const max = (d.checks as { kind: string; value?: number }[]).find((c) => c.kind === "max")?.value;
      return { type: "string", ...(max ? { maxLength: max } : {}) };
    }
    case "ZodEffects":
      return jsonShape(d.schema);
    case "ZodOptional":
    case "ZodDefault":
      return jsonShape(d.innerType);
    default:
      throw new Error("This answer shape is not one the team can ask for: " + d.typeName);
  }
}

export const localAiEnabled = () => process.env.CONTENT_REEL_LOCAL_AI === "true" && process.env.NODE_ENV !== "production";
const localAddress = "http://127.0.0.1:11434/api";
const localName = (value: string | undefined, fallback: string) => (value && /^[A-Za-z0-9._:/-]{1,80}$/.test(value) ? value : fallback);
export function localBrain(): Brain {
  const model = localName(process.env.CONTENT_REEL_LOCAL_MODEL, "llama3.2:latest"), eyes = localName(process.env.CONTENT_REEL_LOCAL_VISION_MODEL, "qwen3-vl:2b");
  return {
    id: "local", label: "Local model on this computer", model, sees: eyes, paid: false,
    ceiling: () => 0,
    async ask(q, beforeSend) {
      if (!localAiEnabled()) throw AppError.conflict("The local model is switched off.");
      await beforeSend?.();
      const started = Date.now(), name = q.image ? eyes : model;
      let response: Response;
      try {
        // The small vision model reasons at length before it answers and then runs out of room. Its answer is started for it,
        // after an empty thought, so it goes straight to the JSON. Marks that steer the model are taken out of the question.
        const plain = (t: string) => t.replace(/<\|/g, "< |"), straight = !!q.image && eyes.startsWith("qwen");
        response = await fetch(localAddress + (straight ? "/generate" : "/chat"), {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(240000), headers: { "Content-Type": "application/json" },
          body: JSON.stringify(straight ? {
            model: name, stream: false, raw: true, format: jsonShape(q.shape), images: [q.image!.toString("base64")], options: { temperature: 0.1, num_ctx: 8192, num_predict: 700, repeat_penalty: 1.08 },
            prompt: `<|im_start|>system\n${plain(q.system)}<|im_end|>\n<|im_start|>user\n[img-0]\n${plain(q.prompt)}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`,
          } : {
            model: name, stream: false, think: false, format: jsonShape(q.shape),
            options: { temperature: q.image ? 0.1 : 0.5, num_ctx: 8192, num_predict: q.image ? 2600 : q.maxOutputTokens ?? 2000 },
            messages: [{ role: "system", content: q.system }, { role: "user", content: q.prompt, ...(q.image ? { images: [q.image.toString("base64")] } : {}) }],
          }),
        });
      } catch {
        throw AppError.unavailable("The local model did not answer. Start Ollama on this computer, then try again.");
      }
      if (!response.ok) throw AppError.unavailable(`The local model answered with HTTP ${response.status}. Check that ${name} is installed.`);
      const data = (await response.json()) as { response?: string; message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
      let output: unknown;
      try { output = JSON.parse(data.message?.content ?? data.response ?? ""); } catch { throw new ProviderResultError("The local model's answer was not complete. Run this step again.", 0, {}); }
      return { output, model: name, costMicros: 0, usage: { input_tokens: data.prompt_eval_count ?? 0, output_tokens: data.eval_count ?? 0 }, ms: Date.now() - started };
    },
  };
}
export function companyBrain(config: { provider: Provider; model?: string; effort?: "low" | "medium" | "high"; maxOutputTokens: number }): Brain {
  const chosen = preflight(config.provider, "", { model: config.model, effort: config.effort, maxOutputTokens: config.maxOutputTokens });
  return {
    id: "company", label: "Your workspace's AI provider", model: chosen.id, paid: true,
    // The shared adapter in this base sends text only. Pictures become possible when 80367fd (its `reviewImage` option) is merged.
    sees: null,
    ceiling: (bytes, tokens) => reservationMicros(chosen, bytes, tokens),
    async ask(q, beforeSend) {
      // An image must never be dropped silently: the question would be paid for and answered blind.
      if (q.image) throw AppError.conflict("This provider cannot look at pictures here yet.");
      const started = Date.now();
      const r = await generate(config.provider, withShape(q), { model: chosen.id, effort: config.effort, maxOutputTokens: q.maxOutputTokens ?? config.maxOutputTokens, systemInstructions: q.system, beforeSend });
      return { output: r.output, model: r.model, costMicros: r.costMicros, usage: r.usage, ms: Date.now() - started };
    },
  };
}
/** A provider that is not given a schema separately is told the shape in words. */
export const withShape = (q: Pick<Question, "prompt" | "shape">) => q.prompt + "\nANSWER_SHAPE (JSON Schema; return one JSON object of this shape and nothing else)\n" + JSON.stringify(jsonShape(q.shape));
