# Plan: Spec 001 Bookmarks

Source spec: [`001-bookmarks.md`](./001-bookmarks.md). "AC-n" refers to the spec's acceptance criteria.

Steps follow the `/plan-feature` order (backend, then frontend). Two notes on that order:
- **Tests first.** `CLAUDE.md` asks for tests first. The test files in steps 5 and 10 are listed one by one so that each can be written *before* the code it covers. Write the step 5 integration file before steps 1–4, and the step 10 slice and button tests before steps 6 and 8.
- **Slice before service.** The slice (step 6) imports the frontend service (step 7). Create the step 7 files first, or in the same sitting, or the slice won't compile.

## Step 0: Baseline
- Create the branch `feat/001-bookmarks` from `main`.
- Record the current results:
  - backend `npm test`: 233 of 234 pass; the `tags.test.js` "sorted by createdAt descending"
    test is intermittently flaky (same-millisecond timestamps), failing on some runs
  - frontend `npm test`: 167 pass, 2 skipped
  - frontend `npx eslint src`: 2 errors, 3 warnings

  Later steps are compared against these numbers.

---

## Backend

### Step 1: Model
- **Create `devanswers-backend/src/models/Bookmark.js`.**
  - Fields: `user` (an ObjectId with `ref: "User"`, required) and `question` (an ObjectId with `ref: "Question"`, required).
  - Schema option: `timestamps: { createdAt: true, updatedAt: false }`.
  - Index: `{ user: 1, question: 1 }` with `{ unique: true }`.
  - Default export: `mongoose.model("Bookmark", …)`, the same style as `Answer.js`.
- **Edit `src/app.js`:** import `Bookmark` alongside the four existing model imports.
- **Edit `src/scripts/populate-db.js`:** import `Bookmark` and add `Bookmark.deleteMany({})` to the `Promise.all` in `clearExistingData`. No bookmarks are seeded.

### Step 2: Service
**Create `src/services/bookmarkService.js`.** It imports `Bookmark`, `Question`, `Answer`, `mongoose` and `createAppError`.
- **`assertValidQuestionId(questionId)`** (private): if `mongoose.isValidObjectId` returns false, throw `createAppError("Invalid question ID", 400)`.
- **`getBookmarksService(userId)`:**
  - Query: `Bookmark.find({ user: userId })`, sorted by `createdAt` descending.
  - Populate `question`, and within it `author` (`name` only) and `tags`.
  - Drop entries whose `question` is `null`.
  - Map each to `{ ...question.toObject(), answerCount }`, with `answerCount` from `Answer.countDocuments({ questionId })`. This is the same pattern as `questionService.getAllQuestionsService`, which stays unchanged.
  - Return `[]` when there are no bookmarks, never a 404.
- **`saveBookmarkService(userId, questionId)`:**
  1. Check the ID with `assertValidQuestionId`.
  2. If `Question.exists({ _id: questionId })` finds nothing, throw `createAppError("Question not found", 404)`.
  3. Call `Bookmark.create({ user, question })` and return `{ created: true }`.
  4. If that fails with `error.code === 11000` (duplicate key), return `{ created: false }`. Re-throw any other error.
- **`unsaveBookmarkService(userId, questionId)`:** check the ID with `assertValidQuestionId`, then `Bookmark.deleteOne({ user: userId, question: questionId })`. It doesn't check that the question exists (spec: unsaving is idempotent).

### Step 3: Controller
**Create `src/controllers/bookmarkController.js`.** All three are async functions without try/catch, the same as the existing controllers, so Express 5 passes errors on.
- **`getBookmarks`:** returns 200 with `"Bookmarks fetched successfully"` and the list as `data`.
- **`saveBookmark`:** reads `req.user.id` and `req.params.questionId`.
  - Created: 201 with `"Question saved successfully"`.
  - Otherwise: 200 with `"Question already saved"`.
  - `data` is `{ questionId, saved: true }` in both cases.
- **`unsaveBookmark`:** returns 200 with `"Question removed from saved"` and `{ questionId, saved: false }`.

### Step 4: Route
- **Create `src/routes/bookmarks.js`:** `GET /`, `POST /:questionId` and `DELETE /:questionId`, each behind `authenticate`.
- **Edit `src/routes/index.js`:** add `router.use('/bookmarks', bookmarksRouter)`.

