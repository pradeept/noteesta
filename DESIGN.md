# Noteesta UI direction

**Use the workspace with Grove selected as the visual reference for Noteesta.** Keep its forest-green controls, pale green surfaces, Daybook typography and responsive spring motion. This direction supersedes the brown palette in the Daybook Mocha handoff. The original prototypes are historical references.

## Where to look

- Open the workspace, choose **Theme → Grove**, then compare the page, theme menu and reading preferences in light and dark mode. Check the sign-in screen in the same browser profile. The [workspace styles](apps/web/src/app/globals.css) and [local fonts](apps/web/src/app/daybook-fonts.ts) define the look.
- Grove uses the base `:root` and dark theme rules. Check the **computed** values, including the later shared defaults. `.palette-grove` only paints the menu swatch. The primary accent is `oklch(0.43 0.095 148)` in light mode and `oklch(0.74 0.09 148)` in dark mode.
- Use the same visual language in the workspace, authentication, landing page and public demo. Keep each app independently buildable, with matching app-local tokens and licensed fonts.

## What to preserve

| Element | Design rule |
| --- | --- |
| Color | Use `--bg`, `--panel`, `--ink` and `--line` for surfaces and structure. Use `--accent` with `--on-accent` for the main action and `--accent-soft` for supporting states. Keep success, warning and error states distinct, with text or icons. |
| Type and identity | Keep the circular italic **n** and lowercase wordmark. Use Fraunces for page and section titles, DM Sans for prose and controls, and Caveat sparingly for handwritten annotations. Preserve code fonts and reader text sizes. |
| Layout | Give notes the most space. Use quiet dividers, rounded controls, restrained shadows and one clear primary action per region. Keep marker strokes and paper details away from long reading passages. |
| Motion | Reuse the workspace `--spring` curve for press and release, menu slides, dialog settling and selection feedback. A bookmark can respond to focus; a flashcard can physically turn. Keep targets stable and never shift the reading column on hover, citation changes or autosave. |
| Accessibility | Keep visible keyboard focus, meaningful names for compact controls, and focus restoration after dialogs. Gate movement behind `prefers-reduced-motion: no-preference`; provide immediate, equally clear state changes otherwise. |

## Rollout and review

Grove is the intended fresh-profile default. At the PR 3 handoff, [appearance initialization](apps/web/src/lib/appearance.ts) still defaults to Mocha. When switching it, align the server fallback, pre-hydration script and tests. Preserve explicit Grove, Mocha, Fern, Clay and Ocean choices, `noteesta-theme` and `noteesta-reader-background`.

Apply this direction to the dashboard and settings (PR 4), reader and editor (PR 5), and practice materials (PR 6). Bring the landing page and public demo into alignment in PR 7. Until then, use the public pages for interaction references, not palette decisions.

For visual review, compare desktop and narrow mobile layouts, including 320px and 200% zoom. Check keyboard navigation, reduced motion, light and dark surfaces, and menus and dialogs rendered through portals. For appearance changes, also check a fresh profile, blocked storage, and a saved nondefault palette after reload and direct Pill navigation.
