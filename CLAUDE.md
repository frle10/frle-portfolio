# CLAUDE.md

Personal portfolio site for Ivan Skorupan. Static Astro site, no UI framework integrations, no
server runtime. Forked from the official `astro portfolio` starter template and customized.

## Commands

```sh
corepack enable      # once per machine; installs the pnpm pinned by packageManager
pnpm install         # install deps
pnpm dev             # dev server at http://localhost:4321
pnpm build           # static build to ./dist/
pnpm preview         # serve ./dist/ locally
pnpm test            # Playwright tests; builds first, serves on port 4322
pnpm exec astro check         # type-check (no script for this yet)
pnpm exec prettier --write .  # format (no script for this yet)
```

There is no linter. Three gates run in [.github/workflows/ci.yml](.github/workflows/ci.yml) on every
PR and on `main`, and all must pass before merging: `astro check` (keep it at 0 errors / 0 warnings /
0 hints), `prettier --check .`, and the Playwright suite in [tests/](tests/).

The tests cover page loads, internal links, theme, navigation and the mobile menu, in Chromium only,
against the production build. They check behaviour, not appearance. New Markdown projects are picked
up automatically; a new static route must be added to `pagePaths` in
[tests/fixtures.ts](tests/fixtures.ts), and the sitemap test fails until it is. External links are
deliberately not tested. New machines need `pnpm exec playwright install chromium` once.

Verified working: `pnpm build` produces 9 pages in ~1s cold (sharp processing ~7 images; warm
builds reuse the `node_modules/.astro` image cache) for a 2.5MB `dist/`; `pnpm dev` serves `/`,
`/work/`, and `/work/<slug>/` with 200s. Requires Node >=22.23.4 (Astro 7 engine constraint).

## Architecture

Astro 7, `output: 'static'` (the default). [astro.config.mjs](astro.config.mjs) sets `site` and
one integration, `@astrojs/sitemap`.
Every page is prerendered at build time. No client-side framework; interactivity is a handful of
vanilla-TS custom elements defined inline in `.astro` `<script>` blocks.

Astro 7 specifics that constrain how you write markup here:

- **Rust compiler.** Invalid HTML is no longer auto-corrected and unclosed tags are errors. Never
  nest block elements inside `<p>`. Self-closing non-void elements (`<h2 set:html={x} />`) are
  fine.
- **`compressHTML: 'jsx'`** (the default). Whitespace spanning a newline between inline elements
  is dropped, JSX-style. Where a space is load-bearing and the container is not `flex` + `gap`,
  write it explicitly as `{' '}` — see [Footer.astro](src/components/Footer.astro). Same-line
  spaces survive.
- **Sätteri** is the Markdown pipeline, not remark/rehype. Applies GFM + SmartyPants natively. To
  use remark/rehype plugins you would have to install `@astrojs/markdown-remark` and set
  `markdown.processor` to `unified()`.

### Routing

| Route           | File                                                                 |
| --------------- | -------------------------------------------------------------------- |
| `/`             | [src/pages/index.astro](src/pages/index.astro)                       |
| `/work/`        | [src/pages/work.astro](src/pages/work.astro)                         |
| `/work/<slug>/` | [src/pages/work/[...slug].astro](src/pages/work/%5B...slug%5D.astro) |
| `/about/`       | [src/pages/about.astro](src/pages/about.astro)                       |
| 404             | [src/pages/404.astro](src/pages/404.astro)                           |

### Content

Projects live as Markdown in [src/content/work/](src/content/work/), loaded by the `work`
collection defined in [src/content.config.ts](src/content.config.ts) via the `glob` loader. The
Zod schema is strict — adding a project means matching it exactly:

```
title, publishDate (coerced Date), img, description, tags[], role, client, year
img_alt?, liveUrl?, repoUrl?
```

`img` uses the schema's function form (`schema: ({ image }) => …`), so it is an **`ImageMetadata`
object**, not a string, and the frontmatter value is a path relative to the entry file
(`../../assets/instrugo.webp`). A bad path is a build error, not a 404. Project ordering everywhere
is `publishDate` descending; the homepage slices the first 5.

