# Alphin Francis — 3D Interactive Robotics & Automation Portfolio

<div align="center">

[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.3-646CFF?style=flat&logo=vite&logoColor=white)](https://vitejs.dev/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Motion](https://img.shields.io/badge/Motion-12.2-FF0055?style=flat&logo=framer&logoColor=white)](https://motion.dev/)
[![License](https://img.shields.io/badge/License-Private-yellow.svg)](LICENSE)

An immersive, high-performance 3D interactive portfolio website showcasing the engineering work, industrial robotics projects, research, and technical dossier of **Alphin Francis** — Robotics & Automation Engineer (M.Sc. TU Dortmund).

[Live Demo](https://github.com/Allen73737/alphin-portfolio-web) · [Report Bug](https://github.com/Allen73737/alphin-portfolio-web/issues) · [Request Feature](https://github.com/Allen73737/alphin-portfolio-web/issues)

</div>

---

## 🌟 Overview

This portfolio combines an industrial, cybernetic design system with real-time 3D mechanics and interactive robotics simulations. Designed for engineering leaders, recruiters, and collaborators, it presents practical applications across **Universal Robots (UR10/UR20)**, **Stäubli (VAL3)**, **computer vision pipelines**, **ROS/Gazebo simulation**, and **mobile manipulation**.

The application is engineered with an emphasis on fluid performance, sensory visual feedback, multi-language internationalization, and accessibility.

---

## ⚡ Key Highlights & Features

### 🤖 Custom 3D Software Rendering Engine
- **Zero-Dependency 3D Pipeline**: Built from scratch using HTML5 Canvas (`engine.ts`) with custom 3D matrix math (translation, Euler rotations, perspective projection, depth sorting, wireframes, and surface shading) without the overhead of heavy 3D frameworks.
- **Interactive 3D Robot Models**: Real-time rendering of robot busts, custom robot arms, sensor rigs, and an interactive robot companion buddy that reacts to cursor position.
- **Preloader 3D**: Dynamic robotic startup assembly sequence with system initialization progress.

### 🦾 Interactive Kinematics Lab
- **Real-Time Kinematic Simulation**: Interactive forward kinematics simulator allowing users to manipulate joint angles and inspect live end-effector coordinates $(X, Y, Z)$ and target orientations in real time.

### 🏭 Systems & Automation Lab
- **Step-by-Step Engineering Flow**: Explores the 3 key phases of industrial robotics commissioning:
  1. **Perceive** (Industrial cameras, depth sensors, point clouds with OpenCV, Open3D, RealSense, CubeEye, SensoPart)
  2. **Plan & Simulate** (DH/MDH parameters, Stäubli Robotics Suite, ROS, Gazebo, RViz, RoboDK)
  3. **Deploy & Validate** (Workspace validation, safety envelopes, repeatability testing, and commissioning documentation)

### 👔 Recruiter Mode Dossier
- **Fast-Track Executive Summary**: A dedicated view designed for technical recruiters and hiring managers containing quick facts, core technical competencies, career timeline, education, and language proficiencies.

### 📄 In-Browser Interactive CV Viewer
- **High-Fidelity Document Viewer**: Direct two-page CV inspection inside a clean overlay with instant PDF download functionality.

### 🌐 Dual-Language Internationalization (i18n)
- Seamless real-time switching between **English (EN)** and **German (DE)** across the entire portfolio, case studies, interactive labs, and dossier summaries.

### ♿ Adaptive Performance & "Simple Mode"
- **Simple Mode Toggle**: One-click switch for visitors who prefer standard cursor interaction, disabled smooth scrolling, and reduced motion.
- **Hardware-Aware Throttling**: Auto-detects low-power devices, battery saver mode, and user accessibility preferences (`prefers-reduced-motion`) to scale down render intensity gracefully.

### 📬 Direct Secure Contact Terminal
- Integrated contact form with project category selectors (`Full-Time Role`, `Research Collab`, `Consulting`, `Speaking / Demo`, `Open Source`) and optional Formspree backend integration.

---

## 🔁 Self-Building From the Resume

The site's content (name, roles, projects, experience, skills, about text, contact details) lives in one portfolio JSON document. The backend builds that document from the resume, and the site rebuilds itself on screen whenever it changes.

1. **Feed a resume**: upload it in the **Resume** tab of `/studio`, or save it into `backend/resume/`. PDF, TXT, Markdown, or hand-edited portfolio JSON.
2. **Extract**: Claude reads the resume (PDFs natively) and writes the site copy in English and German. It is given the previous content, so anything the resume did not change keeps its exact wording. Without Claude credentials, an offline parser reads `.txt` / `.md` resumes (German then mirrors English).
3. **Validate and diff**: the result is checked and compared with the live version, item by item.
4. **Publish and stream**: each build becomes a new version (all kept, any can be restored). Every open page receives the build live over server-sent events.
5. **Self-assembly**: open pages play a build sequence. A robot arm places each section on a blueprint while the real build log streams beside it, then the page re-mounts with the new content and marks changed items **NEW** / **UPDATED**. Returning visitors see a replay of what changed since their last visit.

Without the backend, the site falls back to `frontend/public/portfolio.json` (written on every publish), then to the bundled `frontend/src/app/portfolio/default.json`.

## 💬 Contact Requests & Live Chat

1. A visitor sends a request from the chat button, the contact form or **Hire Me**.
2. It appears live in the **Inbox** at `/studio`, where the admin accepts or declines it.
3. Once accepted, both sides chat in real time, with online status, typing indicator, read receipts and unread counts. Either side can delete the conversation for good; the admin can also end or reopen it.

The visitor's browser keeps a random key to its own conversation and the server stores only a hash of it. Conversations are saved in `backend/data/chats/` (not committed). Without the backend, the forms fall back to Formspree or the visitor's email app.

### Opening the Studio

- **On the computer running the backend:** open `/studio` on `localhost`. No login is needed.
- **From anywhere else:** set `ADMIN_TOKEN` in `backend/.env`, restart the backend, and enter the token on the Studio page. Use HTTPS on a public site, so the token and messages are encrypted in transit.

### Backend API

| Method & path | Purpose |
|---|---|
| `GET /api/portfolio` | Live content (ETag cached) |
| `GET /api/events` | Server-sent build events |
| `GET /api/versions`, `GET /api/versions/:n` | Version history |
| `POST /api/versions/:n/restore` | Make an older version live (admin) |
| `POST /api/resume` | Upload a resume, file name in `X-Filename` (admin) |
| `POST /api/portfolio` | Publish hand-edited JSON (admin) |
| `POST /api/rebuild` | Rebuild from the stored resume (admin) |
| `GET /api/resume` | The resume the live site was built from |
| `POST /api/contact` | Send a contact request; returns the conversation and its key |
| `GET /api/chat/:id/stream`, `POST /api/chat/:id/messages`, `DELETE /api/chat/:id` | Visitor's side of a conversation (key as bearer token) |
| `GET /api/inbox/stream`, `POST /api/inbox/:id/accept` \| `decline` \| `close` \| `messages`, `DELETE /api/inbox/:id` | Admin's side (admin) |
| `GET /api/health`, `GET /api/jobs` | Status and recent builds |

Admin calls are allowed from the same machine, or from anywhere with `Authorization: Bearer $ADMIN_TOKEN` once `ADMIN_TOKEN` is set. Builds are rate-limited. Settings are documented in `backend/.env.example`.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Core Framework** | React 18, TypeScript, Vite 6 |
| **Styling & Design** | Tailwind CSS v4, Custom CSS Variables, DM Mono, Bricolage Grotesque, Inter |
| **Animation & Physics** | Motion (Framer Motion v12), Lenis (smooth inertial scrolling) |
| **3D Rendering** | Custom lightweight 3D math & Canvas rasterizer (`src/app/components/robot3d/`) |
| **UI Components** | Radix UI primitives, Lucide Icons, Sonner notifications |
| **Backend** | Node 22 (no framework), Anthropic SDK (Claude reads the resume), server-sent events |
| **Tooling & Linter** | oxfmt, Vite Plugins, pnpm workspaces |

---

## 📂 Project Structure

```text
alphin-portfolio/
├── .figma/                         # Figma Make environment configuration & scripts
├── package.json                    # Workspace scripts: dev, build, server, test
├── pnpm-workspace.yaml             # Workspace packages: frontend, backend
├── frontend/                       # @portfolio/frontend — the website
│   ├── public/                     # Static assets (+ portfolio.json snapshot)
│   ├── src/
│   │   ├── app/
│   │   │   ├── components/
│   │   │   │   ├── robot3d/        # Custom 3D engine, matrix math & robot models
│   │   │   │   ├── ui/             # Radix & customized UI component library
│   │   │   │   ├── builder.tsx     # Self-build sequence, build badge, NEW/UPDATED tags
│   │   │   │   ├── contact.tsx     # Contact form & footer
│   │   │   │   ├── fx.tsx          # Cursor, robot buddy, gears, radar & HUD effects
│   │   │   │   ├── hero.tsx        # Hero with the robot arm writing the name
│   │   │   │   ├── nav.tsx         # Navbar, language toggle & simple mode
│   │   │   │   ├── overlays.tsx    # Hire modal, CV viewer & Recruiter Mode
│   │   │   │   └── sections.tsx    # Work, Kinematics Lab, About, Timeline, Skills
│   │   │   ├── portfolio/          # Content model, bundled default.json, API client
│   │   │   ├── studio/             # /studio admin area: Inbox and Resume
│   │   │   ├── lib.ts              # Content bindings for every section
│   │   │   └── App.tsx             # Orchestrator: live content, builds, theme
│   │   ├── imports/                # Media, CV assets and photography
│   │   └── main.tsx                # Entry point (site or /studio)
│   ├── vite.config.ts              # Vite config (/api proxy, build → ../dist)
│   └── vite.figma.config.ts        # Figma Make wrapper
└── backend/                        # @portfolio/backend — the API
    ├── src/
    │   ├── index.mjs               # HTTP server, routes, auth, static hosting
    │   ├── pipeline.mjs            # Build queue: ingest → extract → validate → diff → publish
    │   ├── extract/claude.mjs      # Resume → content with Claude
    │   ├── extract/text.mjs        # Offline parser for .txt / .md resumes
    │   ├── schema.mjs              # Output schema & validator
    │   ├── diff.mjs                # Per-item change detection
    │   ├── store.mjs               # Versioned storage
    │   ├── chat.mjs                # Contact requests & live chat
    │   ├── bus.mjs                 # Server-sent events
    │   └── watch.mjs               # Watches backend/resume/
    ├── test/                       # node --test suite
    ├── resume/                     # Drop a resume here to rebuild
    └── .env.example                # Backend settings
```

---

## 🚀 Getting Started

### Prerequisites

Ensure you have the following installed on your machine:
- [Node.js](https://nodejs.org/) (version 18 or higher recommended)
- [pnpm](https://pnpm.io/) (version 8+ or `corepack enable pnpm`)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Allen73737/alphin-portfolio-web.git
   cd alphin-portfolio-web
   ```

2. **Install dependencies:**
   ```bash
   pnpm install
   ```

3. **Let Claude read resumes** (needed for PDFs; without it only `.txt` / `.md` resumes work, in English only):
   ```bash
   # backend/.env
   ANTHROPIC_API_KEY=your-key     # or sign in once with `ant auth login`
   ```

4. **Start both halves** in two terminals:
   ```bash
   pnpm server      # backend on :8787
   pnpm dev         # frontend on :8443, proxies /api to the backend
   ```

5. **Open** the site, and `/studio` to upload a resume.

### Available Scripts (run from the repo root)

- `pnpm dev` — Frontend dev server with HMR.
- `pnpm server` / `pnpm server:dev` — Backend (`:dev` restarts on code changes).
- `pnpm build` — Builds the frontend into the root `/dist`.
- `pnpm start` — Builds, then serves site + API from the backend in one process.
- `pnpm test` — Backend test suite.
- `pnpm format` — Formats source files using `oxfmt`.

---

## ⚙️ Configuration

Backend settings (Claude model, admin token, folders, CORS) are in `backend/.env.example`; copy it to `backend/.env`.

Site-wide frontend options are in [frontend/src/app/config.ts](frontend/src/app/config.ts):

```typescript
export const SITE = {
  /* Public URL once deployed (used for meta link previews) */
  url: "https://your-domain.com",

  /* Formspree form ID for contact submissions (leave empty for mailto fallback) */
  formspreeId: "",

  /* Privacy-friendly analytics (Plausible or Umami) */
  analytics: {
    provider: "" as "" | "plausible" | "umami",
    domain: "",
    websiteId: "",
    scriptSrc: "",
  },
};
```

---

## 👤 About the Engineer

**Alphin Francis**  
*Robotics & Automation Engineer*  
- **Education:** M.Sc. Automation & Robotics, TU Dortmund · B.Tech Mechatronics Engineering
- **Specializations:** Industrial Robotics (Universal Robots, Stäubli), Computer Vision, Robot Kinematics, Mobile Manipulation, ROS/Gazebo Simulation
- **Location:** Leverkusen / Dortmund, Germany
- **LinkedIn:** [linkedin.com/in/alphin-francis](https://www.linkedin.com/in/alphin-francis)
- **Email:** [alphinfrancis7@gmail.com](mailto:alphinfrancis7@gmail.com)

---

## 📄 License

This project is personal portfolio work created by [Alphin Francis](https://github.com/Allen73737). All rights reserved.
