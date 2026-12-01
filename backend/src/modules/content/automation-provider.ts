import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { boundedText } from "./automation-sources.js";
export const providerOptions = {
  anthropic:{model:"claude-sonnet-5-5",key:"ANTHROPIC_API_KEY",input:2,output:10},
  openai:{model:"gpt-6.2-sol",key:"OPENAI_API_KEY",input:2,output:10},
} as const;
export type Provider = keyof typeof providerOptions;
export const callReservation = 200000; // USD micros, bounds 48 KB input + 6000 output tokens and overhead.
export function preflight(provider: Provider, prompt: string) {
  if (!process.env[providerOptions[provider].key]) throw AppError.unavailable("The selected provider key is not configured.");
  if (Buffer.byteLength(prompt)>48000) throw AppError.badRequest("Generation context is too large.");
}
export async function generate(provider: Provider, prompt: string) {
  preflight(provider,prompt);
  const config=providerOptions[provider],key=process.env[config.key];
  if (!key) throw AppError.unavailable("The selected provider key is not configured.");
  if (Buffer.byteLength(prompt)>48000) throw AppError.badRequest("Generation context is too large.");
  const response=await fetch(provider==="anthropic"?"https://api.anthropic.com/v1/messages":"https://api.openai.com/v1/responses",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(120000),
    headers:{"Content-Type":"application/json",Authorization:`Bearer ${key}`,...(provider==="anthropic"?{"anthropic-version":"2026-10-21"}:{})},
    body:JSON.stringify(provider==="anthropic"?{model:config.model,max_tokens:6000,messages:[{role:"user",content:prompt}]}:{model:config.model,max_output_tokens:6000,input:prompt,store:false}),
  });
  // Do not log response bodies or request objects; they may contain private content.
  if(!response.ok) throw AppError.unavailable(`Generation provider returned HTTP ${response.status}.`);
  const data=JSON.parse(await boundedText(response,200000));
  const usage=z.object({input_tokens:z.number().int().nonnegative().max(200000),output_tokens:z.number().int().nonnegative().max(10000)}).parse(data.usage);
  if(provider==="anthropic" && data.stop_reason!=="end_turn") throw AppError.unavailable("Generation did not finish. Review the job before retrying.");
  if(provider==="openai" && data.status!=="completed") throw AppError.unavailable("Generation did not finish. Review the job before retrying.");
  const text=provider==="anthropic"?data.content.filter((b:{type:string})=>b.type==="text").map((b:{text:string})=>b.text).join(""):
    data.output.flatMap((b:{content?:{type:string;text:string}[]})=>b.content??[]).filter((b:{type:string})=>b.type==="output_text").map((b:{text:string})=>b.text).join("");
  const output:unknown=JSON.parse(text.trim().replace(/^```(?:json)?\s*/,"").replace(/\s*```$/,""));
  return {output,model:config.model,usage,costMicros:Math.ceil(usage.input_tokens*config.input+usage.output_tokens*config.output)};
}