### Images

Content images, `portrait.webp` and `at-work.jpg` live in [src/assets/](src/assets/) and go through
`astro:assets` — `<Image>` with explicit `widths`/`sizes`, emitting `.webp` srcsets into
`dist/_astro/`. Intrinsic dimensions come from the file, so never hand-write `width`/`height`
(the old hardcoded values on `at-work.jpg` and `portrait.png` were both wrong and caused CLS).

**Sources are pre-sized, and that is load-bearing.** The largest width any `<Image>` requests is
1280, so sources cap at 1600 and are stored as quality-90 webp; `src/assets/` is 840KB total.
They used to be 2816×1536 PNGs at 12MB. Keep new images to that budget — a 3MB source costs more
than deploy weight, because of this:

Astro emits every imported image's original into `dist/_astro/` next to its derivatives, and
prunes the unreferenced ones — except the prune never fires for content-collection images. The
content runtime rehydrates `data.img` by traversing the entry with `neotraverse`, which walks into
the `ImageMetadata` proxy, and any property read is exactly what marks an original as referenced
([astro#11887](https://github.com/withastro/astro/issues/11887), open since 2024). So every source
ships whole, unreferenced, forever. At 840KB of sources that is 831KB of dead weight in a 2.5MB
`dist/` — ignorable. At 12MB it was most of the build. Do not "fix" it with a post-build pruning
script; that trades a silent-deletion hazard for bytes nobody downloads.

**`public/assets/backgrounds/` deliberately stays in `public/`.** Those are consumed from CSS
custom properties inside a `background` shorthand with blend modes in `BaseLayout` — Astro cannot
srcset them, and the `/assets/*` cache header in [netlify.toml](netlify.toml) exists for them.

### Layout chain

`BaseLayout` → `MainHead` (head tags, fonts, blocking theme script) + `Nav` + `<slot />` +
`Footer`. `BaseLayout` also owns the whole layered-background system: CSS custom properties for
light/dark background images at 800w/1440w breakpoints, composited in a single `background`
shorthand on `.backgrounds` with `background-blend-mode`. Below-the-fold backgrounds are lazy-loaded
by gating them behind a `:root.loaded` class added on `window.load` (and carried onto the incoming
document in `astro:before-swap`, since `load` never fires again after a soft navigation).

### Theming

Dark mode is a `theme-dark` class on `<html>`. `localStorage.theme` is the single source of truth;
the class is only ever derived from it. The `is:inline` script in
[src/components/MainHead.astro](src/components/MainHead.astro) runs blocking in `<head>` to avoid a
flash — it reads `localStorage.theme`, falls back to `prefers-color-scheme`, applies the class, and
re-applies it to `event.newDocument` on `astro:before-swap` so the theme survives view transitions
(see below). [ThemeToggle.astro](src/components/ThemeToggle.astro) is the only writer: it sets
`localStorage.theme` on click, then re-derives the class. Keep that direction — never persist
`localStorage` _from_ the class, which is what the old `MutationObserver` did and why the theme used
to reset on every soft navigation.

### Styling

All CSS is hand-written. [src/styles/global.css](src/styles/global.css) holds the design tokens —
`--gray-0`..`--gray-999` (which **invert** under `.theme-dark`), accent colors, gradients, shadows,
`--text-sm`..`--text-5xl`, fonts, and the `.wrapper` / `.stack` / `.gap-*` / `.lg:gap-*` utilities.
Everything else is scoped `<style>` inside its component. Use the tokens rather than raw hex/px.

Breakpoints are inconsistent by inheritance: most layout switches at `min-width: 50em`, but `Nav`
and the project-detail sidebar switch at `62em`. Match whichever the surrounding file uses.

### Icons

[IconPaths.ts](src/components/IconPaths.ts) is a map of name → raw SVG path string;
[Icon.astro](src/components/Icon.astro) injects it with `set:html` into a fixed
`0 0 256 256` viewBox. Adding an icon = adding an entry to that map. `gradient` prop swaps
stroke/fill to a generated `linearGradient` id.

### View transitions

`<ClientRouter />` is enabled in `MainHead`, so navigation is client-side. Anything relying on
first-load-only setup (the `load` listener, custom-element `constructor` work) can silently break
across transitions — verify nav/theme behavior after soft navigation, not just hard reload.

The swap replaces **all** `<html>` attributes with the incoming document's, so any class set at
runtime on `:root` (`theme-dark`, `loaded`) is dropped unless it is re-applied in an
`astro:before-swap` listener. Both are; add new ones there too rather than in `astro:after-swap`,
which repaints after the class is already missing.

### SEO and social tags

[MainHead.astro](src/components/MainHead.astro) owns all of it. It builds the canonical link and
`og:image` with `new URL(…, Astro.site)`, so both depend on `site` in
[astro.config.mjs](astro.config.mjs) — drop that and social previews break silently, since
scrapers ignore relative `og:image` paths.

Four props flow page → `BaseLayout` → `MainHead`. Adding one means editing both files:

- `image` (`ImageMetadata`, **not** a string) / `imageAlt`, defaulting to `src/assets/at-work.jpg`.
  Only [work/[...slug].astro](src/pages/work/%5B...slug%5D.astro) overrides them, passing the
  project's own `img` / `img_alt`.
- `ogType`, `'website'` by default; project pages pass `'article'`.
- `noindex`, set only by [404.astro](src/pages/404.astro). It **replaces** the canonical link with
  `<meta name="robots" content="noindex">` — a page that should not be indexed has no canonical
  destination to name.

`MainHead` runs `image` through `getImage()` at 1200×630, `fit: 'cover'`, `format: 'jpeg'`, and
emits matching `og:image:width`/`height`. That derivative is ~34KB against multi-megabyte sources,
which is what makes link previews actually resolve — keep it if you touch that code.

Only `twitter:card` is emitted; X, LinkedIn and Slack fall back to the `og:` tags for the rest, so
don't duplicate them.

`@astrojs/sitemap` emits `sitemap-index.xml` + `sitemap-0.xml` at build, filtered to exclude
`/404/`. [public/robots.txt](public/robots.txt) points at the index and is a static file — it does
not update itself if `site` changes.

### RSS

[src/pages/rss.xml.ts](src/pages/rss.xml.ts) is a `GET` endpoint built with `@astrojs/rss`. It
carries **descriptions only** — no rendered post bodies, so no `markdown-it`/`sanitize-html`
dependency. Items are the `work` collection sorted `publishDate` descending; `link` is relative and
resolved against `context.site`. `MainHead` emits the `rel="alternate"` discovery link.

`@astrojs/sitemap` only indexes pages, so `rss.xml` does not appear in `sitemap-0.xml` and the
`filter` needs no widening. `robots.txt` has no feed directive — nothing to add there either.

## Package manager

pnpm, pinned by `packageManager` and provided by corepack — `npm install` here produces a
`package-lock.json` that nothing reads and a `node_modules` layout the lockfile does not describe.

[pnpm-workspace.yaml](pnpm-workspace.yaml) exists despite this not being a workspace: pnpm 10+
reads its settings from that file. It carries `allowBuilds`, because pnpm blocks dependency install
scripts by default and **refuses to install at all** until each one is ruled on explicitly — a
fresh `esbuild` major will fail the build with `ERR_PNPM_IGNORED_BUILDS` until it is listed.

**`sharp` is a direct dependency on purpose.** Nothing in the source imports it; Astro's image
service does. Under npm's hoisting that resolved fine as a transitive dep, but pnpm's strict
`node_modules` makes it invisible from the project root, and the build then _warns_ rather than
fails — you get `MissingSharp: Could not find Sharp`, zero optimized images, and a successful exit
code. Do not remove it as "unused". Its version should track whatever Astro pulls in.

## Conventions

- Prettier config in [.prettierrc.json](.prettierrc.json): single quotes, semicolons, `printWidth`
  100, `arrowParens: avoid`, `prettier-plugin-astro`. Run it before committing; the repo is
  currently fully formatted.
- TypeScript extends `astro/tsconfigs/strict`. Components type their props with an
  `interface Props`.
- Component-local data (nav links, social links, skills) is defined as a typed `const` array in the
  component frontmatter, not in a shared config file. Social links are duplicated between
  [Nav.astro](src/components/Nav.astro) and
  [ContactCTA.astro](src/components/ContactCTA.astro) — edit both.
- Personal details (name, email, LinkedIn/GitHub/YouTube URLs, "Amsterdam") are hardcoded across
  components. There is no site-config module.

## Deployment

Netlify, site `frle-portfolio`, live at **https://frle.dev**. Repo is
`git@github.com:frle10/frle-portfolio.git`; the default branch is `main` (renamed from `master` on
2026-08-05). Pushing to `main` builds and publishes; PRs get deploy previews.

[netlify.toml](netlify.toml) holds the build command, publish dir, a `[dev]` block, and cache
headers, and it **overrides the dashboard's build settings** — change the file, not the UI.

Two things the toml deliberately does not own:

- **Production branch** and `allowed_branches` are site settings, unsettable from any file. They
  are also read-only on the API's `build_settings` projection, so a `netlify api updateSite` call
  carrying `build_settings` is silently ignored — writes must go through a full `repo` object, or
  just use the dashboard.
- **Node version** comes from [.nvmrc](.nvmrc) (currently `24`), which both `nvm use` and Netlify
  read. A `NODE_VERSION` env var would override it; the site has none set, keep it that way.
- **pnpm version** comes from `packageManager` in [package.json](package.json), via corepack.
  Netlify detects `pnpm-lock.yaml` and installs with pnpm on its own, but defaults to **pnpm 7**
  when that field is absent — so it is load-bearing, not decoration. Bump it with `corepack use`
  rather than by hand, so the embedded integrity hash stays correct.

`netlify dev` runs the Astro dev server behind Netlify's proxy so the headers apply locally, unlike
plain `pnpm dev`. `netlify link` state lives in gitignored `.netlify/`.

There is no static adapter and none is needed — `output: 'static'` means Netlify just serves
`dist/`.

## Known gaps

Worth knowing before proposing changes; these are current facts, not a backlog:

- Git history carries ~11.6MB of dead image blobs — the pre-webp sources, at both their
  `public/assets/` and `src/assets/` paths, plus starter leftovers in `src/images/`. `.git` is 15MB
  where the live tree needs ~2.5MB. **Considered and declined on 2026-08-05**: a `git filter-repo`
  rewrite would rewrite all 59 commits and force-push, but GitHub's `refs/pull/*` refs pin the old
  commits permanently, so server-side storage would not shrink at all — only fresh clones would.
  Not worth breaking every SHA for a second of clone time. Do not re-propose without a new reason.
- ~~Theme is lost on soft navigation.~~ Fixed — see [Theming](#theming).
- **Majors held back on 2026-12-25**, each for a reason worth re-checking before upgrading:
  - TypeScript 7: `@astrojs/check` 0.9.12 peers on `^5 || ^6`.
  - Node 26 / pnpm 12: Node 25+ no longer bundles corepack, which CI and Netlify both use to install
    pnpm, and Netlify builds with that pair were
    [reported failing](https://answers.netlify.com/t/corepack-pnpm-12-node-26/170141). Netlify has
    since upgraded corepack, but nobody there has confirmed the fix. Try it on a deploy preview.
- `pnpm audit` reports 9 advisories, all `css-what`/`domutils` under `astro > svgo > css-select`.
  They are denial-of-service or selector-injection issues needing hostile SVG/CSS input at build
  time, and svgo 4.1.0 pins the affected majors. Wait for svgo rather than forcing overrides.
