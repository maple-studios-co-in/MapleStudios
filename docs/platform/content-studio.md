# Content studio

## Team workflow

In Content → Topics → **Add topic**, choose **Upload document** or **Paste URL**. The importer accepts a PDF, DOCX, TXT/Markdown file (10 MiB maximum) or a public HTTPS page/PDF. Specify ownership, allowed use and purpose, review the extracted text, then explicitly share it with the project as a topic. Scanned PDFs need a text version; OCR and malware scanning are not included. Original documents are discarded after bounded extraction; extracted sections remain private until confirmation. New topics can hold up to ten private visual references, uploaded before production starts.

Open a production creative and choose **Carousel studio**. Save 2–10 editable image/video slides, reorder them, edit copy and colors, and lock completed slides. The last ten saved versions can be previewed and restored as a draft; Save makes that restoration current. Video is represented by a poster in the slide editor, not edited or transcoded.

With generation permission, estimate a storyboard or illustration, explicitly generate, inspect the preview and apply it. AI never approves or publishes content. Storyboard generation uses the configured text route, including Claude when selected; image generation uses the owner-configured OpenAI adapter. Manual deck editing works under existing project permissions; source imports and generation initially remain confined to the Marketing project.

Export JPEG/PNG artwork or a Figma manifest. To use Figma, download `/downloads/maple-content-figma.zip`, follow its README to install a local development plugin and import the manifest. Return the supported text/colors through the plugin. This is an explicit file handoff, not a connected Figma account or arbitrary design synchronization. Video exports are poster artwork only. The plugin does not fetch remote images; embedded supported imagery is optional.

Use **Attach to review** for rendered image slides. It uploads JPEG artwork without submitting, approving or publishing it. MP4 slides must use their existing media. Instagram carousels accept 2–10 JPEG/MP4 attachments; a single MP4 belongs in Reel. Other channels retain their existing image-carousel rules. Changing format preserves uploaded attachments.

## Owner controls

Settings → Carousel image generation contains the masked OpenAI key field and image enable/model controls. Keys are encrypted at rest and never returned to the browser. Image generation defaults off. An owner must add a valid key and enable the adapter. Existing project generation, per-run, daily and monthly caps still apply. The image reservation is deliberately conservative: $0.30 per request at the default size and quality (lowered from $2 on 4 December 2026). The default request is one 1024x1024 low-quality image; the hold covers the largest allowed prompt ($0.08 at $5 per million text input tokens) plus 7,333 image output tokens at $30 per million, which is more than the previous model's published high-quality price at this size ($0.211). OpenAI publishes no per-image token count for GPT-Image-2.5, so this is a bound chosen from the published rates, not a quoted price. From the engine work of 6 December 2026 (not yet released) a run may instead choose a portrait image and medium or high quality, each with its own larger hold, and may send up to three approved reference images at $0.08 each; the table and what was read are in `complete-carousel-generation.md`. The most illustrations per run rises from six to ten with it, so the largest image hold one run can ask for becomes $9.80 (ten portrait, high-quality images with three references each) against the default $5 per-run cap; the estimate refuses such a run unless an owner raises the cap. Estimates and generated results not yet applied at the release have to be made again. See "What changes when the engine work is released" in that document. Settlement records actual reported token usage, whatever the hold. Failed or ambiguous provider responses do not automatically retry.

## Permission and reliability boundaries

Jobs are actor-bound and recheck account, project, content, generation, source visibility, settings and revisions before calling a provider and before applying a result. Retrieved source text is quoted as untrusted data. Supplied citations must match available source-section IDs; this does not prove factual correctness, which remains part of editorial review.

Durable call receipts precede budget holds. Same-context active requests deduplicate; at most two distinct jobs per actor can be admitted. Unsent holds can recover; potentially sent calls retain their hold for reconciliation. Results from changed or revoked contexts are withheld. No paid provider calls were used during implementation verification.

Backup manifest schema 5 includes source/studio records. Recovery protects current, historical and generated media, counts extracted text in quota and validates relationships. Offline reconciliation requires an explicit stop-writers confirmation, fences writes and marks restored queued/running/generated jobs uncertain. Never restart restored jobs blindly.

## Deliberate limits and follow-up

This is bounded authorized source retrieval and a constrained generation workflow. It is not yet the general Maple AI assistant, organization-wide semantic search, a provider marketplace or a complete evaluation/observability service. Jobs expose status, cost where permitted and duration; structured regression tests cover important boundaries. External social accounts, publishing readiness and provider availability remain separate from editor readiness.

A dependency audit after compatible patch upgrades leaves one existing high-severity Zod advisory requiring a major-version migration. Request and extraction limits are enforced, but this is not claimed as a complete remediation. Schedule that migration with the schema/API compatibility suite; do not apply an untested forced major upgrade during deployment.
