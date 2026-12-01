# Spec 001: Bookmarks (saved questions)

Status: Draft · Feature 1 of 2 · Related: Feature 2 (author editing), which shares `QuestionContent.jsx` and the test mocks.

## Problem / motivation

Users find questions they want to come back to, such as an unanswered question they're following or a useful answer, but DevAnswers has no way to keep them. Today the only way back is searching the feed again. Bookmarks let a logged-in user save a question with one click and find all saved questions in one place on their profile.

No bookmark functionality exists in the backend or frontend. Everything below is new, apart from the reused pieces named in each section.

## User stories

1. As a logged-in user, I can save a question from the feed, a tag view or the question page, so I can return to it later.
2. As a logged-in user, I can unsave a question I saved earlier.
3. As a logged-in user, I can see at a glance whether a question is saved: the bookmark icon is filled when saved and outlined when not.
4. As a logged-in user, I see all my saved questions in a "Saved Questions" section on my profile, in the usual question-list layout, and can open any of them.
5. As a logged-in user with nothing saved, I see a friendly empty state instead of a blank section.
6. As a returning user with a stored session, my saved icons are correct as soon as the app loads, on any page, including a direct link to a question.
7. As an anonymous visitor, I see the bookmark control but am told to log in when I click it, the same way voting works.

## Acceptance criteria

Each criterion is checked by at least one test in the Test plan (B = backend, F = frontend).

**Backend**
- **AC-1** `POST /api/bookmarks/:questionId` with a valid token and an existing question creates a bookmark and returns **201**.
- **AC-2** Repeating AC-1 for the same user and question returns **200** and leaves exactly one bookmark document. This includes two requests sent at the same time.
- **AC-3** `DELETE /api/bookmarks/:questionId` removes the bookmark and returns **200**. Repeating it, or unsaving something that was never saved, also returns **200**.
- **AC-4** `GET /api/bookmarks` returns only the caller's saved questions, most recently saved first. Each item has the same shape as an item from `GET /api/questions`: `author` populated with `{ _id, name }`, `tags` populated, and `answerCount` set.
- **AC-5** `GET /api/bookmarks` returns **200** with `data: []` when the user has nothing saved. It never returns 404.
- **AC-6** All three endpoints return **401** without a valid token.
- **AC-7** Saving a question that doesn't exist returns **404** `"Question not found"`.
- **AC-8** A malformed `questionId` (for example `not-an-id`) returns **400** `"Invalid question ID"` on POST and DELETE.
- **AC-9** User A's saves and unsaves never change user B's list.
- **AC-10** A bookmark whose question has since been deleted is left out of `GET /api/bookmarks`, and the request still succeeds.

**Frontend**
- **AC-11** Every `QuestionCard` (feed, tag view, profile list) and the question page header (`QuestionContent`) show a bookmark button. It shows `FaRegBookmark` with `aria-pressed="false"` when the question isn't saved, and `FaBookmark` with `aria-pressed="true"` when it is.
- **AC-12** Clicking the button while logged in flips the icon **immediately**, before the server responds, and sends POST or DELETE. If the request fails, the icon reverts and the user is alerted.
- **AC-13** Clicking the button while logged out shows the alert `"You must be logged in to save a question."` and sends no request.
- **AC-14** Clicking the button inside a `QuestionCard` does not follow the card's title link.
- **AC-15** When the app starts with a stored token, `App.jsx` fetches the bookmarks, and saved questions show filled icons on any route, including `/question/:id`. After login the same thing happens without a reload.
- **AC-16** Logging out clears all bookmark state, and every icon turns to outline.
- **AC-17** On the profile, "Saved Questions" lists the saved questions through the existing `QuestionList`, with its search, sorts (Newest, Most Votes, Most Answers) and pagination.
- **AC-18** With nothing saved, the profile shows "No saved questions yet" plus a hint to use the bookmark icon.
- **AC-19** Unsaving from the profile list turns that card's icon to outline but **leaves the card in place**. The card is gone the next time the profile loads, and saving it again from the card works.
- **AC-20** Existing component tests, which build stores without a `bookmarks` slice, still pass. Components render outline icons in that case.

## API contract

There is a new router, `src/routes/bookmarks.js`, mounted at `/api/bookmarks` in `src/routes/index.js`. Every route uses `authenticate` from `middleware/authHandler.js`, and the user is always taken from `req.user.id`, never from the request body or URL. Responses use the standard `{ success, message, data }` envelope. Errors come from `createAppError` and are formatted by `errorHandler`.

