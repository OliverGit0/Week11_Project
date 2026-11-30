# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

DevAnswers, a developer Q&A app: two independent npm packages with no root `package.json`. Both are ESM, plain JavaScript.

- `devanswers-backend/`: Express 5, Mongoose 8, JWT auth, Google Gemini for AI features
- `devanswers-frontend/`: React 19, Vite, Redux Toolkit, React Router 7, React-Bootstrap

## Commands

Run each from inside the relevant package directory.

```bash
# both packages
npm install
npm run dev        # backend: nodemon on :3000 (PORT); frontend: Vite
npm test           # vitest run

# single file / single test (either package)
npx vitest run tests/integration/vote.test.js
npx vitest run tests/integration/vote.test.js -t "upvote"

# backend only
npm run populate   # DESTRUCTIVE: wipes users, questions, answers, tags in MONGODB_URI, then seeds

# frontend only
npm run lint
npm run build
```

Backend config lives in `devanswers-backend/.env` (template: `.env.example`): `PORT`, `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRATION`, `GEMINI_API_KEY`.

## Guardrails

- Never read `devanswers-backend/.env`. `.claude/settings.json` denies it to the Read tool only, so don't `cat`, `grep` or `sed` it through Bash either. Get variable names from `.env.example`.
- `.claude/settings.json` pre-approves `npm run *`, which includes the destructive `npm run populate`. Run populate only when the user asks for it.

## Feature workflow

Project commands live in `.claude/commands/`. Features go through them in this order:

1. `/spec <name> — <description>` explores the code, asks clarifying questions, then writes `specs/NNN-kebab-name.md` (e.g. `specs/001-bookmarks.md`). No code at this stage.
2. `/plan-feature specs/NNN-name.md` writes `specs/NNN-name.plan.md` beside the spec. It orders the tasks bottom-up (model → service → controller → route → backend tests → frontend → wire-up → frontend tests), names the files for each task and ends with a checklist. No code at this stage.
3. Implement against the plan.
4. `/open-pr` pushes the branch and opens a PR with a conventional title (e.g. `feat: …`). The body has Summary (linking the spec), Changes (grouped by backend and frontend), Test plan and Screenshots sections.

Rules for new features:
- Reuse what exists before adding anything. For example, the question and answer `PUT` endpoints and `QUESTION_API.UPDATE` / `ANSWER_API.UPDATE` already exist.
- Backend changes keep the layering, the `{ success, message, data }` envelope and `createAppError`.
- Frontend data goes config → service → slice thunk → component. The direct service calls from components noted below are existing exceptions, not the pattern to copy.
- The existing backend and frontend suites must keep passing. Write tests first.

## Backend architecture

Request path: `src/routes` → `src/controllers` → `src/services` → `src/models`, all mounted under `/api`.

- Controllers only unpack `req` and shape the response as `{ success, message, data }`. Business logic and ownership checks belong in services. The update and delete services currently allow the author or any `isAdmin` user, and registration accepts `isAdmin` from the request body.
- Errors: throw `createAppError(message, statusCode)`. Controllers and `authHandler` are async with no try/catch, relying on Express 5 forwarding rejections to `middleware/errorHandler.js`.
- `main.js` (env, DB, listen) is separate from `src/app.js` (the Express app), so Supertest imports the app without starting a server. Environment variables are read lazily at request time; `dotenv.config()` in `main.js` runs after the imports are evaluated, so don't read `process.env` at module top level.
- `services/voteService.js` `handleVote(Model, ...)` is shared by questions and answers. `voteCount` is stored, not derived on read.
- Answers reference questions by `questionId`; questions don't list their answers. Question detail attaches `answers`, list endpoints attach `answerCount`, and question deletion removes answers manually.
- The API takes question `tags` as a comma-separated string, and services find or create `Tag` documents from it.
- List endpoints for questions and for a question's answers return **404 when empty**, while tag lists return an empty array.
- AI endpoints (`POST /questions/improve`, `POST /answers/summarize`) go through `utils/geminiClient.js`. Summarize uses the answers sent in the request body and requires at least 3.
- `app.js` rate-limits every route to 100 requests per 15 minutes per IP, including under test.

## Frontend architecture

- API layering: paths in `config/config.js` → functions in `services/*.js` using `api/axiosInstance.js` (base URL hardcoded to `http://localhost:3000/api`) → thunks or components. Services unwrap `res.data.data`.
- There is no auth interceptor: each authenticated service function takes a `token` argument and sets the header itself.
- Redux slices are in `reducers/` (`user`, `question`, `theme`). Question and auth flows go through thunks; tags, AI features and the sidebar call services directly from components into local state.
- `user.userInfo` (`token`, `userId`, `name`) is persisted in `localStorage`; theme persists under `darkMode`.
- `pages/Profile/Profile.jsx` bypasses `axiosInstance` and calls `USER_API.STATS` (`/auth/stats/:userId`), which the backend does not implement. Profile saving is simulated.

## Testing

Backend (`tests/unit`, `tests/integration`):
- Integration tests import `../setup.js`, which starts `mongodb-memory-server` (first run downloads a MongoDB binary). Unit tests mock models with `vi.mock`.
- Integration tests load `.env` for `JWT_SECRET` and `JWT_EXPIRATION`.
- Files run serially (`fileParallelism: false`).
- Known flakiness: the "sorted by createdAt descending" tests in `questions.test.js` and `tags.test.js` fail intermittently (observed 2026-11-29). One failure was a duplicate `Date.now()`-based tag name.

Frontend (`tests/unit`, `tests/integration`):
- jsdom with MSW. API mocks are in `tests/mocks/handlers.js` and `mockData.js`; add a handler there for any new endpoint.
- `npm run lint` currently reports existing errors in both `src/` and `tests/`. `npx eslint src` narrows to application code.
