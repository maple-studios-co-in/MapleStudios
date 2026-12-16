import { visualId, visualStyle, type Visual } from "./brand-visual.js";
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
import { projectBrand, styleForBrand } from "./project-brand.js";
import { layoutSchema, slideStyleFields } from "./studio.js";
import { assetReferencesSchema, assertStoredReferences, referenceCandidates } from "./studio-references.js";
import { builtinStyles } from "./studio-style-library.js";
export { mapleEditorial, referenceStyles } from "./studio-style-library.js";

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
        // Panel outline, accent treatment and heading case. Copied onto each generated slide so every renderer draws them alike.
        ...slideStyleFields,
        // With 'deep', a deck made with photographs is set in the dark version of the style's palette, which photographs fade into cleanly.
        photoTone: z.literal("deep").optional(),
      })
      .strict().refine(value => contrastRatio(value.background, value.foreground) >= 4.5, "Text and background need a contrast ratio of at least 4.5."),
    examples: z
      .array(
        z
          .object({
            heading: z.string().max(100),
            body: z.string().max(280),
            visualPrompt: z.string().max(1000),
            layout: layoutSchema,
            spec: z.string().max(80).refine(value => !/[\r\n\t]/.test(value), "The spec line must be a single line.").optional(),
            button: z.string().max(32).refine(value => !/[\r\n\t]/.test(value), "The button label must be a single line.").optional(),
          })
          .strict(),
      )
      .max(3),
    pack: z.lazy(() => stylePackSchema).optional(),
  })
  .strict();
const direction = z.string().trim().min(1).max(240);
/**
 * What makes a style a complete pack beyond its colours and type: a one-line summary for pickers, the art
 * direction every image request receives, the layouts the style favours (in order of preference), and up to
 * three approved reference images. Optional, so styles saved before packs existed stay valid.
 */
export const stylePackSchema = z
  .object({
    summary: z.string().trim().min(1).max(160),
    art: z.object({ framing: direction, lighting: direction, motifs: direction, avoid: direction }).strict(),
    layouts: z.array(layoutSchema).min(1).max(8).refine(value => new Set(value).size === value.length, "List each layout once."),
    references: assetReferencesSchema.default([]),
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
const builtins = builtinStyles;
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
      ...(value.pack ? { pack: value.pack } : {}),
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
// Resolve a saved slide's actual direction on subsequent image edits.
// Only revisions of the currently approved identity can match.
async function brandStyle(projectId: string, choice?: Visual["preferred"] | number) {
  const saved = await db()
    .collection<{ _id: string; profile: { brand: {name: string}; planning?: {visual?: Visual} } }>("content_studio_settings")
    .findOne({ _id: "creative:" + projectId }, { projection: { "profile.brand.name": 1, "profile.planning.visual": 1 } });
  const visual = saved?.profile.planning?.visual;
  if (!visual || !saved) return undefined;
  const name = saved.profile.brand.name;
  if (typeof choice === "number") {
    for (const route of Object.keys(visual.routes) as Visual["preferred"][]) {
      const style = visualStyle(projectId, name, visual, route);
      if (style.revision === choice) return style;
    }
    throw AppError.conflict("The brand style changed. Generate a new draft before creating more pictures.");
  }
  return visualStyle(projectId, name, visual, choice);
}
export async function resolveStudioStyle(
  req: PolicyRequest,
  projectId: string,
  id = "maple-editorial",
  action = "run",
  direction?: Visual["preferred"] | number,
): Promise<StyleProfile> {
  await assertPermission(req, "generation", action, { projectId });
  const profile = id === visualId(projectId) ? await brandStyle(projectId, direction) : await current(idSchema.parse(id));
  if (!profile || !profile.active)
    throw AppError.conflict(
      "The selected style is missing or inactive. Choose an active style.",
    );
  return styleForBrand(profile, await projectBrand(projectId));
}
export async function listStudioStyles(
  req: PolicyRequest,
  forProject?: string,
) {
  const projectId = forProject ?? marketingProject;
  const full = await AdminUser.exists({_id:req.admin!.id,role:'owner',active:{$ne:false}}) && await can(req,'generation','update');
  if (!full && !await can(req,'generation','read',{projectId})) await assertPermission(req,'generation','run',{projectId});
  const ids = new Set([
    ...builtins.map(p=>p.id),
    ...(
      await profiles().find({}).project<{ _id: string }>({ _id: 1 }).toArray()
    ).map((row) => row._id),
  ]);
  const result: StyleProfile[] = [];
  if (forProject) {
    const own = await brandStyle(projectId);
    if (own) result.push(own);
  }
  // Only a list asked for on behalf of a project is fitted to its brand. The settings screen edits the styles themselves.
  const brand = forProject ? await projectBrand(forProject) : null;
  for (const id of ids) {
    const profile = await current(id);
    if (profile) result.push(styleForBrand(profile, brand));
  }
  // People who generate see what a picker needs to draw a real sample: colours, type, the summary, favoured layouts and the
  // example slides' copy. Guidance, image prompts and reference image IDs stay with owners.
  return full ? result : result.filter(p=>p.active).map(({id,name,revision,active,tokens,pack,examples})=>({id,name,revision,active,tokens,examples:examples.map(({visualPrompt:_prompt,...example})=>{void _prompt;return example;}),...(pack?{pack:{summary:pack.summary,layouts:pack.layouts,references:pack.references.length}}:{})}));
}
function warningsFor(value: z.infer<typeof styleInput>) {
  const text = [value.name,value.markdown,value.tokens.footer,...value.examples.flatMap(e=>[e.heading,e.body,e.visualPrompt,e.spec??"",e.button??""]),...(value.pack?[value.pack.summary,...Object.values(value.pack.art)]:[])].join("\n"),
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
/** The stored images an owner can pick a style's reference images from. Owners only, like every other change to a style. */
export async function listStyleReferenceImages(req: PolicyRequest, cursor?: string) {
  await owner(req);
  return referenceCandidates(req, cursor);
}
export async function previewStudioStyle(req: PolicyRequest, value: unknown) {
  await owner(req);
  const input = previewInput.parse(value),
    old = await current(input.id);
  // Reference images must be stored images the owner can open, all in the one project that generates with this style.
  // Nothing is fetched from outside Maple.
  if (input.pack?.references.length) await assertStoredReferences(req, input.pack.references);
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
    if (input.pack?.references.length) await assertStoredReferences(req, input.pack.references);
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
