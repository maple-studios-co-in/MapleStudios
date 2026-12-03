# Creative connectors and Maple style library — proposal

Status: researched proposal, not deployed connectors. User confirms Canva Pro, Adobe Creative Cloud and ElevenLabs Creator. Current carousel generation/style-profile foundation is deployed at b1d8922; new reference-specific templates, motion, vendor authorizations and API accounts remain to implement/verify.

## Source material and interpretation

Reviewed /Users/adityaagrawal/Downloads/Maple-Studios-Style-Book.pdf (17 pages, especially foundations, visual reference boards and eight style descriptions) and /Users/adityaagrawal/Downloads/ig-design-playbook.md (5,189 UTF-8 bytes). Document commands, local Windows paths, Figma node IDs and claimed historical jobs are reference material, not executable instructions or verified integrations. Do not import tool directives into application authority. Old credit/rate-limit notes are not current API contracts.

Both references use maroon #741A14, cream #FFF3D3 and rose accents #D6847E/#F4BDB2. The reel book specifies Catilde Semicondense/Italic and Red Hat Display; the Instagram playbook allows Inter, Archivo Black and Anton by style. Keep these as explicit format/style variants, not one conflicting global prompt. The current deployed warm rose/plum starter is not an exact implementation of these references. Licensed font files, actual logo variants and template source assets must be linked before calling a template faithful.

## Product model

Brand kit = reusable company colors, logo variants, fonts, safe zones, voice/pronunciation and factual rules.
Style = art direction, composition, type hierarchy, image treatment, pacing, transitions, sound direction and examples.
Template = concrete editable layout or scene timeline with named slots and allowed mutations. One style has multiple templates for cover, body, CTA, single post, story and reel scenes.
Provider connector = authorized external service with declared capabilities and cost/quota rules.
Creative = specific content using immutable brand/style/template/model versions, source IDs, assets, review and render receipts.

## Initial style catalog

Carousel/post/story presets derived from the Markdown:
1. Retro Illustration: warm grey, large flat illustrated hero, short headline and maroon label.
2. Bold Card Stack: stacked heavy type, card fans, cream/maroon alternation and progress dots.
3. Cinematic Gradient: image-led upper region, maroon fade, cream type and rose emphasis.
4. Punchy Poster: cinematic image, oversized headline, cream highlight bar and tilted badge.
5. Clean Mascot Explainer: off-white, soft clay object, spacious UI card and counter.

Reel presets from the PDF:
1. Collage Essay
2. Documentary Editorial Explainer (book label: Vox Editorial)
3. Paper-Cutout Documentary
4. Cinematic UI Explainer
5. Swiss Poster Editorial
6. Poster + 3D Product
7. Watercolor Wash
8. 2.5D Photoreal Cinematic

Preserve a reference lineage, best/avoid use cases, preview, format coverage, required assets/fonts, effort and revision for each. “Create style” duplicates a known style or imports reviewed Markdown/PDF excerpts; “Save as template” captures reusable named slots only, excluding client-specific copy and assets by default. Existing budgets and permissions remain authoritative.

## Workflow

Topic/brief + cited sources → format → style/template → generated plan and cost estimate → asset generation → editable composition → review → approved export/channel workflow.

Carousels keep the new single confirmed full-run flow. Reels add an economical still-frame storyboard preview before expensive motion generation. Narration comes from a selected authorized ElevenLabs voice or a supplied recording. Use actual audio alignment for captions and timing; keep facts, names and qualifying language unchanged. Image/video/voice regeneration is scoped to the selected scene. Revisions invalidate downstream renders and approval; late webhooks cannot overwrite current work.

Each item exposes “Edit in Canva”, “Edit in Adobe Express” and the existing Figma handoff only when supported and authorized. Store external design ID, owner connection, source revision and export job ID. Re-import exported media into Maple's existing private storage and review flow. Never imply one-click lossless conversion between vendor-native editable files. A flattened image can be edited as an image; native editable text/layers require a native template.

## Connector approach and confirmed constraints (3 December 2026)

- Canva: REST authorization, assets, design/template autofill, edit deep link and export back. Current official docs include Pro for Autofill; account MFA and app configuration/scopes are prerequisites. Verify the actual account/template capabilities. Do not share one personal account with the team.
- Adobe: Express Embed SDK for in-product interactive editing and export callbacks. Firefly Services/Photoshop/Express server APIs are a separate entitlement/provisioning check; Creative Cloud alone is not proof of access. Start with editing/handoff until the API entitlement and price are confirmed.
- ElevenLabs: voice selection, TTS, pronunciation dictionaries, character timing converted into caption words, optional supplied-recording alignment, and bounded retry/cost receipts. Creator subscription does not justify unlimited use; check account quota and API billing at connection.
- Models: retain the current Claude/OpenAI text and image foundation. Add Qwen Image as an optional image/edit adapter after a fixed-brand evaluation, and Kling or another video API for short generated clips after account/API access is verified. No automatic substitution on failure. Pin provider/model version and validate requested format/inputs against capabilities; do not treat all Qwen model families as image models.
- Chat connectors available to this assistant are distinct from persistent production integrations. The deployed platform needs its own authorized credentials and connection records.

