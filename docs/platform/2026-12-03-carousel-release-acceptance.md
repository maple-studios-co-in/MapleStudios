# Complete carousel release acceptance — 3 December 2026

Application release b1d8922738502edb435338228f4c95dbfd0b370d on feature/complete-carousel-generation. Initial release4b2f2c9 followed by a compatibility fix for scheduled topic IDs in source retrieval. No changes to user credentials, budgets or publishing configuration.

Verified: backend suite75files/739tests;70focusedtests after review fixes;18renderer/draft/Figma checks; additional37carousel/legacy-job and37source-import checks after the live compatibility regression (22carousel tests now). Frontend production build, VPS candidate build, backend build/typechecks and scoped ESLint passed. Independent reviewer confirmed final blocker fixes. Existing unrelated artifacts/ preserved.

Both deployments used guarded encrypted database/media-manifest backups; AES-GCM authentication and gzip decoding succeeded. Latest backup pre-carousel-b1d89227 authenticated, archive8,978,327encrypted bytes and9,479,199decoded bytes; schema6manifest2,453encrypted bytes. Rollback builds retained.

Live read-only acceptance: web/API ready, employee edit/handoff versus approval/publish boundaries preserved, Maple logo loads, active style available, configured image connector enabled. Default6slides/2images estimate $4.080828 conservative reservation below existing$5cap. No studio jobs created and no paid provider calls. An approved existing creative correctly rejected replacement generation; an unapproved scheduled topic passed after compatibility fix.

Browser acceptance: owner Content→Production→Carousel studio shows full-flow options and working estimate before first deck save; desktop and390×844mobile panels readable without horizontal content overflow; viewport reset. Settings shows Carousel styles, Markdown import, tokens/examples and active Maple Editorial profile. No production data edited during browser verification. Actual paid aesthetic generation and live Figma editing remain user-run pilot checks.

The subsequently supplied style book/playbook inform a proposed connector/style-template expansion; those reference-specific templates and Canva/Adobe/ElevenLabs/Qwen/Kling/ComfyUI integrations are not part of this deployment.