### Step 5: Backend tests
- **`tests/unit/services/bookmarkService.test.js` (new):**
  - Mock `Bookmark`, `Question` and `Answer` with `vi.mock`.
  - Cases follow the spec's test plan: 400 for a bad ID, 404 for a missing question, the created path, E11000 returning `{ created: false }`, other errors re-thrown, `deleteOne` arguments, and the list's sort, populate, null filtering and `answerCount`.
  - The mocks must support the `find().sort().populate()` chain.
- **`tests/unit/controllers/bookmarkController.test.js` (new):**
  - Mock the service, using the same `req`/`res` mocks as `answerController.test.js`.
  - Check 201 vs 200 on save, the envelope for all three, and that the user ID and question ID are passed through.
- **`tests/integration/bookmarks.test.js` (new):**
  - Import `../setup.js`.
  - Register and log in two users with unique emails (`Date.now()` plus a counter).
  - `await Bookmark.init()` in `beforeAll`, and `Bookmark.deleteMany({})` in `beforeEach`.
  - Cover AC-1 to AC-10 as listed in the spec. AC-10 deletes the question through `DELETE /api/questions/:id` as its author.
  - Keep the file under 100 requests, because of the rate limiter.
- **Run:**
  1. `npx vitest run tests/unit/services/bookmarkService.test.js tests/unit/controllers/bookmarkController.test.js tests/integration/bookmarks.test.js`
  2. then the full `npm test`, which should match the baseline plus the new tests
- **Commit:** `feat(backend): bookmarks API`.

---

## Frontend

### Step 6: Redux slice
**Create `devanswers-frontend/src/reducers/bookmarkSlice.js`** with `name: "bookmarks"` and initial state `{ ids: [], savedQuestions: [], loading: false, error: null, pendingIds: [] }`.

- **`fetchBookmarks` thunk:** takes no argument. It gets the token from `getState().user.userInfo?.token`, calls `getBookmarks(token)`, and uses `rejectWithValue` with the same error-message fallback style as `questionSlice`.
- **`toggleBookmark` thunk: `toggleBookmark({ questionId, save })`.** `save` is the target state, and the **caller** computes it as `!isSaved`. **Do not decide POST vs DELETE from `getState()` inside the thunk body.** Redux Toolkit dispatches `pending` before the body runs, and `pending` has already flipped `ids`, so the body would choose the opposite request. The body calls `saveBookmark` when `save` is true and `unsaveBookmark` otherwise.
  - **`condition` option:** returns `false` when `questionId` is already in `pendingIds`, so a second click is skipped before any request is sent.
- **`extraReducers`:**
  - **`fetchBookmarks.pending`:** `loading: true`, `error: null`.
  - **`fetchBookmarks.fulfilled`:** `savedQuestions` is set to the payload, and `ids` to the payload's `_id`s. For each ID in `pendingIds`, keep its current optimistic membership in `ids`.
  - **`fetchBookmarks.rejected`:** `ids` and `savedQuestions` are emptied, `error` is set, and `loading` is false.
  - **`toggleBookmark.pending`:** add or remove `meta.arg.questionId` in `ids` according to `meta.arg.save`, and add it to `pendingIds`.
  - **`toggleBookmark.fulfilled`:** remove the ID from `pendingIds`.
  - **`toggleBookmark.rejected`:** set the ID's membership in `ids` back to `!meta.arg.save`, and remove it from `pendingIds`.
  - **`logout`** (imported from `./userSlice`, the action `logoutUser()` dispatches): return the initial state.
  - **`voteQuestion.fulfilled`** (imported from `./questionSlice`): find the entry with **`action.meta.arg.question._id`**, because the question vote payload has no `_id`, and copy `upvotes`, `downvotes` and `voteCount` onto it.
- **Selectors (exported):** `selectBookmarkIds`, `selectIsBookmarked(state, id)`, `selectIsBookmarkPending(state, id)`, `selectSavedQuestions` and `selectBookmarksStatus` (returns `{ loading, error }`).
  - Each reads `state.bookmarks?.…`.
  - Defaults are **module-level constants** (`EMPTY_IDS`, `EMPTY_QUESTIONS`, `DEFAULT_STATUS`).
  - Every selector returns either a primitive or a stable reference.
- **Edit `src/store.js`:** add `bookmarks: bookmarkReducer`.

### Step 7: Frontend service and config
- **Edit `src/config/config.js`:** add `BOOKMARK_API = { GET_ALL: "/bookmarks", SAVE: (questionId) => …, UNSAVE: (questionId) => … }`.
- **Create `src/services/bookmarkService.js`:** `getBookmarks(token)`, `saveBookmark(questionId, token)` (a POST with an empty body `{}`) and `unsaveBookmark(questionId, token)`.
  - Each sends the `Authorization: Bearer` header and returns `res.data.data`, the same as `services/answerService.js`.
  - `getBookmarks` falls back to `|| []`.

