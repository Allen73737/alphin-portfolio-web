# 3D Interactive Student Portfolio

React + Vite + Tailwind CSS project running inside Figma Make.

## Development Server

A Vite development server is always running on `$PORT` (default 8443). Source changes
are reflected through hot reload.

## Layout

The repo is a pnpm workspace with two packages. The root `package.json` is
Figma Make's template and gets restored to it (keep its dependency list and
its `vite --config vite.figma.config.ts` scripts). The root
`vite.figma.config.ts` only forwards to `frontend/vite.figma.config.ts`, so
those scripts build `frontend/` into the repo-root `dist/` that Figma Make
deploys. Backend scripts (`server`, `test`) are extras on top of the template.

- `frontend/` - the Vite + React site (`@portfolio/frontend`)
- `backend/` - the Node API that builds the site's content from the resume (`@portfolio/backend`)

## Key Files

- `frontend/src/main.tsx` - Browser entry point (`/studio` renders the admin page)
- `frontend/vite.figma.config.ts` - Figma Make wrapper configuration (reads `../.figma/`)
- `frontend/src/app/portfolio/default.json` - bundled site content; also the backend's first version
- `frontend/src/app/portfolio/validate.ts` - the content model's rules, incl. extra `sections`, `pages` and `layout` (tests: `pnpm --filter @portfolio/frontend test`)
- `frontend/src/app/studio/SiteBuilder.tsx` - no-code layout, extra sections and pages; rendered by `components/custom-section.tsx` and `components/page-view.tsx` (`/p/<id>`)
- `backend/src/index.mjs` - API server (`pnpm server`, port 8787; Vite proxies `/api` to it)
- `backend/src/chat.mjs` - contact requests and live chat; UI in `frontend/src/app/components/chat-widget.tsx` (visitor) and `frontend/src/app/studio/Inbox.tsx` (admin)
- `.mise.toml` - Toolchain versions

## Project Guidelines

Read and always follow the instructions in the [project guidelines](guidelines/Guidelines.md) unless the user requests otherwise.
