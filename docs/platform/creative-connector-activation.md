# Creative connector activation — 3 December 2026

Provider portals signed in with admin@maplestudios.ai through Google in the in-app browser.

## Current checkpoint

Figma replacement app **Maple Studios Platform**, public client ID `pyHja6SYC8PMqTSg2Hvo5H`, has credentials saved in Maple, the exact Maple callback, and only `file_metadata:read`. User completed authorization; My connections visibly shows Connected. This verifies OAuth completion, not a linked-file API pilot or general employee distribution approval. The earlier app remains intact; no credentials are recorded here.

Canva MFA, app credentials and OAuth are complete for the owner. The live callback confirmed success and My connections showed both providers Connected. Canva app `AAHOGC6tFLc` remains Draft with the three existing design scopes. The handoff enhancements are deployed at `d86ec36`; a real blank-design/metadata/PNG-export pilot now passed; employee distribution remains a separate gate.

Current vendor review check: Canva lists 18 required actions covering listing text/media, links, reviewer access/video, security/data handling and developer details. Figma replacement app is Draft; Public audience is selected but not submitted, Community listing unchecked, testing access incomplete. No reviewer receives an owner account.

The chronological notes below record earlier blockers and are superseded by this checkpoint.

## Canva

Created public user-authorized app Maple Studios, app ID AAHOGC6tFLc, version 1. Developer Terms accepted with explicit user approval. App remains Draft; no review submission or paid plan purchase.

Portal: https://www.canva.com/developers/app/AAHOGC6tFLc/version/1/outside-canva

Start integrating is blocked by mandatory account MFA. Account and security confirms a password must first be added through Canva's password reset flow, then MFA enabled. Password/MFA setup requires manual user control. REST client, callback, scopes and platform credentials are not configured yet.

## Figma

Maple Studios app created by the user, owned by Maple Studios's team. Public client ID LNgFFS1NssvCsGzj2Wz7FG. No secret recorded here.

Saved callback https://maplestudios.ai/admin/content/connectors/figma and only file_metadata:read. Selected public audience, unlisted from Community, so outside-team personal accounts can eventually connect after review. Uploaded the existing public Maple mark. Description, scope explanation and preliminary testing instructions saved. Remains Draft, not submitted. Testing instructions explicitly note that a restricted reviewer account and test project must be provisioned before submission; credentials are blank. Do not submit with placeholder prerequisites or expose a company owner account.

Maple's Figma app settings were opened and public client ID prefilled, but not saved. The user must enter the secret obtained during creation directly in the password field and save. If unavailable, arrange user-controlled credential replacement; never paste it into chat. No real OAuth connection or linked-file pilot has occurred.

## Next

### Latest recheck

Restored the Canva developer session with the existing company Google login. Account security now confirms the password was updated on 3 December 2026 and exposes Authenticator app settings, but Start integrating still returns the mandatory MFA setup dialog. Opening Authenticator app requires confirming the existing Canva password. MFA activation remains unverified; password creation itself is now confirmed.

The current Maple settings tab had an empty Figma client ID. Saved the known public client ID successfully. A read-only production database projection returned revision 1, clientIdPresent true, secretStored false; no secret values were read or printed. Thus the reported Figma secret save has not persisted in the active company configuration. Fresh My connections still disables both connections. User must enter the Figma secret in the prepared Maple field and save; do not rotate the provider secret unnecessarily.

### Recheck after reported MFA and secret save

Refreshed Canva's developer page and retried Start integrating: Canva still opens the mandatory MFA dialog. Refreshed Account and security also still says a password must be added before MFA can be enabled. The account menu confirms admin@maplestudios.ai. This is a current provider-side blocker, not just the old dialog.

Opened a fresh Maple My connections page: both Canva and Figma show Setup needed and disabled Connect buttons. Figma settings still contain the prefilled client ID and unsaved-change controls; no usable company configuration or OAuth connection was verified. The user reported saving the Figma secret, but the fresh readiness screen does not yet reflect a complete configuration. Never inspect or print the secret to diagnose this.

1. User completes Canva password and MFA.
2. Complete Canva REST client configuration and direct secret entry in Maple; user enters Figma secret directly in Maple too.
3. Test developer-account OAuth, create/export (Canva) and linked-file metadata (Figma) with non-sensitive fixtures.
4. Prepare isolated reviewer access, required listing/security/support materials and test evidence; remove draft prerequisites from review instructions once fulfilled.
5. Submit for vendor review with required action-time confirmation. Employee-wide connections are not ready until vendor distribution permits them.
# 3 December 2026 — both personal connections verified

The owner completed Canva consent. Maple's callback confirmed success and My connections showed **Canva Connected** and **Figma Connected** in the same live page. This verifies the owner's OAuth setup, not vendor approval for all employees or a real create/export pilot. The new handoff enhancements are locally implemented separately; see creative-handoff-capabilities.md.


## Figma design-workspace gate

Opening the company design workspace on 3 December showed first-use onboarding, starting with a name field and Figma Terms acceptance. The name Maple Studios is prepared; marketing subscription remains off. An action-time terms approval is pending. This is separate from the already verified developer-app OAuth connection, and prevents a real file/plugin pilot until completed.