### Step 8: Component
**Create `src/components/Shared/BookmarkButton.jsx`.**
- **Props:** `questionId` and `className`.
- **Reads:** `state.user.userInfo` (like `VoteButtons`), plus `selectIsBookmarked` and `selectIsBookmarkPending`.
- **`handleClick(e)`:**
  1. Call `e.preventDefault()` and `e.stopPropagation()`.
  2. If the user isn't logged in, alert `"You must be logged in to save a question."` and return.
  3. Otherwise `await dispatch(toggleBookmark({ questionId, save: !isSaved }))`.
  4. If the result matches `toggleBookmark.rejected`, alert `"Couldn't update saved questions. Please try again."`. A skipped toggle (blocked by `condition`) is not rejected and gets no alert.
- **Render:** a react-bootstrap `Button` with `variant="link"` and these attributes:
  - `aria-pressed`
  - `aria-label` and `title`: "Save question" or "Unsave question"
  - `disabled` while pending
  - the icon `FaBookmark` or `FaRegBookmark` (both confirmed present in `react-icons/fa`)
- **Styling:** placement and colour classes go in `QuestionCard.css` and `QuestionContent.css`. `VoteButtons` has no CSS file of its own either.

### Step 9: Wire-up
- **`src/components/Question/QuestionCard.jsx`:** wrap the title row in a `d-flex justify-content-between align-items-start` container, with the `Link` on the left and `<BookmarkButton questionId={question._id} />` on the right. Nothing else changes.
- **`src/components/Question/QuestionContent.jsx`:** do the same in the header card: title on the left, an actions group on the right holding `BookmarkButton`. Feature 2 adds its pencil to that same group later.
- **`src/App.jsx`:** add `useDispatch` and a selector for `state.user.userInfo?.token`, with `useEffect(() => { if (token) dispatch(fetchBookmarks()); }, [token, dispatch])`. `main.jsx` already wraps `App` in `Provider`.
- **`src/pages/Profile/Profile.jsx`:**
  - **Mount fetch:** a new `useEffect` keyed on `isAuthenticated` and `dispatch` that dispatches `fetchBookmarks()` when the user is logged in. It must pass `exhaustive-deps`. Leave the existing stats effect alone.
  - **New card:** a "Saved Questions" `Card` after the profile card, outside the `isEditing` conditionals, with these states:
    - loading: a `Spinner`
    - error: muted "Couldn't load saved questions."
    - empty: "No saved questions yet" plus the hint "Use the bookmark icon on any question to save it here."
    - otherwise: `<QuestionList questions={savedQuestions} />`
  - **Wording:** don't use the word "cancel" in any of it.
- **Don't edit `QuestionList.jsx`.**

### Step 10: Frontend tests
- **`tests/mocks/mockData.js`:** add `mockBookmarks`, made of `mockQuestions[0]` and `mockQuestions[1]`, both with `answerCount`.
- **`tests/mocks/handlers.js`:** add these handlers:
  - `GET /bookmarks`: returns `{ data: mockBookmarks }`
  - `POST /bookmarks/:questionId`:
    - unknown ID: 404 `"Question not found"`
    - otherwise: 201 with `{ data: { questionId, saved: true } }`
  - `DELETE /bookmarks/:questionId`: 200 with `{ data: { questionId, saved: false } }`
- **`tests/unit/reducers/bookmarkSlice.test.js` (new):**
  - Reducer cases come straight from the spec.
  - The vote case is built by hand: the payload is only `{ upvotes, downvotes, voteCount }` and the question is in `meta.arg`.
  - A `toggleBookmark` test dispatches against a real store with MSW. It checks that `save: true` sends a **POST** and `save: false` sends a **DELETE**, which guards against the pending-order pitfall from step 6.
  - Selectors called on `{}` return defaults that are the same reference on repeated calls (`toBe`).
- **`tests/unit/components/BookmarkButton.test.jsx` (new):**
  - Covers AC-11 to AC-14, plus the disabled-while-pending state.
  - Stub alerts with `vi.spyOn(window, 'alert').mockImplementation(() => {})`.
  - For AC-14, render inside `MemoryRouter` with a `Link` wrapper and assert the location didn't change.