### `GET /api/bookmarks`
Lists the caller's saved questions.

**200**
```json
{
  "success": true,
  "message": "Bookmarks fetched successfully",
  "data": [
    {
      "_id": "…", "title": "…", "description": "…",
      "tags": [{ "_id": "…", "name": "react" }],
      "author": { "_id": "…", "name": "Alice" },
      "upvotes": [], "downvotes": [], "voteCount": 3, "views": 10,
      "createdAt": "…", "updatedAt": "…",
      "answerCount": 2
    }
  ]
}
```
- `data` is ordered by bookmark `createdAt` descending, so the most recently saved comes first.
- Items are plain question objects with the same shape as `GET /api/questions` items. The response has no bookmark-level fields.
- Bookmarks whose question no longer exists are filtered out.
- With no bookmarks the response is `data: []`, still 200.

### `POST /api/bookmarks/:questionId`
Saves a question. The request has no body.

| Case | Status | `message` | `data` |
|---|---|---|---|
| Newly saved | 201 | `"Question saved successfully"` | `{ "questionId": "…", "saved": true }` |
| Already saved, including after a duplicate-key race | 200 | `"Question already saved"` | `{ "questionId": "…", "saved": true }` |
| Malformed `questionId` | 400 | `"Invalid question ID"` | none |
| Question doesn't exist | 404 | `"Question not found"` | none |
| No token, bad token, or user not found | 401 | the existing `authHandler` messages | none |

Users may save their own questions; there is no self-bookmark restriction.

### `DELETE /api/bookmarks/:questionId`
Unsaves a question. Unsaving is idempotent: whether the bookmark existed makes no difference, and the question doesn't need to exist, so a bookmark left behind by a deleted question can still be removed.

| Case | Status | `message` | `data` |
|---|---|---|---|
| Removed, or nothing to remove | 200 | `"Question removed from saved"` | `{ "questionId": "…", "saved": false }` |
| Malformed `questionId` | 400 | `"Invalid question ID"` | none |
| No token, bad token, or user not found | 401 | the existing `authHandler` messages | none |

### Backend layering
- **`routes/bookmarks.js`:** maps the three endpoints with `authenticate` and nothing else.
- **`controllers/bookmarkController.js`:** `getBookmarks`, `saveBookmark` and `unsaveBookmark` read `req.user.id` and `req.params.questionId`, call the service and shape the envelope. `saveBookmark` picks 201 or 200 from the service's `created` flag.
- **`services/bookmarkService.js`:**
  - `getBookmarksService(userId)`: find, sort by `createdAt` descending, populate `question` (with its `author: name` and `tags`), drop null questions, attach `answerCount`. Copy the pattern used in `questionService.getAllQuestionsService`, and leave that function unchanged.
  - `saveBookmarkService(userId, questionId)`: validate the ID (400), check that the question exists (404), create the bookmark, and treat a duplicate-key error (E11000) as "already saved". Returns `{ created }`.
  - `unsaveBookmarkService(userId, questionId)`: validate the ID (400), then `deleteOne({ user, question })`.

## Data model changes

**New model, `src/models/Bookmark.js`** (collection `bookmarks`):

| Field | Type | Options |
|---|---|---|
| `user` | `mongoose.Schema.Types.ObjectId` | `ref: "User"`, `required: true` |
| `question` | `mongoose.Schema.Types.ObjectId` | `ref: "Question"`, `required: true` |
| `createdAt` | `Date` | from schema option `timestamps: { createdAt: true, updatedAt: false }` |

- **Index:** `{ user: 1, question: 1 }` with `{ unique: true }`. This makes saving idempotent at the database level, and also serves the per-user lookup in `GET`, since `user` comes first in the index.
- **Unchanged:** `User.js`, `Question.js`, `Answer.js` and `Tag.js` get no schema changes.
- **`src/app.js`:** import `Bookmark` alongside the other models, the same way they are imported now.
- **`src/scripts/populate-db.js`:** add `Bookmark.deleteMany({})` to `clearExistingData`, so reseeding doesn't leave bookmarks pointing at deleted users and questions. No bookmarks are seeded.

## UI changes

### Endpoint config: `src/config/config.js` (edit)
Add `BOOKMARK_API` with `GET_ALL: "/bookmarks"`, `SAVE: (questionId) => …` and `UNSAVE: (questionId) => …`, both of which build `/bookmarks/:questionId`.