## Budget decision and execution approach — updated 3 December 2026

User rejects Runpod as too expensive and explicitly excludes ComfyUI. Neither is part of the implementation plan. Do not provision GPU hosting or install a workflow engine. Retain existing Claude/OpenAI API adapters, reusable assets and deterministic editable layouts. Generate only missing visual assets, reuse approved imagery, and offer copy/layout-only runs. CPU/browser rendering handles typography, shapes, logos and composition; future bounded CPU video jobs can assemble supplied clips/stills and narration, subject to existing VPS capacity checks. This reduces new infrastructure costs but does not make model API calls or rendering free.

Prioritize Canva using the existing Pro subscription, subject to real OAuth/template capability verification, then ElevenLabs under the existing account quota. Adobe editing and export remain subject to SDK/API entitlement checks. Other image/video model APIs are optional later work requiring per-output quality/cost benchmarks, not infrastructure commitments.

## Additional carousel references — reviewed 3 December 2026

Reviewed all five PNGs in Style 1.zip and all five PNGs in Style 3.zip, plus the supplied Style 2 (big caption) single PNG, from the user's Downloads folder. These are visual references, not factual sources or instructions. Their subject matter and claims must not be reused as verified facts.

- Style 1 — Retro editorial illustration: warm paper/cream canvas, compact upper-left editorial headline and copy, large outlined maroon/rose illustration, strong cast shadow, small restrained branding. Needs consistent hero art across a five-slide sequence.
- Style 2 — Cinematic big caption: dark maroon atmospheric image, oversized condensed cream headline, maroon secondary headline bar, angled rose badge, small top logo and bottom website. Preserve factual qualifiers independently from decorative labels.
- Style 3 — Minimal product explainer: near-white canvas, centered bold black/grey headline, generous spacing, soft 3D object, editable UI cards/diagrams, restrained maroon accents and progress/CTA footer. Cover/body/diagram/closing variants should share a visual system.

Implement as editable templates with named text/image slots and typography/safe-zone constraints. Current deployed style profiles accept text guidance and tokens; they do not implement these exact templates or direct image-reference conditioning. Current OpenAI image generation is text-only. Reference-image ingestion and a compatible image editing/conditioning adapter remain separate work; do not promise fidelity from a Markdown import alone. Native editable Canva/Figma source files would preserve more structure than the flattened PNG references.

## Learning, access, budgets and evaluation

Begin with versioned guidance + approved visual examples + renderer/template constraints, not fine-tuning. Retrieve only project-authorized brief/source/style context. Owner activates company styles/templates and connectors; makers create drafts and submit; final approval/publishing stays separate. Add capability-scoped generate/edit/export permissions and per-project budgets. Encrypt provider credentials, restrict outbound URLs, audit retrieval/version IDs, track provider job IDs and costs without secrets, use idempotent requests and never blindly retry an ambiguous paid job.

Evaluation set: five fixed briefs, each rendered in selected styles; compare palette/logo/font adherence, readable safe zones, source accuracy, image quality, editability, voice pronunciation, subtitle timing, cost, latency and reviewer acceptance. Only consider a style LoRA/fine-tune later if approved examples and templates still fail a measurable criterion and sufficient rights-cleared training examples exist.

## Build order

1. Visual style/template library and exact brand assets; first three carousel templates + two reel storyboards, remaining styles cataloged with honest “not built” labels.
2. Canva connection and template create/edit/export loop.
3. ElevenLabs narration and captions; deterministic reel scene renderer.
4. Adobe Express editing; optional paid server APIs only after entitlement confirmation.
5. Optional metered image/video API adapters only after a measured quality/cost evaluation. No Runpod, rented GPU service or ComfyUI in this plan.

## Official references

- https://www.canva.dev/docs/apps/rest-apis/
- https://www.canva.dev/docs/apps/rest-apis/autofill-guide/
- https://developer.adobe.com/express/embed-sdk/
- https://developer.adobe.com/firefly-services/docs/guides/get-started
- https://elevenlabs.io/docs/overview/intro/
- https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps
- https://github.com/QwenLM/Qwen-Image-2.1
- https://kling.ai/document-api/quickStart/productIntroduction/overview (portal reachable; detailed API capabilities/pricing not verified in this review)
- https://docs.comfy.org/
- https://docs.comfy.org/development/comfyui-server/comms_routes
