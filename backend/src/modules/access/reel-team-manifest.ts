import type { RoutePermission } from "./route-manifest.js";

// Keep the access policy free of Express, scheduler and provider imports.
// Mounting and registration are both decided when the app is built.
export const reelTeamEnabled = process.env.CONTENT_REEL_DIRECTOR_ENABLED === "true";
export const reelTeamPath = "/projects/:projectId/items/:itemId/reel/:channel/team";
const line = (method: string, tail: string, permission: string, note: string): RoutePermission => ({ method, path: "/api/v1/content" + reelTeamPath + tail, public: false, authority: "permission", permissions: [permission], note });

export const reelTeamManifest: RoutePermission[] = [
  line("GET", "", "content.read", "The team's directions, proposals, locks and reviews for one reel. Costs only with generation.costs."),
  line("POST", "/estimate", "content.update", "Also needs generation.run in the generation project. Sends nothing and reserves nothing."),
  line("POST", "/runs", "content.update", "Same checks as the estimate; needs its token and a confirmation. Each question takes its own budget hold."),
  line("POST", "/cancel", "content.update", "Stops a step before its next question."),
  line("POST", "/apply", "content.update", "Applies a finished proposal through the ordinary storyboard save; locked scenes are refused."),
  line("PUT", "/board", "content.update", "Saves a person's storyboard changes, shots, locks and continuity sheet."),
  line("POST", "/approve", "content.update", "Records or takes back the go-ahead for the saved storyboard."),
  line("POST", "/pictures", "content.update", "Uses an image already uploaded to the item as a scene's picture. Also needs content.upload."),
  line("POST", "/voice", "content.update", "Development only (a Mac outside production): a stand-in voice. Also needs content.upload."),
  line("POST", "/stop-pictures", "content.update", "Stops a run of stills before its next picture."),
  line("POST", "/stop-clips", "content.update", "Stops the caller's own run of clips before its next request."),
  line("POST", "/reviews", "content.update", "Reviews a finished video on the server. Also needs content.upload. Sends nothing to a paid provider."),
  line("POST", "/fixes", "content.update", "Applies corrections of timing and placement to the saved edit. No generation."),
];