### Service: `src/services/bookmarkService.js` (new)
`getBookmarks(token)`, `saveBookmark(questionId, token)` and `unsaveBookmark(questionId, token)`. They use `axiosInstance`, send the `Authorization: Bearer` header, and return `res.data.data`, following the pattern in `services/answerService.js`.

### Redux slice: `src/reducers/bookmarkSlice.js` (new), registered as `bookmarks` in `src/store.js`
- **State:** `{ ids: [], savedQuestions: [], loading: false, error: null, pendingIds: [] }`.
- **`fetchBookmarks()` thunk:** reads the token from `getState().user.userInfo`.
  - **Fulfilled:** `savedQuestions` is set to the response, and `ids` to the response's `_id`s. Any ID currently in `pendingIds` keeps its optimistic value, so a toggle made while the fetch was in flight isn't overwritten.
  - **Rejected:** `ids` and `savedQuestions` are emptied, `error` is set, and nothing is alerted.
- **`toggleBookmark({ questionId, save })` thunk:** `save` is the target state, computed by the caller as `!isSaved`. The thunk POSTs when `save` is true and DELETEs when it is false. It must not decide the direction from `getState()` inside the thunk body: Redux Toolkit dispatches `pending`, which has already flipped `ids`, before the body runs. A `condition` option skips the call when the ID is already pending.
  - **Pending:** flips the ID in `ids` optimistically and adds it to `pendingIds`.
  - **Fulfilled:** removes the ID from `pendingIds`.
  - **Rejected:** flips the ID back and removes it from `pendingIds`.
  - A toggle never edits `savedQuestions`, which is what makes AC-19 hold.
- **`extraReducers`:**
  - On `userSlice`'s `logout` action, reset to the initial state.
  - On `voteQuestion.fulfilled` from `questionSlice`, update `voteCount`, `upvotes` and `downvotes` on the matching `savedQuestions` entry, so votes cast from the profile list show straight away. **Find the entry with `action.meta.arg.question._id`, not `action.payload._id`.** The backend's question vote response is only `{ upvotes, downvotes, voteCount }`, with no `_id`; see `questionController.js` `upvoteQuestion` and `downvoteQuestion`. That is why `questionSlice`'s own handler also matches on `meta.arg`. The MSW vote handlers return the whole question, `_id` included, so tests against the mocks would not catch a payload-based lookup.
  - Neither import creates a cycle.
- **Selectors (exported):** `selectBookmarkIds`, `selectIsBookmarked(state, questionId)`, `selectIsBookmarkPending(state, questionId)`, `selectSavedQuestions` and `selectBookmarksStatus`. Every selector reads `state.bookmarks?.…` and falls back to a **module-level constant** empty array or default object, never a new `[]`. That keeps existing test stores without the slice working (AC-20) and avoids react-redux's warning about selectors returning a new reference each time. Components only read bookmark state through these selectors.

### Component: `src/components/Shared/BookmarkButton.jsx` (new)
- **Props:** `questionId` and an optional `className`.
- **Login check:** when the user isn't logged in, alert as in AC-13 and stop. Like `VoteButtons`, it reads `state.user.userInfo` itself.
- **Click:** calls `preventDefault` and `stopPropagation`, then dispatches `toggleBookmark({ questionId, save: !isSaved })`. It is disabled while the ID is in `pendingIds`. If the dispatch is rejected, it alerts `"Couldn't update saved questions. Please try again."`.
- **Display:** `aria-pressed` reflects the saved state. `aria-label` and `title` are "Save question" or "Unsave question". The icon is `FaRegBookmark` or `FaBookmark`.

### Edits to existing components
- **`QuestionCard.jsx`:** add `BookmarkButton` to the right of the title row. Nothing else changes.
- **`QuestionContent.jsx`:** add `BookmarkButton` to the header card next to the title. **Feature 2 adds a pencil to the same header, so agree its layout once:** title on the left, actions (bookmark, then pencil) on the right.
- **`App.jsx`:** add a `useEffect` keyed on `state.user.userInfo?.token` that dispatches `fetchBookmarks()` when a token exists. No new routes.
- **`pages/Profile/Profile.jsx`:** add a "Saved Questions" card below the existing profile card. It is shown whether or not the profile is in edit mode.
  - **On mount** (authenticated): dispatch `fetchBookmarks()`, so the list is fresh on each visit, as AC-19 needs.
  - **While loading:** a small spinner.
  - **On error:** muted text, "Couldn't load saved questions."
  - **When empty:** "No saved questions yet", with the hint "Use the bookmark icon on any question to save it here."
  - **Otherwise:** `<QuestionList questions={savedQuestions} />`, unchanged.
  - **Left alone:** the existing stats call through raw `axios` and the simulated save are out of scope.
  - **Wording:** the new text must not include "cancel", which `profile.test.jsx` queries with `/cancel/i`.

