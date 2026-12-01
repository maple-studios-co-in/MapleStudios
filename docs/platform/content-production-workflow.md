# Maple Studios content production

Updated: 1 December 2026.

## Live foundation

Maple Studios Marketing is an internal project (`6b0edcdd63642319d8242c9b`).
Aditya is its lead. Its status is Planned with no invented completion date;
content planning is usable in this state. No employee access was expanded.

Text planning and review are enabled. Private uploads remain disabled pending
encrypted off-server media recovery verification. Automatic publishing is not
connected to this editorial workspace.

The channel editor now has a separate Script / slide copy field, up to 20,000
characters. It supports narration and shot directions for reels, ordered slide
copy for carousels, and frame copy for stories. Captions remain separate. Scripts
are saved with revision checks and frozen into submissions and published history.
Changing the script invalidates that channel's current approval. Older records
without a script remain readable and submit an empty script.

## Requested end-to-end workflow

1. Collect a daily batch of content ideas into this project's idea inbox.
2. Aditya selects or rejects ideas and chooses channels/formats.
3. Generate production drafts only for selected ideas.
4. Assign a designer or editor, who edits the draft and creates the assets.
5. Submit the final script, caption and ordered media together for review.
6. Aditya requests changes or approves that exact version for publication.
7. Publish immediately or at the approved time using the selected brand account.
8. Record provider-confirmed publication status, URL and failures.

Idea selection and final creative approval are distinct decisions. The existing
editable Ready status is not sufficient as an audited idea-approval event. The
existing manual publication record is not a provider publishing job.

## Recommended automation architecture (not implemented yet)

Use a scheduled server worker with a configurable OpenAI or Anthropic adapter.
The application remains the authoritative store for ideas, assignments, scripts,
approval versions and publication jobs. An external ChatGPT/Claude workflow may
also supply ideas through the same import boundary. Google Drive is an optional
input/export integration rather than the source of approval state.

- Validate structured generation results before saving. Model output has no
  authority to approve, assign access or publish content.
- Store generation jobs durably, with request IDs, project scope, bounded retries,
  timeout, usage limits, source references and generation provenance.
- Prevent duplicate daily imports with source-run and source-item identifiers.
- Selecting an idea records actor/time and queues a draft-generation job once.
- Regeneration creates a proposed revision; it must not silently overwrite an
  editor's changes or a submitted/approved version.
- Configuration needs provider/model, secret reference, editorial brief, daily
  schedule, batch size, supported channels/formats and a usage budget. Do not
  activate paid recurring calls until those are supplied/confirmed.
- Keys stay on the server and are never returned to the browser or stored in
  project notes, scripts, Drive documents or the repository.
- If news research is required, use a verified retrieval source and retain its
  links/timestamps; a model-generated citation alone is not verification.

## Formats and production media

The next extension should make format explicit per channel variant, allowing
one topic to become an Instagram reel and a LinkedIn carousel independently.

| Format | Production draft | Final review media |
| --- | --- | --- |
| Reel/video | Hook, narration, scenes, on-screen text, CTA | Final video, optional cover |
| Carousel | Ordered slide copy and design instructions | Ordered images |
| Story | Ordered frame copy and directions | Ordered image/video frames |
| Image/text post | Body copy and creative brief | Required assets for the channel |

Private reference assets and final publication assets need distinct roles.
Format-specific validation must check actual media before submission/publication.
The current 25 MiB per-file limit needs a deliberate storage/upload decision for
larger edited reels; increasing it alone is not a complete upload solution.

## Publishing requirements

- Complete private media backup/recovery before enabling uploads.
- Connect and explicitly select the destination account for this project/channel.
- Verify each platform's supported formats and permissions; the current Instagram
  adapter only publishes one image and does not implement reels/carousels/stories.
- Queue the approved immutable version, never the latest mutable working draft.
- Block/cancel a queued job if the associated approval is invalidated.
- Use idempotency, provider processing checks and bounded retries to avoid
  duplicate posts. Uncertain provider results must be reconciled before retry.
- Record Scheduled/Publishing/Published/Failed based on actual jobs and provider
  results. Preserve existing manually recorded publications as manual evidence.
- Never transmit a private review URL as though it were a public media URL;
  implement the provider's upload or controlled media-delivery path deliberately.

## Implementation order

1. Internal marketing project and dedicated script field (this delivery).
2. Idea selection, generation queue, provider settings and structured drafts.
3. Media recovery, final-asset roles and format-aware uploads/review.
4. Account-bound Instagram publishing and scheduling, then other formats/platforms.
5. Optional Drive import/export and performance reporting.

Provider references: [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs),
[Claude structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs).

## 1 December 2026 automation delivery

The user chose ten topics at 09:00 Asia/Kolkata, with the proposed USD 10 monthly
API cap retained. Claude is configured first; the UI also offers OpenAI once a
server key is supplied. Both adapters are restricted to the Marketing project.
Official publisher and technology-news feeds supply dated evidence (72-hour
window). The generator may return fewer than ten distinct suitable stories.
Daily jobs are idempotent by project/day; managers can explicitly retry failures.
Unknown API charges keep a conservative reservation. Model drafts never approve
content. A selected platform/format creates a separate content item and maker
task, so different formats can have independent assignments and approvals.

Aditya Thakur is the requested content manager; Aditya Agrawal retains owner
access. A pending individual member account can have lead membership in this
project, but cannot sign in until completing the invitation. Content management
does not grant organization administration or payroll access. Access onboarding
can leave contract start unknown; payroll requires that date to be confirmed.

The supplied Google Doc is retained as an unapproved reference topic/draft, not a
live Drive sync. Future daily batches come from the server worker. Its factual
claims remain subject to human verification.

### Local media decision

The user explicitly selected the existing server for media and backups and will
provide Cloudflare R2 later. This supersedes the earlier off-server prerequisite
for this deployment. Local encrypted backup and isolated media restore must pass
before setting CONTENT_MEDIA_BACKUP_MODE=local,
CONTENT_MEDIA_LOCAL_RECOVERY_VERIFIED=true and CONTENT_PRIVATE_UPLOADS_ENABLED=true.
CONTENT_MEDIA_RECOVERY_VERIFIED remains false: off-server recovery is not claimed.
Assets remain private, project-authorized GridFS files, limited to 25 MiB each and
the configured storage quota. Local backup archives and manifests use streaming
AES-256-GCM and a separate server-owned key. R2 transfer and recovery remain pending.

For assigned production items, submission checks final media against the chosen
format and requires the script. Task status and assignment follow the content
item. Review approval is still bound to the immutable submission version. A planned
publishing time is not a provider job. No social app credentials or connected
accounts existed at this delivery: automatic account-bound publishing is still
pending, including provider-specific reels/carousel/story adapters.
