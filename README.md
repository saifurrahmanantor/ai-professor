# AI Professor

A study app with a personal professor for university subjects, in English and Bangla.

**Live site:** https://saifurrahmanantor.github.io/ai-professor/ . It runs without a server: the interactive figures, flashcards, notes, planner and progress work there, and the AI professor answers free once you paste your own free Google Gemini key in Settings.

| Area | What it does |
|---|---|
| Professor | Conversation at four levels, from beginner to research. Reads photos, draws interactive figures inside answers and remembers what helps the student. |
| Voice | Ask out loud and hear the answer, with adjustable speed. |
| PDF library | Page viewer, chat with page citations, chapter summaries, notes, explained paragraphs, formula lists. |
| Homework | Three hints, then the solution step by step, a check of the student's own work, similar problems. |
| Quizzes | Multiple choice, true or false, numerical, short and long answers, graded with explanations. |
| Visualize | Calculus, matrices, Fourier series, distributions, 3D surfaces, differential equations, vector fields. |
| Research | Paper summaries, explained equations, comparison, literature review from the papers added, BibTeX. |
| Memory work | Flashcards with spaced repetition, mind maps, notes with PDF export. |
| Planning | Study plans that fit the time left, exams and deadlines, calendar file (.ics), goals, streaks, levels, badges. |
| Study groups | Shared chat where anyone can call the professor, weekly score board, shared notes, cards and quizzes. |

The interface is in English and Bangla. The professor answers in 14 languages, Arabic among them.

## How it is built

```
frontend/   Next.js 15, React, TypeScript, Tailwind, shadcn-style components on Radix, Framer Motion, Plotly, KaTeX, PDF.js
backend/    FastAPI, PyMuPDF, OpenAI Responses API, PostgreSQL through SQLAlchemy
supabase/   the database schema
```

- **The device comes first.** Each screen reads and writes a local store (`frontend/src/lib/store.ts`, IndexedDB). `lib/sync.ts` copies changes to the account in the background, and the newest change wins. So the app works as a guest and stays fast on slow connections. AI answers need a connection.
- **The AI key stays on the server.** The browser sends a task name and data to `/api/ai`. The backend builds the prompt from `backend/app/prompts.json` and streams the answer.
- **Answers with structure are checked.** Quizzes, cards and maps come back as JSON, are repaired where LaTeX broke it, and are validated in `lib/schemas.ts`.
- **Documents.** Search picks the pages that fit the question (`lib/search.ts`) and the prompt carries page numbers, so answers can cite them. Pages with formulas go to the AI as pictures.
- **Database access** goes through the backend only. Row level security is on with no policies, so Supabase's public keys can read nothing.

## Run it on your computer

You need Node 22 and Python 3.13.

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # put your OpenAI key in this file
uvicorn app.main:app --reload

cd ../frontend                # in a second terminal
npm install
cp .env.example .env.local
npm run dev                   # http://localhost:3000
```

Or everything at once: `docker compose up --build`.

Without any key the app still opens. Figures, notes, your own flashcards, the planner and progress work. The professor does not.

## Put it online

Type keys only into the hosts' own settings pages. Never put them in chat, code or Git.

1. **OpenAI.** Create a key and set a monthly spending limit.
2. **Supabase.** Create a project, open the SQL editor and run `supabase/migrations/0001_init.sql`. Copy the session pooler connection string.
3. **Clerk.** Create an application. You need the publishable key, the secret key and the Frontend API address.
4. **Backend** (Render, Railway, Fly or any Docker host): deploy `backend/` with its Dockerfile. Set `OPENAI_API_KEY`, `DATABASE_URL`, `CLERK_ISSUER` (the Frontend API address), `ALLOWED_ORIGINS` (your site's address) and `REQUIRE_AUTH=true`.
5. **Frontend** (Vercel): import the repository, choose `frontend` as the root directory, and set `NEXT_PUBLIC_API_URL` (the backend's address), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.

`backend/.env.example` lists all settings. `AI_PER_MINUTE`, `AI_PER_DAY` and `AI_PER_DAY_TOTAL` cap use. The per-minute count is kept in memory for each server process. Without a database the daily counts are too, and they start again when the server restarts.

### The free site on GitHub Pages

Each push to `main` runs `.github/workflows/pages.yml`, which builds `npm run site:bundle` and publishes it. It has no accounts, and all work stays on the visitor's device.

**The professor there is free, with no server and no cost.** Each visitor pastes their own free Google Gemini API key in **Settings → Free AI professor (Gemini)** (get one at https://aistudio.google.com/apikey, no card needed). The key is stored only in that browser's localStorage, is sent only to Google, and is never in the code or this repository. Answers come from the `gemini-flash-latest` model on the free tier, with the same prompts as the backend (`frontend/src/lib/prompt.ts`; `frontend/src/lib/prompts.json` is a copy of `backend/app/prompts.json`, and the prompt test fails if they drift). The free tier has per-minute and daily limits, and Google may use free-tier questions to improve its products.

Alternatively, host the backend, add `https://<you>.github.io` to its `ALLOWED_ORIGINS`, leave `REQUIRE_AUTH=false`, and set the repository variable `NEXT_PUBLIC_API_URL`. Anyone can then use your OpenAI credit within the daily caps, so set them low.

## Tests

```bash
cd backend  && TEST_DATABASE_URL=postgresql://… python -m pytest
cd frontend && npm run typecheck && npm test
cd frontend && TEST_DATABASE_URL=postgresql://… npm run e2e
```

The database must be an empty scratch one, since the tests wipe it. The end-to-end run drives the production build in a real browser at phone and desktop sizes, with a stand-in for OpenAI and Clerk (`backend/tests/stub.py`).

`node e2e/site.mjs` tests the GitHub Pages build after `npm run site:bundle`. `npm run preview:bundle` builds a static version for a claude.ai page, where Claude answers instead of OpenAI (`frontend/scripts/preview/`).

## Extend it

- **A language for the interface:** copy `frontend/src/lib/i18n/bn.ts`, translate it and register it in `index.ts`. A test fails while strings are missing.
- **A subject:** add topics to `frontend/src/lib/curriculum.ts`, with the topics each one needs first.
- **A way to ask the AI:** add a task to `backend/app/prompts.json` and, if it returns JSON, a schema to `lib/schemas.ts`. Then run `python -m tests.prompt_cases` in `backend`.
- **A figure:** add a component to `frontend/src/components/viz/Viz.tsx`, its shape to `vizSpec` in `lib/schemas.ts`, and a line to `viz` in `prompts.json` so the professor can use it.

## Limits to know about

- Tested with stand-ins only: a real OpenAI key, a real Clerk application, a real Supabase project and the Docker images have not been tried yet.
- Speech uses the browser's own voices. Bangla needs a Bangla voice on the device, and Firefox cannot listen.
- Reminders appear while the app is open in a tab. The calendar file covers the rest.
- PDF files stay on the device where they were added. Their text follows the account.
- The AI can be wrong. Check citations and results before relying on them.
- PyMuPDF is under the AGPL-3.0. If you run this as a public service, publish the source or buy a licence from Artifex. To avoid that, delete `backend/app/pdf.py`, its route and the package, and make `readPdfOnServer` return null. The browser then reads PDFs itself.