`QuestionList.jsx` is **not** changed. The profile renders its own empty state, and the feed's sorts are kept as they are.

## Edge cases & error handling

| Case | Behaviour |
|---|---|
| Double-click or rapid toggling | The button is disabled while that question's request is pending, so only one request is in flight per question. |
| Two simultaneous saves (two tabs) | The unique index rejects the second; the service turns E11000 into 200 "already saved". |
| Question deleted after being saved | It is filtered out of `GET`. `DELETE` on it still returns 200. Saving it returns 404, the icon reverts and the user is alerted. |
| Stored token expired or invalid | The startup fetch gets a 401, the slice stays empty with nothing alerted, and icons show outline. A toggle attempt gets a 401: the icon reverts and the user is alerted. The app has no global expiry handling, and none is added here. |
| Startup fetch still in flight | Icons show outline until it resolves and then fill. This is acceptable, and no skeleton is shown. |
| Toggle made while a fetch is in flight | IDs in `pendingIds` keep their optimistic value when the fetch result arrives. |
| User switches accounts | Logout resets the slice. Login changes the token, which fires the `App.jsx` effect and loads the new user's bookmarks. |
| Unsaved card on the profile | It stays with an outline icon until the next profile load (AC-19). Saving it again simply flips it back. |
| Voting on a card in the profile list | The count updates through the `voteQuestion.fulfilled` handler in `bookmarkSlice`. |
| A `questionId` that is a valid ObjectId but unknown | POST returns 404; DELETE returns 200 and does nothing. |
| Rate limit (100 requests per 15 minutes per IP) | Bookmark calls count toward it. No special handling. |

## Out of scope

- Bookmarking answers.
- Folders, tags, notes, sharing or exporting of saved questions.
- Sorting the profile list by the date saved. The API returns that order, but the UI keeps the feed's sorts.
- Showing a "saved by N users" count.
- Deleting bookmarks when their question is deleted. Orphans are filtered on read instead, and `deleteQuestionService` is not touched.
- Fixing `Profile.jsx`'s stats endpoint, its raw `axios` usage, the simulated profile save, or `AnswerList`'s direct AI-service call.
- Handling expired tokens across the whole app.

## Test plan

Write tests first. All existing backend and frontend tests must keep passing. The two known-flaky "sorted by createdAt" backend tests are tracked separately.

### Backend: integration, `tests/integration/bookmarks.test.js` (new)
- **Setup:**
  - Import `../setup.js`.
  - Create two users through register and login, using `Date.now()` plus a counter for unique emails.
  - Clear `Bookmark` in `beforeEach`.
  - `await Bookmark.init()` in `beforeAll`, so the unique index exists before the duplicate tests run.
  - Keep the whole file under the limit of 100 requests per 15 minutes.
- **Cases:**
  - Save gives 201 and one document (AC-1).
  - Saving again gives 200 and still one document. Two `Promise.all` saves end with one document, and both responses succeed (AC-2).
  - Unsave gives 200 and no documents. Unsaving again gives 200. Unsaving something never saved gives 200 (AC-3).
  - `GET` returns the caller's items, most recently saved first. Each item has `author.name`, populated `tags[].name` and the right `answerCount` (AC-4).
  - `GET` with nothing saved gives 200 and `[]` (AC-5).
  - 401 on all three endpoints with no token, and with a bad token (AC-6).
  - Saving an unknown ObjectId gives 404 `"Question not found"` (AC-7).
  - `not-an-id` gives 400 `"Invalid question ID"` on POST and DELETE (AC-8).
  - After user A saves Q1 and user B saves Q2, each `GET` returns only its own question. A unsaving Q2 doesn't affect B (AC-9).
  - Save, then delete the question as its author with `DELETE /api/questions/:id`: `GET` gives 200 without it, and `DELETE /api/bookmarks/:id` gives 200 (AC-10).

