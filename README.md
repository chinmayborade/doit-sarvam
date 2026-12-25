# DOIT - AI

> **Stop managing tasks. Start getting them done.**

**DOIT - AI** is an AI-powered personal execution agent built for the **Sarvam Year-End Hackathon 2026** (*Track: Resolution 05 · Stop Procrastinating*).

Unlike generic task lists or chatbots, DOIT actively bridges the gap between intention and execution through one continuous loop:

**Understand → Plan → Execute → Track → Adapt**

---

## Sarvam AI Stack (7 Deep Integrations)

| Capability | Sarvam Model / SDK | Role in DOIT - AI |
| --- | --- | --- |
| **Agent Orchestrator & 11 Tools** | `sarvam-105b` | Understands goals, calls 11 validated Supabase tools, drafts approval-gated plans, and adapts plans on blockers |
| **Focus Mode Topic Expert** | `sarvam-managed-agents` (`sarvam-105b-conversations` fallback) | Spawns a dedicated per-task mini-agent inside Focus Mode so users get instant explanations & quizzes without leaving focus |
| **Procrastination Risk & Blocker Triage** | `sarvam-prism` (`/v2/systemone`) | Calibrated probability scoring for task overwhelm risk (`noul`, `score`, `choice`) and psychological blocker diagnosis |
| **Document-to-Plan** | `sarvam-vision` (`doc-ai` Extract) | Parses uploaded PDFs, syllabi, assignments, or handwritten note photos into editable execution plans |
| **Multilingual Voice Input** | `saaras:v4` (`codemix` + `transcribe`) | Transcribes English, **Hinglish**, Hindi, and Marathi voice commands (including *"Start"* / *"Shuru karo"* in Focus Mode) |
| **Female Accountability Coaches** | `bulbul:v4-flash` | 3 selectable female coach personas (`simran_enhi_customer`, `aparna_en_companion`, `simran_hi_recovery`, `ishita_mr_conversational`) |

---

## Key Features
- **Frictionless 1-Question Onboarding:** Enter your name and jump straight into your personal Supabase-backed workspace.
- **Calm Glassmorphic PWA:** Mobile-ready Progressive Web App with offline shell caching, safe-area mobile bottom dock, and mobile-only **Install** prompt.
- **Customizable Overview Dashboard:** Drag-and-drop or tap-to-swap Bento widgets + clickable **Detailed Productivity & Session Analytics** modal with minute-by-minute session logs.
- **Visual Plan Node Map:** Every multi-step plan renders as an interactive Root Goal → Sub-Task node tree (with inline Edit mode and approval-gated Supabase persistence).
- **Persistent Focus Mode:** Server-timestamped countdown timer that survives page refresh, auto-redirects paused after plan approval, supports voice *"Start"* / *"Pause"*, live **Topic Expert Mini-Agent**, curated **Web & YouTube Resources**, and **Sarvam Prism Blocker Triage**.
- **11 Validated Backend Tools:** Ownership-checked, idempotent, and audited in PostgreSQL (`tool_executions`).

---

## Architecture

```mermaid
flowchart TB
    U["User (Web / Mobile PWA)"] --> FE["React + TypeScript + Tailwind"]
    FE --> API["FastAPI Backend"]
    API --> ORCH["DOIT Orchestrator (sarvam-105b)"]
    ORCH --> TOOLS["11 Validated Function Tools"]
    TOOLS --> DB[("Supabase PostgreSQL")]
    API --> PRISM["Sarvam Prism (/v2/systemone)"]
    API --> VISION["Sarvam Vision (doc-ai)"]
    API --> MA["Sarvam Managed Agents (Focus Expert)"]
    API --> STT["Sarvam Saaras v4 (STT / Hinglish)"]
    API --> TTS["Sarvam Bulbul v4 Flash (TTS)"]
```

---

## Project Structure
```text
doit-sarvam/
├── backend/
│   ├── app/
│   │   ├── api/routes.py               # REST & SSE API endpoints
│   │   ├── core/                       # Settings & lightweight user profile headers
│   │   ├── db/                         # User-scoped Supabase repository
│   │   ├── models/schemas.py           # Pydantic v2 request/response schemas
│   │   ├── services/                   # SarvamClient, ManagedAgentService, Orchestrator, Web Search
│   │   └── tools/registry.py           # 11 deterministic DOIT function tools
│   ├── tests/                          # 18 unit tests (pytest)
│   └── .env.example
├── frontend/
│   ├── public/                         # PWA manifest, service worker & icons
│   ├── src/
│   │   ├── components/                 # LayoutShell, PlanNodeGraph, DraftPlanCard, FocusExpertPanel, ProductivityDetailModal
│   │   ├── context/                    # Profile & Language/Coach Persona preferences
│   │   ├── hooks/                      # TanStack Query data hooks, Voice recorder, PWA install
│   │   └── pages/                      # Overview, Assistant, Tasks, Plans, Focus, Settings
│   └── .env.example
└── supabase/migrations/
    └── 001_init_schema.sql             # 8 PostgreSQL tables + indexes + RLS
```

---

## Local Setup

### 1. Database (Supabase)
Run [`supabase/migrations/001_init_schema.sql`](supabase/migrations/001_init_schema.sql) in your Supabase SQL Editor.

### 2. Backend (FastAPI)
```bash
cd backend
cp .env.example .env
# Add SARVAM_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
uv venv .venv --python 3.12
uv pip install --python .venv/Scripts/python.exe -r requirements.txt
.venv/Scripts/uvicorn.exe app.main:app --reload --port 8000
```

Run backend unit tests (0 Sarvam credits used):
```bash
cd backend
.venv/Scripts/pytest.exe -v
```

### 3. Frontend (React + Vite PWA)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
