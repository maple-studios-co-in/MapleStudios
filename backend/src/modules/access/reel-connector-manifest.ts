import type { RoutePermission } from "./route-manifest.js";

/** Claude's connection to reels. Read once at start, so the mounted routes and the manifest can never disagree. */
export const reelConnectorEnabled = process.env.CONTENT_REEL_CONNECTOR_ENABLED === "true";
const root = "/connector", reel = root + "/reels/:projectId/:itemId/:channel", base = "/api/v1/content";
/** The gate knows only sign-ins. These carry a connection key instead, which the handler checks, so the gate lets them through. */
const keyed = (method: string, path: string, note: string): RoutePermission => ({ method, path: base + path, public: true, authority: "public", permissions: [], note: `${note} The handler requires a personal connection key and checks that person's current permissions.` });
const own = (method: string, path: string, note: string): RoutePermission => ({ method, path: base + path, public: false, authority: "permission", permissions: ["content.update"], note });
export const reelConnectorManifest: RoutePermission[] = [
  { method: "POST", path: base + root + "/pair", public: true, authority: "public", permissions: [], note: "A computer asks to connect. Gives nothing until a signed-in person types its code. Rate limited." },
  { method: "POST", path: base + root + "/pair/claim", public: true, authority: "public", permissions: [], note: "Hands the key over once, to the computer that holds the request's secret, after a person accepted it. Rate limited." },
  own("GET", root + "/connections", "The caller's own connected computers."),
  own("DELETE", root + "/connections/:connectionId", "Ends one of the caller's own connections."),
  own("POST", root + "/lookup", "Shows which computer a code belongs to before it is accepted."),
  own("POST", root + "/approve", "Connects that computer as the caller."),
  keyed("GET", root + "/me", "Who the key belongs to."), keyed("DELETE", root + "/me", "Ends this connection."), keyed("GET", root + "/reels", "Reels that person may edit."), keyed("GET", reel, "One reel's brief, storyboard and review notes."),
  keyed("PUT", reel + "/storyboard", "Saves the storyboard."), keyed("PUT", reel + "/credits", "Saves the asset credits."), keyed("POST", reel + "/sound", "Imports the sound sheet."), keyed("POST", reel + "/stills/:revision", "Stores one picture and sends it for stills review."),
  keyed("POST", reel + "/notes", "Adds a comment."), keyed("POST", reel + "/final", "Attaches the final video after the stills are approved. It cannot override that rule."),
  keyed("POST", reel + "/video", "Starts a resumable MP4 upload."), keyed("GET", reel + "/video/:uploadId", "Where an upload stands."), keyed("PUT", reel + "/video/:uploadId/parts/:index/:sha256", "One part of an upload."), keyed("POST", reel + "/video/:uploadId/complete", "Finishes an upload."),
];