### Backend: unit (new)
- **`tests/unit/services/bookmarkService.test.js`:** `vi.mock` the `Bookmark`, `Question` and `Answer` models.
  - Saving: an invalid ID throws 400. A missing question throws 404. The created path returns `{ created: true }`. A mocked E11000 rejection returns `{ created: false }`. Any other database error is passed on unchanged.
  - Unsaving: an invalid ID throws 400, and `deleteOne` is called with `{ user, question }`.
  - Listing: the query uses the sort and populate described above, null questions are dropped, and `answerCount` is attached.
- **`tests/unit/controllers/bookmarkController.test.js`:** mock the service. Check the 201 vs 200 status and the envelope for save, the envelope for unsave and get, and that `req.user.id` and `req.params.questionId` are passed through.

### Frontend: unit (new or added)
- **`tests/unit/reducers/bookmarkSlice.test.js` (new):**
  - `fetchBookmarks` fulfilled sets `ids` and `savedQuestions`, and keeps pending IDs. Rejected empties both and sets `error`.
  - `toggleBookmark` pending sets the ID's membership in `ids` to `meta.arg.save` and adds it to `pendingIds`. Fulfilled clears the pending entry. Rejected sets the membership back to `!meta.arg.save`.
  - With MSW, `save: true` sends a POST and `save: false` sends a DELETE.
  - A toggle never changes `savedQuestions`.
  - `logout` resets the slice.
  - `voteQuestion.fulfilled` updates the matching saved entry. Build the action by hand with a payload of **only** `{ upvotes, downvotes, voteCount }`, as the real backend returns it, and the question in `meta.arg`. Assert that the matching entry is updated and the others are not.
  - Each selector, given a state with no `bookmarks` key, returns its default, and returns the **same reference** on repeated calls.
- **`tests/unit/components/BookmarkButton.test.jsx` (new):**
  - Outline with `aria-pressed="false"` vs filled with `aria-pressed="true"` (AC-11).
  - The click flips state at once, then calls the MSW handler (AC-12). On a handler error the icon reverts and the user is alerted.
  - Logged out: an alert and no request (AC-13).
  - Inside a `Link`, the click doesn't navigate (AC-14).
  - Disabled while pending.
- **`QuestionCard.test.jsx` and `QuestionContent.test.jsx` (add cases only):**
  - A "Save question" button renders with the existing stores, which have no `bookmarks` slice (AC-20).
  - With a store containing `bookmarks.ids = ['q1']`, it renders pressed.
- **`profile.test.jsx` (add cases only):**
  - The empty state text appears (AC-18).
  - Given a store with `bookmarks.savedQuestions`, the titles render through `QuestionList` (AC-17).
  - Unsaving a card leaves it rendered with an outline icon (AC-19).
  - Existing cases still pass against a store with only `user`.
- **`tests/unit/store/store.test.js` (add case):** the state has a `bookmarks` property with the initial shape.

### Frontend: integration (new)
- **`tests/integration/bookmarkFlow.test.jsx`:** Redux plus MSW, with no rendering, following `questionFlow.test.jsx`.
  - Fetch fills `ids`.
  - Saving issues a POST and keeps the ID.
  - Unsaving issues a DELETE and removes the ID.
  - A save rejected with 404 reverts.
  - `logoutUser()` clears the slice (AC-16).

### Mocks (edit)
- **`tests/mocks/handlers.js`:** add `GET /bookmarks`, `POST /bookmarks/:questionId` (201, or 404 for an unknown ID) and `DELETE /bookmarks/:questionId` (200).
- **`tests/mocks/mockData.js`:** add `mockBookmarks`, a subset of `mockQuestions` that includes `answerCount`.
- The `GET` handler also keeps `profile.test.jsx`'s mount-time fetch from logging unhandled-request warnings.

### Manual verification (running app)
1. Seed with `npm run populate`, then start both apps with `npm run dev` in each package.
2. As user A, save two questions from the feed and one from a question page. Each icon fills at once.
3. Reload `/question/:id` directly: the icon is filled on first render after the fetch (AC-15).
4. The profile lists all three, and the sorts and search work.
5. Unsave one there: its card stays with an outline icon. Revisit the profile: that card is gone (AC-19).
6. Log out: all icons are outline. Clicking one alerts the login message (AC-13, AC-16).
7. Log in as user B: none of A's saves appear, and B's profile shows the empty state (AC-9, AC-18).
8. Run `npm test` in both packages and `npx eslint src` in the frontend: no new failures or lint errors.
