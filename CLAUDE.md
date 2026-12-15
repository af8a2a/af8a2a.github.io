# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Rendering portfolio for the VividRP and Metallic projects: multimedia showcase, interactive technical
articles, data visualization, and in-browser real-time rendering demos.

Stack: **Astro 7 + React 19 + TypeScript (strict) + Tailwind CSS 4 + MDX**, Observable Plot for charts,
native WebGPU (WebGL2 fallback) for live demos. Static output deployed to GitHub Pages as a user site
(`https://af8a2a.github.io/`, no `base`).

## Commands

```bash
npm run dev      # Dev server (drafts visible)
npm run build    # Static build to dist/
npm run preview  # Serve dist/ (restart after each build)
npm run check    # astro check: TypeScript + Astro diagnostics; keep at 0 errors
```

## Structure

```
src/
├── content.config.ts          # Collections + zod schemas: projects, articles, notes
├── content/
│   ├── projects/<id>.mdx      # One per project; body = project overview page
│   ├── articles/<project>/…   # Technical articles (md/mdx). `lab/` = standalone demos
│   └── notes/<topic>.md       # Reading notes (link lists)
├── data/site.ts               # Site name, nav, home hero/showreel, case studies, footer links
├── layouts/                   # BaseLayout (head + nav), ArticleLayout (prose + TOC)
├── components/                # Astro components (static, zero JS)
│   └── react/                 # React islands: ImageCompare, FrameTimeChart, PbrPlayground
├── lib/
│   ├── url.ts                 # url() base-aware links, formatDate
│   ├── content.ts             # getProjects / getArticles (drafts hidden in prod) / getNotes
│   └── gfx/                   # fullscreen.ts (WebGPU→WebGL2 renderer), *-shaders.ts
├── pages/                     # Routes: /, /projects/[id], /articles/[...id], /notes/[...id], /about
└── styles/global.css          # Tailwind import, @theme tokens, .prose-lab
public/images/<project|post>/  # Static images, referenced as /images/...
```

## Conventions

- **Islands**: React components need a `client:*` directive when used in MDX/Astro.
  Prefer `client:visible` for heavy ones (Plot, WebGPU). Static UI stays in `.astro`.
- **Links**: in `.astro`/TS use `url('/path/')` from `src/lib/url.ts`. Plain `/path/` is fine in Markdown.
- **Design tokens**: use Tailwind theme colors `bg-bg`, `bg-panel`, `bg-card`, `text-ink`, `text-muted`,
  `text-faint`, `text-accent`, `text-warm`, `border-line`. Long-form content uses
  `class="prose prose-invert max-w-none prose-lab"`.
- **Astro 7 specifics**: the Rust compiler rejects unclosed/invalid HTML; Markdown uses the Sätteri
  processor (no remark/rehype plugins, so no KaTeX by default); `compressHTML` is `'jsx'`, so add `{" "}`
  between inline elements when a space is needed; import zod from `astro/zod`.

## Adding content

- **Article**: `src/content/articles/<project-id>/<slug>.mdx` with frontmatter
  `title, description?, date, project?: <project-id>, tags?, cover?, draft?`.
  URL: `/articles/<project-id>/<slug>/`. It is listed on the project page automatically.
- **Project**: `src/content/projects/<id>.mdx` with `title, subtitle, summary, cover?, repo?, tags?, order?`.
  Appears on the home page and `/projects/`.
- **Home page** copy, showreel and case-study tiles live in `src/data/site.ts`.

## Real-time demos

`createFullscreenRenderer(canvas, { wgsl, glsl, vec4Count })` in `src/lib/gfx/fullscreen.ts` draws a
full-screen triangle with a `vec4` uniform array on WebGPU, falling back to WebGL2. Write the effect
twice (WGSL + GLSL ES 3.0) following the contract in that file's header; see `PbrPlayground.tsx` for the
render loop (ResizeObserver, IntersectionObserver pause, params via ref).

## Media

GitHub Pages: site ≤ 1 GB, file < 100 MB. Screenshots as jpg/webp ≤ ~300 KB. Embed long videos
(Bilibili/YouTube) via `hero.showreel.embed`; short clips as compressed mp4/webm in `public/videos/`.
