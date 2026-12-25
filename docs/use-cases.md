# Noteesta interaction diagrams

[Browse all rendered diagrams](diagrams.html) · [System architecture](system-architecture.md)

The text below describes current behavior. The SVGs and editable Mermaid sources are original design artifacts: they also include proposed behavior such as library-file reuse, immutable source snapshots, exact-page source opening, and stored export downloads. See the [backend guide](backend.md) for the current API contract.

## 1. Create a Study Pill and select sources

A student can combine uploaded files, a YouTube video, and [public website pages](website-sources.md) in one Study Pill. They then select a generation model and choose study materials. Existing library files cannot yet be selected for a new Pill. The API stores the sources/settings and returns a queued Pill with HTTP 202.

![Create a Study Pill and select sources](diagrams/01-create-study-pill.svg)

[Editable Mermaid source](diagrams/01-create-study-pill.mmd)

- **YouTube videos** can be added with a watch or share link. YouTube Shorts are unsupported.
- **Validation fails:** Keep valid selections. Explain the affected file or URL and let the student correct it.

## 2. Generate notes and optional study materials

Noteesta builds notes and optional study materials from the Pill’s selected sources. Video references in the notes can include timestamps. For details shown only on screen, attach slides or screenshots alongside the video.

![Generate notes and optional study materials](diagrams/02-generate-materials.svg)

[Editable Mermaid source](diagrams/02-generate-materials.mmd)

- **Indexing:** Embed the collected chunks after source analysis and before note synthesis. This runs sequentially with generation.
- **Failure / retry:** Persist stage and error. Retry transient failures with bounded attempts; avoid duplicate artifacts.

## 3. Read notes, inspect a visual, and follow evidence

Use the section list to jump through the notes. The current section is highlighted as you read. Open a citation to check the source, then press Escape to return to the reference.

**Theme** changes the workspace palette. Grove is the default; Mocha, Fern, Clay, and Ocean are also available. In a Pill, open **Reading settings** to adjust text size, choose **Canvas**, **Warm paper**, or **Soft mist**, and switch between light and dark mode. The page background is independent of the palette.

![Read notes, inspect a visual, and follow evidence](diagrams/03-read-and-preview.svg)

[Editable Mermaid source](diagrams/03-read-and-preview.mmd)

- **Accessibility:** Trap focus in the modal. Respect text resizing, reduced motion, and readable contrast.
- **Visual generation failure:** The worker can complete the notes without a visual. Regenerating the Pill retries generation.
- **Citations:** Show the saved source excerpt and locator. Opening an original at an exact page or timestamp remains planned; original downloads are available through the source library.

## 4. Select and use optional study materials

Choose flashcards, true-or-false questions, a roadmap, or interactive 3D when creating a Pill. Multiple-choice quizzes are available separately once the notes are ready.

![Select and use optional study materials](diagrams/04-optional-materials.svg)

[Editable Mermaid source](diagrams/04-optional-materials.mmd)

- **Flashcards:** Focus the card and press Space to flip it. Use the left and right arrow keys to move through the deck.
- **True or false:** Answer a question to see its explanation and available sources. Move back and forth to review answers within the activity.
- **Quizzes:** Choose the whole note or specific headings, then set the question count and difficulty. Open **Saved quizzes** to resume an attempt. After completing a quiz, **Reset progress** clears the score and answers but keeps the same questions.
- **Roadmap:** Follow the steps in order or open a step’s linked section directly.
- **3D:** Ready scenes load through the owner-scoped `/api/v1/pills/{pill_id}/three-d` route. Unsuitable sources or a generation failure can leave 3D unavailable while the other materials remain usable.

## 5. Export a portable study pack

FastAPI builds the ready Pill's ZIP during the export request. It contains a single `notes.md` with notes and available practice materials, plus PNGs in `assets/` referenced by relative paths. The response streams the ZIP directly; no stored archive or separate short-lived archive URL is created.

![Export a portable study pack](diagrams/05-export-markdown.svg)

[Editable Mermaid source](diagrams/05-export-markdown.mmd)

- **Source originals:** Original recordings and documents are excluded; exported citations retain readable references.
- **3D:** Interactive scene code is excluded from ZIP export.
- **Export error:** Keep generated material intact and offer retry. Never mark a partial archive complete.

## 6. Ask about the current Study Pill

Targeted retrieval is for questions about the selected Pill, distinct from full-source note generation.

In the [public sample](https://noteesta.com/app), **Ask this Pill** offers preset questions and cited answers from bundled materials. It does not send questions to a model. Sample progress lasts only for the current visit.

FastAPI embeds the question with Ollama, applies user/Pill filters inside Atlas Vector Search, and asks the generation provider/model saved on the Pill to answer from the retrieved passages. A response without sufficient evidence reports that limitation.

![Ask about the current Study Pill](diagrams/06-grounded-chat.svg)

[Editable Mermaid source](diagrams/06-grounded-chat.mmd)

- **Isolation:** Never run an unfiltered search and rely on the model to remove unrelated subjects or private material.
- **External web:** No image search or external web knowledge is required for this iteration.

## 7. Organize Pills and manage originals

Collections group the current user's Pills. Metadata updates validate collection ownership; bulk moves and collection deletion use the same stored membership field. Deleting a collection clears membership without deleting its Pills.

The source library lists files and YouTube links attached to Pills. Students can download an available file or delete its stored original while retaining generated notes. Deleted originals cannot be downloaded and may prevent regeneration. YouTube entries remain links and cannot be deleted as stored files.

