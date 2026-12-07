import { Router } from "express";
import {
  listStudioStyles,
  listStyleReferenceImages,
  previewStudioStyle,
  saveStudioStyle,
} from "./studio-styles.js";
export const studioStyleRoutes = Router();
studioStyleRoutes.get("/studio/styles", async (req, res) =>
  res.json({ styles: await listStudioStyles(req, typeof req.query.projectId === "string" ? req.query.projectId : undefined) }),
);
// Stored images an owner can pick a style's reference images from, a page at a time.
studioStyleRoutes.get("/studio/styles/reference-images", async (req, res) =>
  res.json(await listStyleReferenceImages(req, typeof req.query.cursor === "string" ? req.query.cursor : undefined)),
);
studioStyleRoutes.post("/studio/styles/preview", async (req, res) =>
  res.json(await previewStudioStyle(req, req.body)),
);
studioStyleRoutes.post("/studio/styles", async (req, res) =>
  res.status(201).json({ style: await saveStudioStyle(req, req.body) }),
);
studioStyleRoutes.put("/studio/styles/:id", async (req, res) =>
  res.json({
    style: await saveStudioStyle(req, req.body, String(req.params.id)),
  }),
);
