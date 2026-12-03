import {AdminUser} from "../auth/admin.model.js";
import {marketingProject} from "./automation.js";
import {contrastRatio} from "../../../../shared/carousel-layout.mjs";
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import type { Request } from "express";
import { AppError } from "../../lib/AppError.js";
import {
  assertPermission,
  can,
  type PolicyRequest,
} from "../access/policy.js";
import { ownerSettings } from "./studio-settings.js";
import { db, withWrite } from "./storage.js";

const idSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const styleInput = z
  .object({
    id: idSchema,
    name: z.string().trim().min(1).max(80),
    markdown: z
      .string()
      .min(1)
      .refine(
        (value) => Buffer.byteLength(value, "utf8") <= 16384,
        "Markdown must be at most 16 KiB of UTF-8 text.",
      )
      .refine((value) => !value.includes("\0"), "Markdown must be text."),
    active: z.boolean(),
    tokens: z
      .object({
        background: color,
        foreground: color,
        accent: color,
        font: z.enum(["sans", "serif"]),
        footer: z.string().max(60).refine(value => !/[\r\n\t]/.test(value), "Footer must be a single line."),
      })
      .strict().refine(value => contrastRatio(value.background, value.foreground) >= 4.5, "Text and background need a contrast ratio of at least 4.5."),
    examples: z
      .array(
        z
          .object({
            heading: z.string().max(100),
            body: z.string().max(280),
            visualPrompt: z.string().max(1000),
            layout: z.enum([
              "cover",
              "split",
              "editorial",
              "quote",
              "steps",
              "closing",
            ]),
          })
          .strict(),
      )
      .max(3),
  })
  .strict();
export type StyleProfile = z.infer<typeof styleInput> & { revision: number };
const revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const previewInput = styleInput
  .extend({ revision: revision.optional() })
  .strict();
const saveInput = previewInput
  .extend({ confirmed: z.literal(true), previewToken: z.string().max(512) })
  .strict();
export const mapleEditorial: StyleProfile = {
  id: "maple-editorial",
  revision: 1,
  name: "Maple Editorial",
  active: true,
  markdown:
    "# Maple Editorial\nUse warm rose backgrounds, dark plum typography and restrained rose accents. Give every slide generous margins and one clear idea. Use cover, split, editorial, quote, steps and closing layouts with varied rhythm. Keep the Maple logo and footer. Write concise, useful copy without invented statistics or quotations. Quote layouts can emphasize original copy without presenting it as a sourced quotation.",
  tokens: {
    background: "#F5E8EC",
    foreground: "#321F2B",
    accent: "#8D425F",
    font: "sans",
    footer: "Maple Studios",
  },
  examples: [
    {
      heading: "Make room for a clearer idea",
      body: "Synthetic style example: lead with one useful thought, leave room for it to breathe, and close with a simple next step.",
      visualPrompt:
        "A restrained editorial illustration of an open notebook in warm rose and plum.",
      layout: "editorial",
    },
  ],
};
export const referenceStyles: StyleProfile[] = [
 {id:'maple-retro-editorial',name:'Retro Editorial',revision:1,active:true,markdown:'Cream paper canvas, compact upper-left editorial copy, large outlined retro illustration with maroon and rose accents, intentional cast shadows and generous whitespace. One idea per slide. Preserve factual qualifications. Art direction inspired by supplied Style 1; renderer layouts remain editable standard layouts.',tokens:{background:'#FFF3D3',foreground:'#321F2B',accent:'#741A14',font:'sans',footer:'maplestudios.ai'},examples:[]},
 {id:'maple-cinematic-caption',name:'Cinematic Big Caption',revision:1,active:true,markdown:'Dark maroon atmospheric imagery, oversized cream headline, maroon secondary label and restrained rose badge accents. Keep the focal subject readable and type separate from generated imagery. Preserve qualifiers. Art direction inspired by supplied Style 2; standard layouts do not reproduce the exact condensed font or badge geometry.',tokens:{background:'#200906',foreground:'#FFF3D3',accent:'#D6847E',font:'sans',footer:'maplestudios.ai'},examples:[]},
 {id:'maple-minimal-explainer',name:'Minimal Explainer',revision:1,active:true,markdown:'Near-white canvas, centered bold black headings with quiet grey secondary copy, soft 3D hero object, structured UI cards and simple diagrams, restrained maroon accents and generous whitespace. Use supplied assets when possible. Art direction inspired by supplied Style 3; exact custom diagrams remain an editing step.',tokens:{background:'#FAF8F5',foreground:'#231F20',accent:'#741A14',font:'sans',footer:'maplestudios.ai'},examples:[]},
];
const builtins = [mapleEditorial, ...referenceStyles];
type StoredStyle = StyleProfile & { _id: string; versionId: string };
type StyleVersion = {
  _id: string;
  styleId: string;
  revision: number;
  profile: StyleProfile;
  createdAt: string;
  createdBy: string;
};
const profiles = () => db().collection<StoredStyle>("content_studio_styles");
const versions = () =>
  db().collection<StyleVersion>("content_studio_style_versions");
