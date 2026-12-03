# Complete carousel generation and style profiles

User direction: implement the full Topic/reference → Generate carousel → complete designed draft → review workflow already proposed in chat; add Markdown style imports and adapt results to Maple. Continue the existing stack and budget/access protections. No additional approval loop for the already authorized implementation.

## Experience
One compact Generate carousel panel inside Carousel studio, available before manually saving a deck. Choose 2–10 slides (default6), generated illustrations (default2; 0–6 bounded by slide count), and an active style. Estimate the entire run; explicit Generate starts the paid job. It plans and writes all slides, generates the selected illustrations, composes varied Maple layouts, and presents a complete preview. Apply saves the finished draft; publishing and channel approval remain separate. Existing protected slides (locked or video) are preserved, and requests too small for them are rejected. Single-slide regeneration remains available.

Default six-slide carousel uses two illustrations and four typographic/editorial compositions. Existing conservative image reservation is $2 each, plus the model-specific text hold; reject above existing per-run/daily/monthly budgets before any provider call. Do not raise budgets or call paid providers during implementation verification.

## Design and style
Versioned default Maple Editorial profile: warm rose background, dark plum text, restrained rose accent, Maple logo/footer, strong typographic hierarchy, generous safe margins and six layout families: cover, split, editorial, quote, steps, closing. Copy is rendered as editable text, separate from generated illustrations. Exact layout selection can vary; header/body fit and contrast are validated. Avoid fictitious quotes or statistics; quote layout is visual emphasis unless there is real cited quotation evidence.

Owner Settings supports .md/SKILL.md upload/paste (16KiB UTF8), preview, explicit save/activation, tokens and up to three short good examples. No archive/package import, code execution, remote includes, tools, scripts or arbitrary CSS. Markdown remains untrusted style data under application instructions. Suspicious commands/credential/network instructions are flagged; owner preview is required. Warnings are not described as a complete semantic malware detector. Profiles apply to both text planning and image visual direction through portable prompt context, not native third-party skill installation. Profiles never expand RBAC, budgets or publishing rights.

Style learning initially means versioned guidance, approved example text/layout and existing editorial feedback. No custom model training or automatic mutation of style settings. Iterate on a fixed evaluation set and owner feedback before considering fine-tuning.

## Contracts
StyleProfile: {id,revision,name,markdown,active,tokens:{background,foreground,accent,font:'sans'|'serif',footer},examples:[{heading,body,visualPrompt,layout}]}. Built-in id maple-editorial, revision1. GET /studio/styles returns {styles}; owner POST /studio/styles/preview validates and returns preview+warnings; POST /studio/styles and PUT /studio/styles/:id require confirmed:true, and update also revision. resolveStudioStyle(req,projectId,id='maple-editorial') rechecks generation permission and active profile; immutable profile revisions retained.

Slide extends existing fields with optional layout:'cover'|'split'|'editorial'|'quote'|'steps'|'closing', accent hex, font:'sans'|'serif', footer<=60. Missing layout retains legacy rendering. Generated headings<=100/body<=280; layout fallback prevents overflow. Existing manual limits remain; renderer refuses unreadable overflow rather than silently clipping. Imported Figma edits preserve new design fields.

Existing estimate/jobs endpoints add kind:'carousel' and options:{slideCount:2..10,imageCount:0..6,styleId:string}. GET estimate uses slideCount,imageCount,styleId query params. Estimate returns existing fields plus stages/imageCount/slideCount. POST jobs accepts options. Job adds options, progress:{stage,completedImages,totalImages}, resultStyle:{id,revision,name}, optional quality:{checks:string[],warnings:string[]}. Result remains Slide[]; existing apply/list/cancel endpoints operate on full deck.

## Persistence and safety
One parent job, one receipt-first aggregate reservation for the whole estimated run. Sequential text then image calls; persist sent boundary and accumulated known cost. A crash or ambiguous provider response retains the hold and marks uncertain; never automatically repeat a potentially paid call. Definitely unsent failures release; known completed calls settle actual sum, including a known rejected call, and release unused reservation. Cancellation between stages stops new requests and reconciles known costs. Context checks include actor, permissions, sources, deck revision, settings, style revision and lock state. Generated assets are private and bound to the item. Current deck is unchanged until explicit Apply.

Existing queue admission/deduplication, backup write gate, restored-job quarantine and data retention continue. Backup evidence must include both style collections and all result assets. Long multistage jobs need a progress heartbeat so they are not recovered as stale while still working.

## Approach
Use constrained AI planning plus deterministic editable layouts and generated illustrations, extending the deployed studio. Full raster-only AI slides would make text/Figma editing unreliable; unrestricted model-authored HTML/CSS would weaken layout and safety guarantees. This implementation choice follows the approved editable, branded workflow.

## Acceptance
End-to-end mocked multi-slide success with existing locks/video preserved; no intermediate user action; combined budget rejection before spending; cancellation, crash/unknown charge, revocation/source/style changes and duplicate submission tests. Style owner access, malformed Markdown/unsupported fields/size limits, inactive revisions and malicious instruction containment. Varied rendering/export/Figma round trip, long copy/Unicode/contrast and mobile UI tests. One desktop/mobile visual batch, one fix batch and at most one confirmation. Deployment uses encrypted verified backup and rollback.
