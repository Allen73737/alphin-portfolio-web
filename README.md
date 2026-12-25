# Alphin Francis — 3D Interactive Robotics & Automation Portfolio

<div align="center">

[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.3-646CFF?style=flat&logo=vite&logoColor=white)](https://vitejs.dev/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Back4App](https://img.shields.io/badge/Backend-Back4App%20%2F%20Parse-0052CC?style=flat)](https://www.back4app.com/)
[![Netlify](https://img.shields.io/badge/Deploy-Netlify-00C7B7?style=flat&logo=netlify&logoColor=white)](https://alphinfrancis.netlify.app)

An immersive, responsive 3D interactive portfolio website showcasing the engineering work, industrial robotics projects, research, and technical dossier of **Alphin Francis** — Robotics & Automation Engineer (M.Sc. TU Dortmund).

[Live Site](https://alphinfrancis.netlify.app) · [Report Bug](https://github.com/Allen73737/alphin-portfolio-web/issues) · [Request Feature](https://github.com/Allen73737/alphin-portfolio-web/issues)

</div>

---

## Overview

This portfolio combines an industrial monochrome design system with real-time 3D canvas mechanics, scroll-driven project storytelling, interactive kinematics, and a browser-powered self-building admin studio (`/studio`) backed by **Back4App (Parse Server)** — requiring no paid AI API key or dedicated always-on backend server in production.

---

## Key Features

### Custom 3D Software Rendering Engine
- **Zero-Dependency 3D Pipeline:** Built with HTML5 Canvas (`frontend/src/app/components/robot3d/`) using custom 3D matrix transforms, perspective projection, depth sorting, rim lighting, and Retina DPR rendering (up to `2x`).
- **Touch & Pointer Interactive Hero Manipulator:** 6-DOF robotic arm projects scan beams onto the hero typography and aims toward the visitor's cursor (desktop) or tap target (mobile).
- **Preloader, Anatomy Showcase & Companion:** Interactive 3D preloader sequence, scroll-disassembled mobile manipulator (`#anatomy`), footer pick-and-place cell, and cursor-tracking scroll companion buddy.

### Scroll-Driven Horizontal Projects Showcase
- **Pinned 3D Coverflow (`#work`):** Vertical scrolling drives horizontal project card transitions cleanly on both desktop and mobile viewports with coverflow perspective, technical metadata, and stacked skill tags.

### Interactive Kinematics & Automation Loops
- **Kinematics Lab (`#lab`):** Real-time 3-DOF analytic inverse kinematics solver (drag the gripper or adjust joint sliders `J1`–`J3`) with live end-effector `(X, Y, REACH)` readouts.
- **Systems & Automation Loop:** Visualizes the end-to-end commissioning pipeline (**Perceive → Plan & Simulate → Deploy & Validate**) with animated signal traces and horizontal card swiping on mobile.

### Mobile-First Ergonomics & Accessibility
- **Responsive Mobile Staging:** Full-screen scroll-safe menu drawer with quick-action `HIRE` header CTA, proportional hero & section scaling, minimized full-frame portrait display (`#about`), domain proficiency bars (`#skills`), swipeable automation loop cards, and safe-area-aware floating HUD controls.
- **Dual-Language i18n (EN / DE):** Live English and German switching across all sections, overlays, and portfolio metadata.
- **Simple Mode & Adaptive Performance:** One-click switch for reduced motion / native cursor, plus automatic hardware and frame-rate monitoring (`lib.ts`).

### Recruiter Mode & In-Browser CV Viewer
- Dedicated **Recruiter Mode** executive dossier and interactive **2-page CV Viewer** with one-click PDF download.

---

## Browser-Side Self-Building Portfolio (`/studio`)

Portfolio content lives as a structured JSON document built directly from uploaded resumes — **100% client-side at zero AI cost**:

1. **Upload Resume in `/studio`:** Upload `.pdf`, `.txt`, `.md`, or `.json` files in the **Resume** tab (accessible via the footer **ADMIN STUDIO** link, with automatic scroll restoration when clicking **OPEN SITE**).
2. **Client-Side Text + OCR Extraction (`resumeParser.ts`):** Uses `pdfjs-dist` for selectable text PDFs and falls back automatically to `tesseract.js` OCR for scanned or image-only PDFs, extracting profile info, roles, projects, timeline entries, categorized skills, stats, and languages. Extra headings (Certifications, Awards, Publications, Courses, Volunteering, Interests…) become their own sections; References are never published.
3. **Review before publishing:** After parsing, the Studio shows what changed. **Preview on site** opens the real site with the draft (marked *Preview · not published*); **Publish** makes it live, **Discard** drops it.
4. **Validate, Diff & Version:** Validates structure against `validate.ts`, computes per-item changes (`NEW` / `UPDATED` tags), and publishes versioned builds to Back4App (`PortfolioVersion` + `back4app/cloud/main.js`). Any prior version can be inspected or restored inside `/studio`.
5. **Offline Fallbacks:** If Back4App is unavailable, the frontend falls back to `frontend/public/portfolio.json` and then `frontend/src/app/portfolio/default.json`.

### Site Builder (no code)

The **Site Builder** tab in `/studio` edits the site's structure; changes stay a draft (with Preview) until published, and every open page rebuilds itself when they go live.

- **Layout:** drag sections into any order and switch them on or off. Section numbers (`01 /`, `02 /`…), the menu and the footer follow automatically. Hero and footer stay first and last.
- **Extra sections:** add or edit any section (title, label, items with issuer, date, description, link, tags) in one of three styles that reuse the site's design: **Cards**, **List** or **Timeline**. Sections made from the resume refresh their items on each upload but keep the title and style set here.
- **Pages:** standalone pages at `/p/<address>` (case studies, longer stories) with a title, summary, body (blank line = paragraph, `## ` heading, `- ` bullet), cover image, and an optional linked project, whose card then shows a **Case study** button. Drafts stay hidden until published; published pages appear in the phone menu and the footer.
- **Project images & covers:** upload your own picture (JPG, PNG, WebP or AVIF, up to 15 MB) for any project card or page cover, or switch back to a theme image. Large photos are shrunk in the browser (max 2000 px, WebP) and stored as Back4App files. Uploaded project images stay when a new resume is parsed.

---

## Contact Terminal & Real-Time Visitor Chat

1. Visitors can submit an inquiry via the terminal **Contact** form, **Hire Me** modal, or the floating **Chat Widget** (`chat-widget.tsx`).
2. Requests appear in the admin **Inbox** tab at `/studio` (protected by Back4App `Admin` role authentication).
3. Once accepted, visitor and admin exchange live messages with typing indicators, read receipts, unread badges, and conversation management (`accept`, `decline`, `close`, `delete`).
4. Without backend credentials, contact actions gracefully fall back to `mailto:` links (or optional Formspree configuration).
5. **Chat extras:** topic chips (Internship, Job, Project, Just saying hi), the usual reply time, up to 5 more messages or files while a request waits, file sharing (PDF, image, Word or text, up to 5 MB), clickable links, Today/Yesterday dividers, a soft chime and a `(2)` tab-title badge for new replies (mutable), and real "on the site now" presence. **Chat settings** in the Inbox edit the reply time and quick replies.
6. **Alerts (optional, set in Back4App):** paste the latest `back4app/cloud/main.js` into Cloud Code, then add these under *App Settings → Server Settings → Environment Variables* (or as master-key-only Parse Config parameters):

   | Variable | What it does |
   | --- | --- |
   | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Telegram message to you for every new request, and for messages while the Studio isn't open in front of you. Create a bot with @BotFather, send it any message, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` to read your chat id. |
   | `BREVO_API_KEY` (or `RESEND_API_KEY`) and `MAIL_FROM` | Emails a visitor who opted in when you reply or accept while they're away (one email per absence), with a link that reopens the conversation on any device. Brevo's free plan works with a verified Gmail sender; Resend needs your own domain. |
   | `SITE_URL`, `OWNER_NAME` | Optional: link target (default `https://alphinfrancis.netlify.app`) and the name in emails (default `Alphin`). |

   The cloud code also limits spam (3 new requests per hour per network, 12 messages a minute, 10 files an hour) and only lets the chat's own visitor or an admin send files.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS v4 |
| **Animation & Scroll** | Motion v12, Lenis |
| **3D Graphics** | Custom HTML5 Canvas 3D engine (`robot3d/engine.ts`) |
| **Client Parsing & OCR** | `pdfjs-dist`, `tesseract.js` |
| **BaaS / Production Backend** | Back4App (Parse Server + Cloud Code in `back4app/cloud/main.js`) |
| **Hosting** | Netlify (`netlify.toml` SPA routing + Node 22 build) |
| **Optional Local API** | Node 22 (`backend/`, SSE + local storage / Postgres) |

---

## Project Structure

```text
alphin-portfolio/
├── package.json                       # Workspace scripts (dev, build, preview, server, test)
├── pnpm-workspace.yaml                # pnpm workspace (frontend, backend)
├── netlify.toml                       # Netlify build command, Node 22 env, SPA redirects
├── back4app/
│   └── cloud/main.js                  # Parse Cloud Code functions for portfolio & chat
├── frontend/
│   ├── .env.example                   # Frontend Back4App & site URL environment template
│   ├── public/                        # Static files + bundled portfolio.json snapshot
│   └── src/
│       ├── app/
│       │   ├── components/
│       │   │   ├── robot3d/           # Custom 3D canvas renderer, preloader, anatomy showcase
│       │   │   ├── ui/                # Radix-based shared UI primitives
│       │   │   ├── builder.tsx        # Self-build animation overlay & change tags
│       │   │   ├── chat-thread.tsx    # Shared live chat thread UI
│       │   │   ├── chat-widget.tsx    # Visitor chat launcher & panel
│       │   │   ├── contact.tsx        # Terminal contact form & footer
│       │   │   ├── fx.tsx             # Cursor, RobotBuddy, gears, radar & HUD overlays
│       │   │   ├── hero.tsx           # Hero 3D arm + typography projection
│       │   │   ├── nav.tsx            # Navigation bar, mobile drawer & site controls
│       │   │   ├── overlays.tsx       # Hire modal, CV viewer & Recruiter Mode
│       │   │   └── sections.tsx       # WorkTrack, KinematicsLab, About, Timeline, Skills, SystemsLab
│       │   ├── portfolio/
│       │   │   ├── chat.ts            # Visitor & admin chat client helpers
│       │   │   ├── default.json       # Bundled default portfolio content
│       │   │   ├── parseClient.ts     # Back4App Parse REST/SDK client
│       │   │   ├── resumeParser.ts    # Browser PDF (pdfjs-dist) & OCR (tesseract.js) parser
│       │   │   ├── store.ts           # Live portfolio fetch, caching & version history
│       │   │   ├── types.ts           # Portfolio schema TypeScript types
│       │   │   └── validate.ts        # Schema normalization & validation
│       │   ├── studio/
│       │   │   ├── Inbox.tsx          # Admin chat & request inbox
│       │   │   └── Studio.tsx         # Admin dashboard (Resume build, versions, Inbox)
│       │   ├── config.ts              # Public site metadata, analytics & Formspree config
│       │   ├── lib.ts                 # Live content bindings & hardware tiering
│       │   └── App.tsx                # Top-level orchestrator
│       ├── imports/                   # Portrait photo, bundled CV PDF & rendered CV pages
│       └── main.tsx                   # Entry router (`/` site or `/studio` admin)
└── backend/                           # Optional local Node 22 development/test API
    ├── src/                           # HTTP server, SSE bus, pipeline, extractors & tests
    └── .env.example                   # Optional local backend settings
```

---

## Getting Started

### Prerequisites

- **Node.js** `22+`
- **pnpm** `8+` (`corepack enable pnpm`)

### Setup & Local Run

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/Allen73737/alphin-portfolio-web.git
   cd alphin-portfolio-web
   pnpm install
   ```

2. **Configure environment variables (for Back4App Studio & Live Chat):**
   Copy `frontend/.env.example` to `frontend/.env`:
   ```env
   VITE_PARSE_APP_ID=your_back4app_app_id
   VITE_PARSE_JS_KEY=your_back4app_javascript_key
   VITE_PARSE_SERVER_URL=https://parseapi.back4app.com
   VITE_SITE_URL=http://localhost:8443
   ```

3. **Run frontend development server:**
   ```bash
   pnpm dev
   ```
   Or build and preview the production bundle:
   ```bash
   pnpm build
   pnpm preview
   ```

4. *(Optional)* Run the standalone local Node API server + tests:
   ```bash
   pnpm server      # starts backend on :8787
   pnpm test        # runs backend node:test suite
   ```

---

## Netlify Deployment

The repository includes [netlify.toml](netlify.toml) pre-configured with `NODE_VERSION = "22"`, build command `pnpm install && pnpm build`, publish directory `dist`, and SPA fallback redirects (`/* -> /index.html`).

Add the following environment variables in **Netlify Site Settings → Environment variables**:
- `NODE_VERSION=22`
- `VITE_PARSE_APP_ID`
- `VITE_PARSE_JS_KEY`
- `VITE_PARSE_SERVER_URL=https://parseapi.back4app.com`
- `VITE_SITE_URL=https://alphinfrancis.netlify.app`

Deploy [back4app/cloud/main.js](back4app/cloud/main.js) to your Back4App app's Cloud Code directory to enable server-side chat and portfolio publishing functions.

---

## About the Engineer

**Alphin Francis** — *Robotics & Automation Engineer*  
- **Education:** M.Sc. Automation & Robotics, TU Dortmund · B.Tech Mechatronics Engineering
- **Specializations:** Industrial Robotics (Universal Robots, Stäubli), Computer Vision, Robot Kinematics, Mobile Manipulation, ROS / Gazebo Simulation
- **Location:** Leverkusen / Dortmund, Germany
- **LinkedIn:** [linkedin.com/in/alphin-francis](https://www.linkedin.com/in/alphin-francis)
- **Email:** [alphinfrancis7@gmail.com](mailto:alphinfrancis7@gmail.com)

---

## License

Personal portfolio project by Alphin Francis. All rights reserved.