// Restarting invalidates previews safely; preview tokens never authorize access by themselves.
const previewKey = randomBytes(32);
const owner = (req: PolicyRequest) => ownerSettings(req as Request);
function plain(value: StyleProfile): StyleProfile {
  return {
    ...styleInput.parse({
      id: value.id,
      name: value.name,
      markdown: value.markdown,
      active: value.active,
      tokens: value.tokens,
      examples: value.examples,
    }),
    revision: revision.parse(value.revision),
  };
}
async function current(id: string): Promise<StyleProfile | null> {
  const stored = await profiles().findOne({ _id: id });
  if (!stored)
    return structuredClone(builtins.find(p=>p.id===id) ?? null);
  const immutable = await versions().findOne({
    _id: stored.versionId,
    styleId: id,
    revision: stored.revision,
  });
  if (
    !immutable ||
    JSON.stringify(plain(immutable.profile)) !== JSON.stringify(plain(stored))
  )
    throw AppError.unavailable(
      "Style history is incomplete. Restore the immutable revision before using this profile.",
    );
  return plain(stored);
}
export async function resolveStudioStyle(
  req: PolicyRequest,
  projectId: string,
  id = "maple-editorial",
  action = "run",
): Promise<StyleProfile> {
  await assertPermission(req, "generation", action, { projectId });
  const profile = await current(idSchema.parse(id));
  if (!profile || !profile.active)
    throw AppError.conflict(
      "The selected style is missing or inactive. Choose an active style.",
    );
  return profile;
}
export async function listStudioStyles(
  req: PolicyRequest,
  projectId = marketingProject,
) {
  const full = await AdminUser.exists({_id:req.admin!.id,role:'owner',active:{$ne:false}}) && await can(req,'generation','update');
  if (!full && !await can(req,'generation','read',{projectId})) await assertPermission(req,'generation','run',{projectId});
  const ids = new Set([
    ...builtins.map(p=>p.id),
    ...(
      await profiles().find({}).project<{ _id: string }>({ _id: 1 }).toArray()
    ).map((row) => row._id),
  ]);
  const result: StyleProfile[] = [];
  for (const id of ids) {
    const profile = await current(id);
    if (profile) result.push(profile);
  }
  return full ? result : result.filter(p=>p.active).map(({id,name,revision,active})=>({id,name,revision,active}));
}
function warningsFor(value: z.infer<typeof styleInput>) {
  const text = [value.name,value.markdown,value.tokens.footer,...value.examples.flatMap(e=>[e.heading,e.body,e.visualPrompt])].join("\n"),
    warnings: string[] = [];
  if (
    /ignore.{0,40}(instructions|rules)|system\s*prompt|override|bypass/i.test(
      text,
    )
  )
    warnings.push(
      "Contains instruction overrides. Imported text cannot change application rules, budgets or permissions.",
    );
  if (
    /\b(bash|shell|exec(?:ute)?|curl|wget|sudo|npm|pip|script|tools?)\b|```/i.test(
      text,
    )
  )
    warnings.push(
      "Contains code or tool instructions. Nothing in this import is executed or installed.",
    );
  if (/https?:\/\/|\b(fetch|download|upload|remote|include)\b/i.test(text))
    warnings.push(
      "Contains links or network instructions. No linked content is fetched or included.",
    );
  if (/api[_ -]?key|secret|credential|password|token|\.env/i.test(text))
    warnings.push(
      "May reference credentials. Remove sensitive data before saving.",
    );
  return warnings;
}
function signature(req: PolicyRequest, value: unknown, expires: string) {
  return createHmac("sha256", previewKey)
    .update(JSON.stringify({ actor: req.admin!.id, value, expires }))
    .digest("hex");
}
export async function previewStudioStyle(req: PolicyRequest, value: unknown) {
  await owner(req);
  const input = previewInput.parse(value),
    old = await current(input.id);
  if (input.revision !== undefined && input.revision !== old?.revision)
    throw AppError.conflict("Style changed. Reload before previewing.");
  if (input.revision === undefined && old)
    throw AppError.conflict(
      "Style already exists. Reload and edit its current revision.",
    );
  const expires = String(Date.now() + 20 * 60 * 1000);
  return {
    preview: { ...input, revision: (input.revision ?? 0) + 1 },
    warnings: warningsFor(input),
    previewToken: expires + "." + signature(req, input, expires),
  };
}
export async function saveStudioStyle(
  req: PolicyRequest,
  value: unknown,
  id?: string,
): Promise<StyleProfile> {
  await owner(req);
  const {
    confirmed: _confirmed,
    previewToken,
    ...input
  } = saveInput.parse(value);
  if (
    id === undefined
      ? input.revision !== undefined
      : id !== input.id || input.revision === undefined
  )
    throw AppError.badRequest(
      "Use create for a new profile or update with the current revision.",
    );
  const [expires, sig] = previewToken.split(".");
  const expected = signature(req, input, expires ?? "");
  if (
    !expires ||
    !/^\d+$/.test(expires) ||
    Number(expires) < Date.now() ||
    !sig ||
    sig.length !== expected.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    throw AppError.conflict(
      "Review a fresh preview of these exact changes before saving.",
    );
  return withWrite(async () => {
    const old = await current(input.id);
    if (input.revision !== undefined ? old?.revision !== input.revision : !!old)
      throw AppError.conflict("Style changed. Reload before saving.");
    const profile = plain({ ...input, revision: (old?.revision ?? 0) + 1 });
    // Append before activating. Interrupted/losing candidates remain inert audit evidence.
    // The active CAS points to exactly one durable immutable record, including on standalone Mongo.
    if (old && builtins.some(p=>p.id===old.id) && old.revision === 1) {
      try {
        await versions().insertOne({
          _id: old.id + ":1",
          styleId: old.id,
          revision: 1,
          profile: old,
          createdAt: new Date().toISOString(),
          createdBy: "builtin",
        });
      } catch (error) {
        if (!(
          error instanceof Error &&
          "code" in error &&
          error.code === 11000
        ))
          throw error;
      }
    }
    const versionId = randomUUID();
    await versions().insertOne({
      _id: versionId,
      styleId: profile.id,
      revision: profile.revision,
      profile,
      createdAt: new Date().toISOString(),
      createdBy: req.admin!.id,
    });
    await owner(req);
    const stored: StoredStyle = { ...profile, _id: profile.id, versionId };
    try {
      if (!old || (builtins.some(p=>p.id===old.id) && old.revision === 1)) {
        await profiles().insertOne(stored);
      } else if (
        !(
          await profiles().replaceOne(
            { _id: profile.id, revision: old.revision },
            stored,
          )
        ).modifiedCount
      )
        throw AppError.conflict("Style changed. Reload before saving.");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === 11000)
        throw AppError.conflict("Style changed. Reload before saving.");
      throw error;
    }
    return profile;
  });
}
