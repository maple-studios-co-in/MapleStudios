import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { db, withWrite } from "./storage.js";
import { channel, https, id, revision } from "./workflow.js";

export const MARKETING_PROJECT_ID = "6b0edcdd63642319d8242c9b";
export function assertEditorialProject(projectId: string) {
  if (projectId !== MARKETING_PROJECT_ID)
    throw AppError.forbidden(
      "Editorial generation is restricted to Maple Studios Marketing.",
    );
}
export const referenceInput = z
  .object({
    title: z.string().trim().min(1).max(160),
    purpose: z.enum(["brand_voice", "structure", "background", "avoid"]),
    content: z.string().trim().min(1).max(12000),
    sourceUrl: https.optional(),
    channels: z.array(channel).max(4).default([]),
    formats: z
      .array(z.enum(["reel", "carousel", "story", "image", "text"]))
      .max(5)
      .default([]),
    enabled: z.boolean().default(false),
  })
  .strict();
export const referenceUpdate = referenceInput
  .partial()
  .extend({ revision, archived: z.boolean().optional() })
  .strict();
export type Reference = z.infer<typeof referenceInput> & {
  _id: string;
  projectId: string;
  revision: number;
  archived: boolean;
  deleted: boolean;
  actor: string;
  createdAt: string;
  updatedAt: string;
};
type ReferenceRevision = Omit<Reference, "_id"> & {
  _id: string;
  referenceId: string;
};
type State = {
  _id: string;
  revision: number;
  busy: string | null;
  profileVersion: number;
  lockedAt?: string;
};
export const references = () =>
  db().collection<Reference>("content_references");
const states = () => db().collection<State>("content_editorial_state");
export async function editorialState(projectId: string, ownToken?: string) {
  assertEditorialProject(projectId);
  const state = await states().findOne({ _id: projectId });
  if (state?.busy && state.busy !== ownToken)
    throw AppError.conflict(
      "Editorial references are changing. Refresh and retry.",
    );
  return (
    state ?? { _id: projectId, revision: 0, busy: null, profileVersion: 0 }
  );
}
/** Serialize editorial mutations; an interrupted mutation fails closed until operator recovery. */
export async function withEditorialMutation<T>(
  projectId: string,
  work: () => Promise<T>,
): Promise<T> {
  assertEditorialProject(projectId);
  return withWrite(async () => {
    try {
      await states().updateOne(
        { _id: projectId },
        { $setOnInsert: { revision: 0, busy: null, profileVersion: 0 } },
        { upsert: true },
      );
    } catch (e) {
      if (!(e instanceof mongoose.mongo.MongoServerError) || e.code !== 11000)
        throw e;
    }
    const token = randomUUID();
    const entered = await states().updateOne(
      { _id: projectId, busy: null },
      {
        $set: { busy: token, lockedAt: new Date().toISOString() },
        $inc: { revision: 1 },
      },
    );
    if (!entered.modifiedCount)
      throw AppError.conflict(
        "Editorial references are changing. Refresh and retry.",
      );
    try {
      return await work();
    } finally {
      await states().updateOne(
        { _id: projectId, busy: token },
        { $set: { busy: null }, $inc: { revision: 1 } },
      );
    }
  });
}
export async function setProfileVersion(projectId: string, version: number) {
  await states().updateOne(
    { _id: projectId },
    { $set: { profileVersion: version } },
  );
}
async function saveRevision(row: Reference) {
  const { _id, ...body } = row;
  await db()
    .collection<ReferenceRevision>("content_reference_revisions")
    .insertOne({ _id: _id + ":" + row.revision, referenceId: _id, ...body });
}
export async function createReference(
  projectId: string,
  value: unknown,
  actor: string,
) {
  const input = referenceInput.parse(value);
  return withEditorialMutation(projectId, async () => {
    if (
      (await references().countDocuments({ projectId, deleted: false })) >= 100
    )
      throw AppError.conflict("Remove unused references before adding more.");
    const now = new Date().toISOString();
    const row: Reference = {
      ...input,
      _id: new mongoose.mongo.ObjectId().toHexString(),
      projectId,
      revision: 1,
      archived: false,
      deleted: false,
      actor,
      createdAt: now,
      updatedAt: now,
    };
    await saveRevision(row);
    await references().insertOne(row);
    return row;
  });
}
export async function updateReference(
  projectId: string,
  referenceId: string,
  value: unknown,
  actor: string,
  remove = false,
) {
  id.parse(referenceId);
  const { revision: expected, ...input } = referenceUpdate.parse(value);
  return withEditorialMutation(projectId, async () => {
    const old = await references().findOne({
      _id: referenceId,
      projectId,
      deleted: false,
    });
    if (!old) throw AppError.notFound("Reference not found.");
    if (old.revision !== expected)
      throw AppError.conflict("Reference changed. Refresh first.");
    const row: Reference = {
      ...old,
      ...input,
      revision: old.revision + 1,
      actor,
      updatedAt: new Date().toISOString(),
      ...(remove ? { deleted: true, enabled: false } : {}),
    };
    await saveRevision(row);
    await references().replaceOne(
      { _id: referenceId, projectId, revision: expected },
      row,
    );
    // Every changed reference invalidates derived preferences; revisions are never silently rebound.
    await db()
      .collection("content_learning_rules")
      .updateMany(
        { projectId, status: "active", "referenceRevisions.id": referenceId },
        {
          $set: {
            status: "suspended",
            suspensionReason: "Supporting reference changed",
            updatedAt: row.updatedAt,
          },
          $inc: { revision: 1 },
        },
      );
    return row;
  });
}
export async function listReferences(projectId: string) {
  assertEditorialProject(projectId);
  return references()
    .find({ projectId, deleted: false })
    .sort({ updatedAt: -1, _id: 1 })
    .limit(100)
    .toArray();
}
export async function referenceHistory(projectId: string, referenceId: string) {
  assertEditorialProject(projectId);
  id.parse(referenceId);
  if (!(await references().findOne({ _id: referenceId, projectId })))
    throw AppError.notFound();
  return db()
    .collection<ReferenceRevision>("content_reference_revisions")
    .find({ projectId, referenceId })
    .sort({ revision: -1 })
    .limit(100)
    .toArray();
}
/** Existing Google Doc is an imported snapshot candidate; enabling always requires an editor action. */
export async function importedReferenceCandidate(projectId: string) {
  assertEditorialProject(projectId);
  const row = await db()
    .collection<mongoose.mongo.Document & { _id: string }>("content_ideas")
    .findOne(
      {
        _id: "reference:1kdUdbALV3G6czkGw6YgVYTROQhmcSqHt2TwgayQuUAQ",
        projectId,
      },
      { projection: { title: 1, referenceDraft: 1, referenceUrl: 1 } },
    );
  return row
    ? {
        title: String(row.title ?? "Imported Google Doc"),
        content: String(row.referenceDraft ?? "").slice(0, 12000),
        sourceUrl: String(row.referenceUrl ?? ""),
        enabled: false,
        reviewRequired: true,
      }
    : null;
}

