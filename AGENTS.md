<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Frontend changes

Before changing `apps/web` or `apps/site` UI, read [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md). Use the workspace with Grove selected as the visual reference, including for the public site and demo. Preserve saved appearance choices and reduced-motion behavior.

## Commit messages

Before suggesting, writing, reviewing or amending a commit message (including squash titles), follow the [Noteesta commit skill](.agents/skills/noteesta-commits/SKILL.md). Use `type(scope): summary` and describe one outcome per subject. Each non-merge subject becomes one release-note entry.
