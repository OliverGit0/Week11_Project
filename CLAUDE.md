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

- Controllers only unpack `req` and shape the response as `{ success, message, data }`. Business logic and ownership checks belong in services.
  - **Update** (`PUT /questions/:id`, `PUT /answers/:answerId`) is author-only.
  - **Delete** still allows the author or any `isAdmin` user.
  - Registration accepts `isAdmin` from the request body.
- The update services validate content before any database lookup, so failures come in the order 400 → 404 → 403. The question update returns the author and tags populated, and the title is stored trimmed. Descriptions and answer text are stored exactly as sent, so code indentation survives.
- `editedAt` (`Question` and `Answer`, default `null`) marks author edits and is set only by the update services. Don't use `updatedAt` for "edited": votes and the view-count increment on `GET /questions/:id` also change it.
- Errors: throw `createAppError(message, statusCode)`. Controllers and `authHandler` are async with no try/catch, relying on Express 5 forwarding rejections to `middleware/errorHandler.js`.
- `main.js` (env, DB, listen) is separate from `src/app.js` (the Express app), so Supertest imports the app without starting a server. Environment variables are read lazily at request time; `dotenv.config()` in `main.js` runs after the imports are evaluated, so don't read `process.env` at module top level.
- `services/voteService.js` `handleVote(Model, ...)` is shared by questions and answers. `voteCount` is stored, not derived on read.
- Answers reference questions by `questionId`; questions don't list their answers. Question detail attaches `answers`, list endpoints attach `answerCount`, and question deletion removes answers manually.
- The API takes question `tags` as a comma-separated string, and services find or create `Tag` documents from it.
- List endpoints for questions and for a question's answers return **404 when empty**, while tag lists and `GET /api/bookmarks` return an empty array.
- Bookmarks (`/api/bookmarks`, all authenticated) are a separate `Bookmark` collection with a unique `{ user, question }` index. A duplicate-key error (E11000) on save means "already saved" (200, not 500). Bookmarks of deleted questions are filtered out on read rather than deleted with the question.
- Question vote responses are only `{ upvotes, downvotes, voteCount }`, with no `_id`; answer vote responses do include `_id`.
- AI endpoints (`POST /questions/improve`, `POST /answers/summarize`) go through `utils/geminiClient.js`. Summarize uses the answers sent in the request body and requires at least 3.
- `app.js` rate-limits every route to 100 requests per 15 minutes per IP, including under test.

## Frontend architecture

- API layering: paths in `config/config.js` → functions in `services/*.js` using `api/axiosInstance.js` (base URL hardcoded to `http://localhost:3000/api`) → thunks or components. Services unwrap `res.data.data`.
- There is no auth interceptor: each authenticated service function takes a `token` argument and sets the header itself.
- Redux slices are in `reducers/` (`user`, `question`, `theme`, `bookmarks`). Question, auth and bookmark flows go through thunks; tags, AI features and the sidebar call services directly from components into local state.
- Reducers that handle `voteQuestion.fulfilled` must find the question with `action.meta.arg.question._id`, because the payload has no `_id`.
- `QuestionDetail` replaces the whole page with a spinner while `question.loading` is set, and with an error view while `question.error` is set. The edit thunks (`editQuestion`, `editAnswer`) therefore handle only `fulfilled`, merging the edited fields into the existing state rather than replacing it. Their forms track saving and failures themselves through `dispatch(...).unwrap()`. Follow the same pattern for any action taken on the question page.
- Edit affordances (`EditButton` pencil, `EditedIndicator`) appear only in `QuestionContent` and `AnswerList`, never in `QuestionCard` or other list views.
- `bookmarks` slice: `ids` drives every bookmark icon and `savedQuestions` is the profile list from the last fetch. `App.jsx` fetches bookmarks whenever a token is present, and the slice resets on `userSlice`'s `logout`. `toggleBookmark({ questionId, save })` takes its direction from `save`: Redux Toolkit dispatches `pending`, which flips `ids` optimistically, before the thunk body runs, so the body must not read the direction from state.
- Component tests build their own stores, usually with only `user` and `question`. Any selector a shared component uses must tolerate a missing slice and return a constant default, not a new `[]`/`{}`; see the selectors in `bookmarkSlice.js`.
- `user.userInfo` (`token`, `userId`, `name`) is persisted in `localStorage`; theme persists under `darkMode`.
- `pages/Profile/Profile.jsx` bypasses `axiosInstance` and calls `USER_API.STATS` (`/auth/stats/:userId`), which the backend does not implement. Profile saving is simulated.

## Testing

Backend (`tests/unit`, `tests/integration`):
- Integration tests import `../setup.js`, which starts `mongodb-memory-server` (first run downloads a MongoDB binary). Unit tests mock models with `vi.mock`.
- Integration tests load `.env` for `JWT_SECRET` and `JWT_EXPIRATION`.
- Files run serially (`fileParallelism: false`).
- Known flakiness (observed 2026-11-29 and 2026-11-30): three tests fail intermittently.
  - the "sorted by createdAt descending" tests in `questions.test.js` and `tags.test.js`
  - "should only return answers for the specified question" in `answers.test.js`

  Their helpers name tags `tag-${Date.now()}`, which collide on the unique tag name when created in the same millisecond, and records created in the same millisecond tie on `createdAt`. New tests should add a counter to generated names, as `bookmarks.test.js` does, and sort with an `_id` tiebreaker.
- Occasionally a whole integration file fails before running and all its tests are skipped, with `Port "…" already in use` from `mongodb-memory-server`. Each file starts its own in-memory MongoDB in `setup.js`, and a new instance can pick a port the previous file's instance hasn't released yet. Re-run; it is unrelated to the code under test. Seen 2 times in about 45 full runs on 2026-11-30.
- Keep each integration file under 100 requests, because the rate limit also applies under test.

Frontend (`tests/unit`, `tests/integration`):
- jsdom with MSW. API mocks are in `tests/mocks/handlers.js` and `mockData.js`; add a handler there for any new endpoint. New handlers must return the real API's response shape. The existing vote handlers return the whole question, `_id` included, which can hide bugs that only appear against the real API.
- Pages that fetch on mount (such as `Profile`) overwrite any preloaded state with the MSW response. Control their data with `server.use(...)` and use async `findBy…` queries.
- `QuestionContent` and `AnswerList` receive their data as props. To test that a save shows up on screen, render them from the store as `QuestionDetail` does; see the `FromStore` wrappers in their tests.
- The mock PUT handlers map `mockUsers` tokens to user ids and enforce authorship. In the mock data, `question-1` and `answer-2` belong to Alice (`user-1`), and `question-2` and `answer-1` belong to Bob (`user-2`).
- Profile's existing stats call logs MSW "unhandled request" warnings (`GET /auth/stats/...`). Those are expected.
- `npm run lint` currently reports existing errors in both `src/` and `tests/`. `npx eslint src` narrows to application code.
