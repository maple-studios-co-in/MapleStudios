# Instagram publishing contract

Verified against Meta documentation on 2026-12-02. The publisher uses Facebook Login and `graph.facebook.com/v27.0`, matching the current endpoint examples. It requires the linked professional Instagram account and the existing publishing permissions. Stories require a business account; creator accounts must use feed posts or reels.

- Explicit `format`: `image`, `reel`, `carousel`, or `story`.
- `mediaTypes` parallels `mediaUrls`; defaults are video for reels and image otherwise. Supply video types for carousel videos and video stories.
- Carousels accept 2–20 ordered images/videos. Video children use `VIDEO`, never `REELS`. Only the parent has a caption and is published.
- Stories omit captions. Media must be remotely accessible to Meta. Images must be JPEG; the provider enforces detailed media specifications.
- Legacy calls without a format retain the original first-image publishing behavior.

Explicit formats check readiness before publication. Each container batch polls at most five times, one minute apart. Carousel children are checked together before creating and checking their parent. No publish request is retried within the publisher.

The queue must durably claim each attempt. `onPublishAttempt(containerId)` must persist the final container ID and dispatch phase before resolving. A checkpoint failure prevents dispatch. A lost response, server error, or success without a media ID produces `PublishError("uncertain")`; the queue must require reconciliation and must not automatically retry. Process interruption after the checkpoint must be treated the same way. A permalink failure after a confirmed media ID remains a success.

Sources:

- [Meta content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing): supported formats, carousel maximum, public media, polling guidance.
- [Meta media endpoint](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media): current version examples, payload parameters and media specifications.
- [Meta container reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-container): processing status values.
- [Meta error handling](https://developers.facebook.com/docs/graph-api/guides/error-handling/): expired tokens and missing permissions.
- [Meta's Instagram Postman collection](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api): Facebook Login account limitations, including business-only Stories.