- **`QuestionCard.test.jsx` and `QuestionContent.test.jsx` (add cases only):**
  - With the existing store, the "Save question" button renders unpressed (AC-20).
  - With a store that adds `bookmarks` with `preloadedState.bookmarks.ids = ['q1']`, it renders pressed.
- **`tests/unit/pages/profile.test.jsx` (add cases only):**
  - Profile fetches on mount, so the MSW result **replaces** any preloaded `savedQuestions`.
  - Empty-state test: `server.use(http.get(…/bookmarks, () => HttpResponse.json({ data: [] })))`, then `findByText(/no saved questions yet/i)`.
  - List test: the default handler, then `findByText` on the `mockBookmarks` titles.
  - AC-19: click "Unsave question" on a card, then assert the card is still there with `aria-pressed="false"`.
  - New cases use a store with the real `bookmarks` reducer. Existing cases stay as they are.
- **`tests/unit/store/store.test.js` (add case):** `state.bookmarks` exists with the initial shape.
- **`tests/integration/bookmarkFlow.test.jsx` (new):** follows the `answerFlow.test.jsx` store pattern, with a stub `user` and the real `bookmarks` reducer.
  - Fetch, save and keep, unsave and remove, a 404 that reverts.
  - `logoutUser()` resets the slice (AC-16).
- **Run:**
  1. the new and changed files one at a time with `npx vitest run <file>`
  2. then the full `npm test`, which should be 167 passing plus the new tests
  3. then `npx eslint src`, which must show no new errors or warnings beyond the baseline
- **Commit:** `feat(frontend): bookmark button, saved questions on profile`.

---

## Step 11: Docs and final verification
- **Edit `CLAUDE.md`:**
  - Add `bookmarks` to the list of slices.
  - Note that `/api/bookmarks` returns `[]` when empty, an exception to the 404-when-empty rule.
  - Add the warning: "Question vote responses have no `_id`; match on `meta.arg`. The MSW vote mocks return more than the real API."
- **Manual check:** run the spec's manual verification steps 1–8 against the running app.
- **Open the PR:** `/open-pr`, with title `feat: bookmarks (saved questions)` and a body that links `specs/001-bookmarks.md`.

---

## Checklist
- [ ] 0. Branch `feat/001-bookmarks` created and baseline recorded (backend, frontend, eslint)
- [ ] 1. `models/Bookmark.js` created, with unique `{ user, question }` index and `createdAt` only
- [ ] 1. `app.js` imports `Bookmark`
- [ ] 1. `populate-db.js` clears `Bookmark`
- [ ] 2. `bookmarkService.js`: `assertValidQuestionId`, `getBookmarksService`, `saveBookmarkService`, `unsaveBookmarkService`
- [ ] 3. `bookmarkController.js`: `getBookmarks`, `saveBookmark` (201 or 200), `unsaveBookmark`
- [ ] 4. `routes/bookmarks.js` created and mounted in `routes/index.js`
- [ ] 5. Unit tests: `bookmarkService.test.js`, `bookmarkController.test.js`
- [ ] 5. Integration test: `bookmarks.test.js` (AC-1 to AC-10)
- [ ] 5. Backend suite green apart from the known flaky pair; backend committed
- [ ] 7. `config.js` `BOOKMARK_API`; `services/bookmarkService.js` (create before the slice)
- [ ] 6. `bookmarkSlice.js`: thunks, with `toggleBookmark` taking an explicit `save` and using `condition`
- [ ] 6. `bookmarkSlice.js`: reducers, including `logout` and the `voteQuestion` handler via `meta.arg`
- [ ] 6. `bookmarkSlice.js`: missing-slice-safe selectors with constant defaults
- [ ] 6. `store.js` registers `bookmarks`
- [ ] 8. `BookmarkButton.jsx`: login check, stops the click reaching the card link, `aria-pressed`, disabled while pending, failure alert
- [ ] 9. `QuestionCard.jsx` and `QuestionContent.jsx` include `BookmarkButton`, with CSS placement
- [ ] 9. `App.jsx` fetches on token change
- [ ] 9. `Profile.jsx` Saved Questions section: loading, error, empty and list states
- [ ] 10. MSW handlers and `mockBookmarks` added
- [ ] 10. `bookmarkSlice.test.js` and `BookmarkButton.test.jsx`
- [ ] 10. Cases added to `QuestionCard`, `QuestionContent`, `profile` and `store` tests
- [ ] 10. `bookmarkFlow.test.jsx`
- [ ] 10. Frontend suite green and `eslint src` no worse than baseline; frontend committed
- [ ] 11. `CLAUDE.md` updated; manual verification done; PR opened
