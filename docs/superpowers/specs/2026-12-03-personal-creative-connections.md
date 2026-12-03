# Personal creative connections

The user clarified that every designer or other active team member must be able to connect their own Canva and Figma accounts and use those accounts within Maple.

## Chosen approach

A company-owned developer app, configured once by an owner, with separate OAuth consent and encrypted credentials per Maple user. Reuse the existing Canva connector; add Figma authorization and linked-file metadata reads. A shared founder token would not meet the request. Asking every employee to create a developer app or paste personal access tokens would make setup unnecessarily difficult.

## Behavior

- My connections is a session-only page available to every active individual, independent of generation settings access.
- Connect, reconnect and disconnect operate only on the current user's credentials. Tokens and company secrets never appear in browser responses.
- Existing content/project permissions still govern every item operation. Connecting a provider grants no Maple roles, access to other projects, approval rights or publishing rights.
- Provider access also applies: a shared Maple design link does not grant access to its private Canva/Figma source. Explicitly attached exports follow Maple project permissions.
- Company app configuration remains owner-only. Figma uses a separate configuration revision so changing it does not invalidate Canva.
- Figma reads metadata for an explicitly linked file using the caller's account, without indexing their files or persisting the returned metadata for other members. Editing stays in Figma or the existing Maple plugin.
- OAuth uses actor-bound, short-lived, one-use state, PKCE, fixed origins/callbacks and race-safe token updates. Revoked accounts cannot complete a connection.
- Vendor app credentials and applicable public-app review remain activation prerequisites. A company private app is not represented as usable by all external accounts.

## Validation

Test ordinary members without generation grants, cross-user state rejection, token isolation, disabled users, disconnect/refresh races, source/item permission checks and safe response fields. Verify route allowlist, navigation permissions, type checks and production builds. Live account consent requires user participation.
