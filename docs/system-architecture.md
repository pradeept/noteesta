# Noteesta system architecture

This page describes the current implementation. See the [backend guide](backend.md) for the domain layout and API routes, and the [root README](../README.md) for setup. The [original architecture diagram](diagrams/system-architecture.svg) and its [Mermaid source](diagrams/system-architecture.mmd) preserve the early proposal; differences are listed below.

## Responsibilities

| Component | Responsibility |
| --- | --- |
| Next.js | Public landing page and read-only example; authenticated workspace with Pill creation, collections, source library, reading, practice, progress polling, chat, and export |
| FastAPI | Validate input, authenticate users, manage rotating JWT sessions, scope data access by verified user ID, store uploads, queue generation, expose artifacts, answer chat, and build exports |
| Redis | Celery broker/result backend and auth rate limiting; the task payload contains the Pill ID |
| Celery | Extract sources, analyze every chunk, index embeddings, synthesize notes and selected extras, render PNG visuals, and optionally generate 3D artifacts |
| MongoDB + Atlas Vector Search | Users, sessions, OAuth/email transactions, collections, Pill metadata/settings/progress/artifacts, source chunks and embeddings, and separate 3D scene documents |
| S3-compatible object storage | Original uploads, canonical extracted JSON, and generated PNG visuals; local Compose uses SeaweedFS |
| Docling | Parse documents/images with OCR and retain canonical JSON; extracted Markdown sections supply generation text |
| faster-whisper | Transcribe uploaded audio/video with the configured Whisper model, default `small`, retaining timestamps |
| Generation adapters | Use the saved per-Pill choice for chunk analysis, notes, selected practice materials, visual specifications, and grounded chat |
| Ollama embeddings | Use `OLLAMA_EMBEDDING_MODEL`, default `nomic-embed-text`, for source indexing and chat queries regardless of generation provider |
| Interactive 3D | Use the Pill’s resolved provider/model for both a cited spatial brief and bounded Three.js scene code |

The generation catalog includes curated Ollama, OpenAI, Anthropic, Gemini, Hugging Face, DeepSeek and Z.ai/GLM presets, including current flagship options. `/api/v1/models` is personalized by account. Keys are encrypted in `provider_credentials`; account defaults live in `ai_settings`. API and workers share a persistent `PROVIDER_KEYS_ENCRYPTION_KEY`. No keys enter task payloads or Pill documents. Missing personal keys resolve to Ollama; provider failures remain explicit. Each generated Pill records `effectiveGeneration` separately from its requested `generation`.

## Frontend data

TanStack Query owns workspace server data with user-scoped keys, targeted mutation invalidation, cancellation, and visibility-aware progress polling. Access tokens stay in memory, refresh cookies are HttpOnly, and private caches clear on logout/account changes. Sonner provides success, error, and warning feedback; local UI state stays in React.

## Processing sequence

1. FastAPI validates multipart creation fields, the selected generation option, upload sizes, the optional YouTube URL, and website URLs. Website page discovery is a separate workspace-scoped endpoint used by the inline page picker. Creation uploads original files, saves the Pill with its selected sources, settings, and model selection, and queues `process_pill_task` with the Pill ID. The response is HTTP 202.
2. The worker loads that Pill and extracts its sources, including supported files, YouTube videos, and public HTML pages. Canonical extraction JSON is stored in object storage. Website imports use HTTPX with public-address connection pinning and local Trafilatura extraction; successful website snapshots are reused on regeneration. Website fetch/extraction failures are recorded per source and skipped if other sources remain readable.
3. Every extracted text chunk is analyzed with its source ID, name, and locator. This runs sequentially. The pipeline retains the complete set of analyses for synthesis.
4. Chunks are embedded and indexed in MongoDB before note synthesis. The vector prefilters use `user_id` and `pill_id`. Full-source synthesis uses all chunk analyses rather than a top-k retrieval result.
5. The selected provider synthesizes cited notes and then any selected flashcards, true-or-false questions, and roadmap items.
6. The worker attempts a structured visual specification and renders it to PNG using application code. If selected, interactive 3D uses the same resolved provider for its spatial brief and scene code. Visual or 3D failure can leave the rest of the Pill usable.
7. The final structured artifact, source status, progress, and processing duration are saved on the Pill in MongoDB. Scene code and the cited 3D handoff live in `pill_three_d`; PNGs stay in object storage. The browser polls the Pill route and fetches scene code when needed.

## On-demand quizzes

The workspace loads topics from the current saved note revision. Creating a quiz queues a separate generation task with the selected topics, question count, and difficulty. If the notes have changed since the topics were loaded, the API returns 409 so the learner can review the new outline. MongoDB stores questions and attempt progress in `pill_quizzes`. A completed attempt can be reset without regenerating questions. The public sample uses bundled questions and keeps answers in React state.

## Chat and export

Chat runs in FastAPI. It embeds the question, retrieves chunks using user/Pill filters, and calls the Pill's saved generation provider. Responses include citations validated against the retrieved passages; insufficient evidence produces an explicit limitation.

Export also runs in FastAPI. It builds a ZIP in memory containing one `notes.md` file with notes and available practice materials, plus `assets/` PNGs. Markdown uses relative image links and readable source references. ZIP files and generated Markdown are not persisted in object storage, and exports exclude original uploads and interactive 3D code.

## Job behavior

Pills track queued, processing, ready, and failed states with progress, stage, error, and elapsed processing duration. Celery retries configured transient database, HTTP transport, storage, connection, and timeout failures up to twice, with backoff and jitter. Manual retry/regeneration accepts failed or ready Pills and preserves the saved source list, settings, and generation selection.

Each worker task runs its asynchronous database work on one event loop and closes that task's MongoDB client before the loop ends. Reprocessing replaces indexed chunks and writes artifacts under stable Pill/source keys; the implementation does not maintain immutable, versioned job snapshots.

## Current boundaries and original design differences

- Email/password and Google authenticate verified accounts. FastAPI validates access JWTs against active MongoDB sessions; refresh JWTs rotate in HttpOnly cookies. See the [authentication guide](authentication.md).
- The library lists attached sources and supports original-file download/deletion. Selecting an existing library file for a new Pill is not implemented.
- Video processing currently covers the audio transcript. Frame sampling and visual slide analysis remain planned.
- YouTube videos can be added via watch or share links. YouTube Shorts are unsupported.
- Public HTML website pages can be selected from direct same-host links and combined with other sources. Browser rendering and authenticated page imports are unsupported. See [website sources](website-sources.md).
- Canonical extraction JSON, original files, and PNGs are in object storage. Generated structured notes are in MongoDB; ZIP export is built during the HTTP request.
- Embedding/indexing is sequential with source analysis and synthesis, rather than a parallel background branch.
- Source locators include media timestamps and Docling-derived section labels. Citations show saved excerpts; opening every original at an exact page or timestamp is not implemented.
- MongoDB Vector Search is an Atlas deployment prerequisite. The README documents the default 768-dimensional embedding index; hardware, concurrency sizing, and production storage deployment remain deployment decisions.

The HTML prototypes and original diagram gallery remain design artifacts. Their proposed flows include capabilities beyond this implementation.


## Personal provider settings

`/settings` is an authenticated workspace route. It manages keys, small structured connection tests, and an account-wide default for new Pills. A workspace selection overrides the default for a new Pill; changing defaults does not change existing Pills. Generation, chat and both stages of optional 3D use the account credential resolver. Stored credentials are resolved once per operation, so changes apply to subsequent requests. Embeddings and vector indexes remain unchanged.
