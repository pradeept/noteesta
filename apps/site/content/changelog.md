# Changelog

## Unreleased

### Added

- An [About page](/about) with the story behind Noteesta, contributor profiles, and ways to get involved.
- Create multiple-choice quizzes from saved note headings, resume an attempt, and reset a completed quiz to practise the same questions again.
- The public sample now includes preset questions in **Ask this Pill**, with answers linked to the sample sources.

- Public multi-platform Docker Hub images published after PRs merge into main, with commit and latest tags.
- Public website sources with linked-page selection, saved text for regeneration, website citation links, and visible skipped-page reasons.
- Add YouTube videos to Study Pills by pasting a video link.
- Product-focused social preview images and structured data for search engines.
- A music-only product film showing the interactive Study Pill sample.

### Changed

- The changelog now opens on its own page so reading release notes no longer shifts the landing page content.
- The Wikipedia fact card now appears in the main Study Pill processing panel, below the title and progress indicator, instead of the library sidebar.
- Docker Compose pulls the latest frontend and API images from Docker Hub. The worker uses the API image.
- The workspace model selector automatically saves your default model to the database for future sessions.
- The website and search descriptions now position Noteesta as an open-source alternative to Turbo AI and Google NotebookLM.
- Link previews use the current product message instead of the original sisters illustration.
- The website, interactive sample, sign-in screens, and workspace now share the Grove palette and Daybook typography. Existing palette and reading preferences are preserved.
- The dashboard now includes search. The reader highlights the current section and keeps source references close to the notes.
- Flashcards support arrow-key navigation. True-or-false practice and sample quizzes keep answers as you move between questions. Card flips and other animations respect reduced motion.

## 2026-11-15

### Added

- An interactive photosynthesis sample with simulated uploads, material selection, source-linked chapters, visuals, practice, and a 3D chloroplast. No account is needed to explore it.

## 2026-11-14

### Added

- In-place rich-text note editing with formatting and highlighting.
- Autosave and version history, including previews and restoration of earlier notes.
- Formatting controls that adapt to smaller screens.

## 2026-11-12

### Added

- Bring your own key (BYOK) for OpenAI, Anthropic, Google Gemini, Hugging Face Inference Providers, DeepSeek, and Z.ai, alongside local Ollama generation.
- Personal provider keys in Settings, encrypted at rest and never returned in full.
- An account-wide default generation model with per-Pill model choices.

Ollama still supplies the embedding model for source search with every generation provider. See the [setup guide](https://github.com/pradeept/noteesta#local-setup) for configuration.

## 2026-11-08

### Added

- Email and password authentication, Google sign-in, and email verification.
- Private workspaces with account-scoped Study Pills, collections, and source files.
- Password recovery and rotating sessions. See the [authentication guide](https://github.com/pradeept/noteesta/blob/main/docs/authentication.md) for setup.