/** Offline operator recovery only. Stop API and content workers first; never expose this through HTTP. */
export async function recoverEditorialLock(
  projectId: string,
  input: {
    expectedRevision: number;
    expectedToken: string;
    workersStopped: true;
  },
  actor: string,
) {
  assertEditorialProject(projectId);
  revision.parse(input.expectedRevision);
  z.string().uuid().parse(input.expectedToken);
  if (input.workersStopped !== true)
    throw AppError.conflict(
      "Stop the API and content workers before recovering an interrupted write.",
    );
  const stale = await states().findOne({
    _id: projectId,
    revision: input.expectedRevision,
    busy: input.expectedToken,
  });
  if (!stale)
    throw AppError.conflict("Editorial lock changed; inspect it again.");
  await db().collection("content_editorial_recovery").insertOne({
    projectId,
    actor,
    expectedRevision: input.expectedRevision,
    lockedAt: stale.lockedAt,
    at: new Date().toISOString(),
    status: "requested",
  });
  const result = await states().updateOne(
    {
      _id: projectId,
      revision: input.expectedRevision,
      busy: input.expectedToken,
    },
    { $set: { busy: null }, $inc: { revision: 1 } },
  );
  if (!result.modifiedCount)
    throw AppError.conflict(
      "Editorial lock changed; recovery was not applied.",
    );
  return { recovered: true, revision: input.expectedRevision + 1 };
}

/** Short apply lease; caller must not perform paid/network generation inside this critical section. */
export async function withEditorialContextLock<T>(
  projectId: string,
  expectedRevision: number,
  work: (token: string) => Promise<T>,
): Promise<T> {
  assertEditorialProject(projectId);
  return withWrite(async () => {
    try {
      await states().updateOne(
        { _id: projectId },
        { $setOnInsert: { revision: 0, busy: null, profileVersion: 0 } },
        { upsert: true },
      );
    } catch (e) {
      if (!(e instanceof mongoose.mongo.MongoServerError) || e.code !== 11000)
        throw e;
    }
    const token = randomUUID();
    const entered = await states().updateOne(
      { _id: projectId, busy: null, revision: expectedRevision },
      { $set: { busy: token, lockedAt: new Date().toISOString() } },
    );
    if (!entered.modifiedCount)
      throw AppError.conflict(
        "Editorial context changed or is busy. Refresh before applying this job.",
      );
    try {
      return await work(token);
    } finally {
      await states().updateOne(
        { _id: projectId, busy: token },
        { $set: { busy: null } },
      );
    }
  });
}
