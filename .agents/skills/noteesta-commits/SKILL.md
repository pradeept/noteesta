---
name: noteesta-commits
description: Use when suggesting, writing, reviewing or amending Noteesta commit messages, preparing a git commit, splitting a diff into commits, or drafting a squash title. Match the repository's release-note categories.
---

# Noteesta commit messages

1. Inspect `git status --short` and the relevant diff. For staged changes use
   `git diff --cached`. For the whole working tree also check `git diff` and
   read relevant untracked files. Respect any narrower scope the user gives.
2. Group changes by outcome. Keep supporting code, tests and docs together.
   Suggest separate subjects for independently useful changes, unless the user
   asks for a single message. A message request alone never authorizes a commit.
3. Write `type(scope): summary`. Pick a short lowercase scope that identifies
   the affected area, such as `web`, `site`, `api`, `release`, `docker` or
   `agents`. Omit the scope for a genuinely repository-wide change.
4. Start the summary with an imperative verb. Name the concrete effect, keep
   the subject near 72 characters where practical and omit the final period.
   Read the summary on its own: would a release reader understand what changed?
5. For every proposed or written commit, follow the subject with a blank line
   and a technical bullet list. Omit the body only for a title-only request.

## Write the technical body

- Use `- ` bullets. Aim for 4–5 on substantial changes. Use 1–3 when they
  cover the change fully. Expand to 6–7 only for a large, cohesive change
  with distinct details worth preserving. Never exceed 7 or pad the list.
- Give each bullet one concrete fact a future agent can use to trace or
  modify the implementation. Name relevant functions, configuration keys,
  data contracts or commands and explain their effect.
- Prioritize decisions and constraints: why a guard exists, how a failure
  is handled, what compatibility changes, or which edge case a test covers.
  Include only claims supported by the diff or verified context.
- Remove repeated summaries, file inventories, vague claims like “improve
  reliability” and generic test status. Keep a blank line between the last
  bullet and any footer.

## Choose the release section

The [release generator](../../../.github/scripts/release-notes.mjs) uses the
subject for the bullet and displays the scope in bold. Keep essential details
in the subject. Technical bullets stay in Git history.

| Prefix | Release section |
| --- | --- |
| `feat` | Features |
| `fix` | Bug Fixes |
| `perf` | Performance |
| `refactor` | Refactoring |
| `docs` | Documentation |
| `ci`, `build` | Build & CI |
| `test` | Tests |
| `chore(deps)` | Dependencies |
| `chore`, `style` | Maintenance |

Use `chore(deps)` exactly for dependency updates. Unrecognized types fall
under Other Changes. For an incompatible change, put `!` before the colon
and explain the migration in a `BREAKING CHANGE:` footer. Either marker routes
the subject to Breaking Changes; the footer itself stays in Git history.

## Examples

```text
ci(release): publish GitHub releases for stable tags on main

- Fetch full history so the workflow can resolve annotated and lightweight tags
- Reject tags whose commits fail the ancestry check against origin/main
- Group non-merge commits since the nearest reachable stable tag by type
- Check for an existing GitHub release so reruns preserve edited notes
```

```text
ci(docker): clarify build jobs and shorten the build timeout

- Include the runner label in each image and architecture job name
- Reduce the per-build timeout from 90 to 30 minutes
```

```text
feat(api)!: require a workspace ID when creating a Study Pill

- Validate workspaceId before queuing the creation task
- Pass the validated ID to the worker instead of resolving a default workspace

BREAKING CHANGE: Include workspaceId in the create request.
```
