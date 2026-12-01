# Spec 002: Author editing of questions and answers

Status: Draft · Feature 2 of 2 · Related: [Spec 001 Bookmarks](./001-bookmarks.md), which shares the `QuestionContent.jsx` header and the test mocks.

## Problem / motivation

Authors can't fix typos, add missing detail or correct tags after posting. The backend already has update endpoints, but they have four gaps:
1. Admins can edit anyone's post.
2. Nothing records that a post was edited.
3. Blank or missing content is accepted or causes a 500.
4. The question update returns unpopulated tags and author.

The frontend has no way to edit at all. This feature closes those gaps and adds inline editing on the question page. A post that has been edited shows an "edited" indicator.

**Reused as-is:**
- `PUT /api/questions/:id` and `PUT /api/answers/:answerId`, with their routes, controllers and `authenticate`.
- `QUESTION_API.UPDATE` and `ANSWER_API.UPDATE` in `src/config/config.js`.

Routes, controllers and endpoint config do not change.

## User stories

1. As the author of a question, I see a small pencil on my question's page. Clicking it lets me change the title, description and tags in a form filled with the current content.
2. As the author of an answer, I see a pencil next to my answer on the question page. Clicking it lets me change the answer text in place.
3. As an author, my saved changes appear immediately, with no page reload.
4. As an author, I can cancel an edit and nothing changes.
5. As an author, I can't save a blank title, description or answer, or a question with no tags.
6. As any reader, I can see that a post has been edited. Posts that were never edited show no indicator.
7. As a user who isn't the author, including an admin, I never see a pencil on someone else's post, and the server rejects my edit if I call the API directly.

## Acceptance criteria

B = backend test, F = frontend test.

**Backend**
- **AC-1** `PUT /api/questions/:id` by the author with a valid body returns **200** and saves the change. In `data`, `author` is `{ _id, name }`, `tags` is the populated tag documents (with `name`), and `editedAt` is a date.
- **AC-2** `PUT /api/answers/:answerId` by the author with a valid body returns **200** and saves the change. In `data`, `answerText` is updated, `author` is `{ _id, name }` and `editedAt` is a date.
- **AC-3** A PUT from anyone other than the author returns **403**, **including an admin who isn't the author**. The messages are the existing `"Not authorized to update this question"` and `"Not authorized to update this answer"`. The stored document, including `editedAt`, is unchanged.
- **AC-4** Missing or blank content returns **400** and saves nothing. "Blank" means empty after trimming. The messages are:
  - `"Title is required"`
  - `"Description is required"`
  - `"At least one tag is required"`: `tags` is missing, not a string, or has no non-empty entries (e.g. `""`, `" , "`)
  - `"Answer text is required"`

  A missing `tags` field must return 400, not the current 500.
- **AC-5** When editing, tags are parsed by trimming each entry, dropping empty entries and removing duplicates while keeping the first one's position. For example, `"react, , react ,hooks"` stores exactly the tags `react` and `hooks`, in that order.
- **AC-6** `editedAt` is `null` (or missing) on a post that has never been edited. Voting on a question or answer and viewing a question (`GET /api/questions/:id`) **do not** change it. Only a successful PUT sets it.
- **AC-7** The existing 401 (no token) and 404 (unknown ID) behaviour of both PUT endpoints is unchanged.

**Frontend**
- **AC-8** On `/question/:id`, the question's author sees a pencil button (`aria-label="Edit question"`) in the header actions group, after the bookmark button. Other users and anonymous visitors don't see it.
- **AC-9** Each answer written by the logged-in user shows a pencil button (`aria-label="Edit answer"`). Other answers don't.
- **AC-10** `QuestionCard`, which is used in the feed, tag views and the Spec 001 saved list, **never** shows an edit button or the edited indicator, even for the author.
- **AC-11** Clicking the question pencil opens a form filled with the current title, description and tags (tag names joined with `", "`). Clicking an answer pencil opens a textarea with the current answer text.
- **AC-12** **Save** is disabled while a required field is blank or the tags field yields no tags. The matching message from AC-4 shows under the field. Save is also disabled while nothing differs from the current content.
- **AC-13** Saving sends the PUT, closes the form and shows the new content and the edited indicator **immediately**. There is no reload, and the page doesn't swap to a spinner or error view.
- **AC-14** **Cancel** closes the form and discards changes. Opening it again shows the saved content.
- **AC-15** If the save fails (for example with 400, 401, 403 or 404), the form stays open with the user's input, shows the server's message in an inline alert, and the rest of the page keeps working.
- **AC-16** The edited indicator ("Edited {date}") appears on the question header and on edited answers **only** when `editedAt` is set.
- **AC-17** All existing frontend tests pass without changes.

## API contract

Both endpoints already exist. Only the behaviour listed below changes.

### `PUT /api/questions/:id` (auth: `authenticate`, author only)

Request body (all three fields required, all strings):
```json
{ "title": "How do I…", "description": "…", "tags": "react, hooks" }
```

**200**
```json
{
  "success": true,
  "message": "Question updated successfully",
  "data": {
    "_id": "…", "title": "How do I…", "description": "…",
    "tags": [{ "_id": "…", "name": "react", "createdAt": "…" }, { "_id": "…", "name": "hooks", "createdAt": "…" }],
    "author": { "_id": "…", "name": "Alice" },
    "upvotes": [], "downvotes": [], "voteCount": 3, "views": 12,
    "editedAt": "2026-11-30T10:15:00.000Z",
    "createdAt": "…", "updatedAt": "…"
  }
}
```
The response includes no `answers` or `answerCount`. The client keeps those from its own state.

| Case | Status | `message` |
|---|---|---|
| Success | 200 | `"Question updated successfully"` (unchanged) |
| Blank or missing `title` | 400 | `"Title is required"` |
| Blank or missing `description` | 400 | `"Description is required"` |
| Missing, non-string or empty `tags` | 400 | `"At least one tag is required"` |
| Unknown ID | 404 | `"Question not found"` (unchanged) |
| Not the author (including admins) | 403 | `"Not authorized to update this question"` (unchanged message, stricter rule) |
| No token or bad token | 401 | existing `authHandler` messages |

### `PUT /api/answers/:answerId` (auth: `authenticate`, author only)

Request body: `{ "answerText": "…" }` (required, string).

**200**
```json
{
  "success": true,
  "message": "Answer updated successfully",
  "data": {
    "_id": "…", "questionId": "…", "answerText": "…",
    "author": { "_id": "…", "name": "Alice" },
    "upvotes": [], "downvotes": [], "voteCount": 1,
    "editedAt": "2026-11-30T10:20:00.000Z",
    "createdAt": "…", "updatedAt": "…"
  }
}
```

| Case | Status | `message` |
|---|---|---|
| Success | 200 | `"Answer updated successfully"` (unchanged) |
| Blank or missing `answerText` | 400 | `"Answer text is required"` |
| Unknown ID | 404 | `"Answer not found"` (unchanged) |
| Not the author (including admins) | 403 | `"Not authorized to update this answer"` (unchanged message, stricter rule) |
| No token or bad token | 401 | existing `authHandler` messages |

### Order of checks (both endpoints)
1. 401 from `authenticate`.
2. 400 from content validation. This needs no database access.
3. 404 if the document isn't found.
4. 403 if the caller isn't the author.
5. Update.

### Service changes (no route or controller changes)
**`services/questionService.js` `updateQuestionService(id, title, description, tags, loggedInUser)`:**
- **Validation:** check content as in AC-4 and throw `createAppError(…, 400)` on failure.
- **Ownership:** remove the `&& !loggedInUser.isAdmin` clause, so ownership is `question.author.toString() !== loggedInUser.id.toString()`.
- **Tags:** parse them as in AC-5, then use the existing find-or-create loop.
- **Update:** call `Question.findByIdAndUpdate(id, { title: title.trim(), description, tags: tagIds, editedAt: new Date() }, { new: true })` **chained with** `.populate({ path: "author", select: "name" }).populate("tags")`, the same style as `getAllQuestionsService`.
  - The options argument stays exactly `{ new: true }`, because the existing unit test asserts it. Validation is done in the service, not with `runValidators`.
  - Keep the existing null check after the update, which throws 404.

**`services/answerService.js` `updateAnswerService(answerId, answerText, loggedInUser)`:**
- **Validation:** throw 400 `"Answer text is required"` when `answerText` is missing, not a string, or blank.
- **Ownership:** remove the `isAdmin` clause, so the author is the only one allowed.
- **Update:** set `answer.answerText = answerText` and `answer.editedAt = new Date()`, then `save()`. Then return the populated answer as the code does today.

**Not changed:** `deleteQuestionService` and `deleteAnswerService` keep the admin override. Deletion is out of scope.

**Whitespace:** the title is stored trimmed. The description and answer text are stored exactly as sent, so code indentation survives, but they are validated using their trimmed value.

## Data model changes

| Model | Field | Type | Options |
|---|---|---|---|
| `src/models/Question.js` | `editedAt` | `Date` | `default: null` |
| `src/models/Answer.js` | `editedAt` | `Date` | `default: null` |

- **No migration.** Existing documents without the field count as "never edited". The frontend treats both `null` and a missing value as not edited.
- **Why not `updatedAt`:** it can't be used for the indicator because `handleVote` (`save()`) and `getQuestionByIdService` (the `findByIdAndUpdate` that counts views) both change it.
- **`editedAt` is set only** in `updateQuestionService` and `updateAnswerService`.

## UI changes

### Endpoint config: no change
`QUESTION_API.UPDATE(id)` and `ANSWER_API.UPDATE(answerId)` already exist.

### Services (edit)
- **`src/services/questionService.js`:** add `updateQuestion(id, { title, description, tags }, token)`, which PUTs `QUESTION_API.UPDATE(id)` and returns `res.data.data`.
- **`src/services/answerService.js`:** add `updateAnswer(answerId, answerText, token)`, which PUTs `ANSWER_API.UPDATE(answerId)` with `{ answerText }` and returns `res.data.data`.

### Redux: `src/reducers/questionSlice.js` (edit)
- **`editQuestion({ id, title, description, tags })` thunk:** gets the token from `getState().user.userInfo`, calls `updateQuestion`, and uses `rejectWithValue` with the slice's usual message fallback.
- **`editAnswer({ answerId, answerText })` thunk:** works the same way and calls `updateAnswer`.
- **Fulfilled cases only.** Do **not** add pending or rejected cases that write `state.loading` or `state.error`:
  - `QuestionDetail` replaces the whole page with a spinner while `loading` is true.
  - It replaces the page with an error view when `error` is set.

  Components get success or failure from `dispatch(...).unwrap()` and manage their own `saving` and `error` state.
- **`editQuestion.fulfilled`:**
  - If `currentQuestion._id === meta.arg.id`, copy `title`, `description`, `tags` and `editedAt` from the payload onto it. **Keep** `answers`, `author`, votes and `views`.
  - Apply the same four fields to the matching entry in `questions[]`, if there is one.
- **`editAnswer.fulfilled`:** in `currentQuestion.answers`, find the entry whose `_id === meta.arg.answerId` and copy `answerText` and `editedAt` onto it. Votes and author are kept.

### Components
- **`src/components/Shared/EditButton.jsx` (new):** a small pencil button with props `label` (used as `aria-label` and `title`) and `onClick`. It uses `FaPencilAlt` from `react-icons/fa`, which is confirmed present, with `variant="link"`.
- **`src/components/Shared/EditedIndicator.jsx` (new):** props `editedAt`.
  - It renders nothing when `editedAt` is falsy.
  - Otherwise it renders "Edited {formatDate(editedAt)}" with the full local timestamp as its `title`, using `utils/timeFormat.js` `formatDate`.
  - The text must not contain "Asked", "Posted by" or "Answered by", because existing tests query those words with regexes.
- **`src/components/Question/QuestionEditForm.jsx` (new):** props `question`, `onCancel` and `onSaved`.
  - **Fields:** title (input), description (textarea) and tags (input, comma-separated), filled as described in AC-11.
  - **Validation:** a field shows its AC-4 message (`isInvalid` plus `Form.Control.Feedback`) when it's blank after trimming. Tags are invalid when parsing leaves no names.
  - **Save** is disabled while the form is invalid, unchanged or saving. "Unchanged" compares the trimmed title, the description and the parsed tag list against the current values.
  - **On submit:** `dispatch(editQuestion(...)).unwrap()`, then `onSaved()`. On failure, show an `Alert` with the message and keep the input.
  - **Cancel** calls `onCancel()`.
- **`src/components/Answer/AnswerEditForm.jsx` (new):** props `answer`, `onCancel` and `onSaved`. It has one textarea and otherwise works the same way, using `editAnswer`.
- **`src/components/Question/QuestionContent.jsx` (edit):**
  - **Author check:** `isAuthor = !!userInfo && userInfo.userId === question.author?._id`. `userInfo` comes from `state.user`, which every test store provides.
  - **Header:** the title on the left and an **actions group** on the right, holding `BookmarkButton` from Spec 001 **then** `EditButton` (author only). If Spec 001 isn't merged yet, the group holds only the pencil.
  - **Meta row:** "Asked {date}" followed by `<EditedIndicator editedAt={question.editedAt} />`.
  - **Edit mode:** local `isEditing` state. While editing, a single card holding `QuestionEditForm` replaces both the header card and the body card. Saving or cancelling returns to view mode.
- **`src/components/Answer/AnswerList.jsx` (edit):**
  - Local `editingAnswerId` state, so at most one answer form is open in the list.
  - For each answer: an `EditButton` in the meta row when `userInfo?.userId === answer.author?._id`, plus `EditedIndicator`.
  - While that answer is being edited, `AnswerEditForm` replaces its text. The vote column stays.
  - Leave the AI summarize code as it is.
- **Not changed:** `QuestionCard.jsx`, `QuestionList.jsx`, `QuestionDetail.jsx`, `App.jsx` and the routes.

## Edge cases & error handling

| Case | Behaviour |
|---|---|
| An admin who isn't the author | No pencil, because the UI checks authorship only. The API returns 403. |
| Editing while the token has expired | 401 "Token is not valid." appears in the form's inline alert and the form stays open. |
| A post deleted while it's being edited | 404 appears in the inline alert. |
| A vote while the edit form is open, or after saving | Votes and edits update different fields in the slice, so neither overwrites the other. |
| Own answer posted in this session | `postAnswer.fulfilled` adds the populated answer, so its pencil appears straight away. |
| Question and answer forms open at once | Allowed. They're independent. |
| Tags renamed | New `Tag` documents are created as needed. Tags that are no longer used stay with a `questionCount` of 0, which is the existing behaviour and is not cleaned up. |
| Description with leading indentation | It is stored unchanged. Only blank-ness is checked after trimming. |
| Save pressed with nothing changed | Prevented by the UI (AC-12). The API itself doesn't detect changes, so any successful PUT sets `editedAt`. |
| AI summary after editing an answer | Summarize posts the answers from `currentQuestion`, which already holds the edited text. |
| An edited question in other views | The Spec 001 saved list refreshes when the profile loads, and the sidebar refreshes every 30 seconds. No extra syncing is added. |

## Deliberate changes to existing behaviour and tests

| Location | Before | After |
|---|---|---|
| `tests/integration/questions.test.js:332` "should allow an admin to update any question" | expects 200 | Renamed to say an admin who isn't the author is rejected. Expects **403** `"Not authorized to update this question"`, and the database is unchanged. |
| `tests/integration/answers.test.js:276` "should allow an admin to update any answer" | expects 200 | The same, expecting **403** `"Not authorized to update this answer"`. |
| `tests/unit/services/questionService.test.js` `updateQuestionService` "should update and return question" | `findByIdAndUpdate` is mocked to resolve to a plain object | Only the **mock's shape** changes, to a chainable `{ populate }` that resolves to the same object. Its assertions (call arguments including `{ new: true }`, and the result) stay the same. |
| `CLAUDE.md` | says update services allow the author or an admin | Update this to say "update is author-only; delete still allows admins". |

No other existing test is changed.

## Out of scope

- Deleting questions or answers, including any UI for it. The admin override for delete is kept.
- Edit history, revisions or showing differences between versions.
- Editing from the feed, tag views, the saved list or anywhere other than the question page.
- Showing the edited indicator on `QuestionCard`.
- Admin moderation edits, time limits on editing, and notifications.
- AI "Improve" inside the edit form.
- Fixing the 500 when *creating* a question with empty tags, or sharing tag parsing with `createQuestionService`.
- Changing the existing vote and post reducers that write `loading` and `error`.
- Stopping registration from accepting `isAdmin`.

## Test plan

Write tests first. Every existing test passes, apart from the three deliberate changes listed above.

### Backend: integration, `tests/integration/editing.test.js` (new)
This is a new file because adding cases to `questions.test.js` or `answers.test.js` could push those files past the limit of 100 requests per 15 minutes.

- **Setup:** import `../setup.js`. Create an author, another user and an admin who isn't the author, all through register and login.
- **Cases:**
  - Author edits a question: 200; `author.name` and `tags[].name` are populated; `editedAt` is set and saved (AC-1).
  - Author edits an answer: 200; `author.name` is present; `editedAt` is set (AC-2).
  - Another user and the admin each get 403 on both endpoints. The database is unchanged and `editedAt` is still null (AC-3).
  - Each AC-4 message: blank title, blank description, `tags` of `""` and `" , "`, `tags` missing (400, not 500), blank `answerText`. Nothing is saved (AC-4).
  - `"react, , react ,hooks"` stores `["react", "hooks"]` (AC-5).
  - After creating, upvoting the question, viewing it with `GET` and upvoting an answer, `editedAt` is still null on both (AC-6).

### Backend: integration (edit existing; deliberate)
- Make the two admin-update tests expect 403, as described in "Deliberate changes".

### Backend: unit (add cases)
- **`tests/unit/services/questionService.test.js`:**
  - Change the success test's mock shape (deliberate change).
  - Add cases:
    - each 400 message, thrown before any database call
    - a non-author with `isAdmin: true` throws 403
    - the update payload includes `editedAt` as a `Date` and a trimmed `title`
    - dedupe and empty-entry dropping, checked through the `Tag.findOne` calls
- **`tests/unit/services/answerService.test.js`:**
  - a blank or missing `answerText` throws 400 before `findById`
  - a non-author with `isAdmin: true` throws 403
  - `editedAt` is set before `save()` is called
- No controller test changes: controllers aren't modified.

### Frontend: mocks (edit)
`tests/mocks/handlers.js` gets two handlers that return the **real API's shape**: populated, with no `answers` on the question response. The vote mocks are a reminder of why: they return more than the real API.
- **`PUT /questions/:id`:**
  - unknown ID: 404
  - `Authorization` token that doesn't map to the author through `mockUsers`: 403
  - blank field: 400 with the AC-4 message
  - otherwise: 200 with the merged question, tags built from the names, and `editedAt` set to now
- **`PUT /answers/:answerId`:** the same rules, applied to answers.

### Frontend: unit
- **`tests/unit/reducers/questionSlice.test.jsx` (add cases):**
  - `editQuestion.fulfilled` merges the four fields into `currentQuestion`, keeps `answers`, `author` and votes, and updates the matching `questions[]` entry.
  - `editAnswer.fulfilled` updates only the matching answer.
  - Neither thunk's pending or rejected action changes `loading` or `error`.
- **`tests/unit/components/QuestionEditForm.test.jsx` (new):**
  - The form is filled in, with tags joined (AC-11).
  - Each blank field disables Save and shows its message, and so does a tags field of only commas (AC-12).
  - Save is disabled when unchanged.
  - Cancel calls `onCancel` (AC-14).
  - A successful save calls `onSaved` (AC-13).
  - A 403 response shows the alert and keeps the input (AC-15).
- **`tests/unit/components/AnswerEditForm.test.jsx` (new):** the same cases for the answer text.
- **`tests/unit/components/EditedIndicator.test.jsx` (new):** renders nothing without `editedAt`; renders "Edited …" with it (AC-16).
- **`QuestionContent.test.jsx` (add cases):**
  - The pencil shows when `userInfo.userId === author._id`.
  - It's hidden for another user, and with a store where `userInfo` is null (AC-8).
  - The pencil opens a filled form, and Cancel restores the view (AC-11, AC-14).
  - The indicator shows only when `editedAt` is set (AC-16).
- **`AnswerList.test.jsx` (add cases):**
  - The pencil appears only on the logged-in user's answers (AC-9).
  - Editing replaces the text with a form, and saving shows the new text and the indicator (AC-13).
- **`QuestionCard.test.jsx` (add case):** with `userInfo.userId` equal to the author's ID, there is no "Edit question" button and no "Edited" text (AC-10).

### Frontend: integration
- **`tests/integration/editFlow.test.jsx` (new):** Redux plus MSW, following `answerFlow.test.jsx`.
  - Fetch a question, then `editQuestion`: `currentQuestion` has the new content and `editedAt`, and its `answers` are unchanged.
  - `editAnswer` updates the answer.
  - A 403 rejection leaves the state unchanged, with `error` still null.

### Manual verification (running app)
1. Log in as user A and open one of A's questions. The pencil appears after the bookmark. Edit the title, description and tags, then save. The content updates at once and "Edited {date}" appears.
2. Reload the page: the edits and the indicator are still there. Vote on and view a never-edited question: it shows no indicator (AC-6).
3. Edit one of A's answers in place: the text and indicator update. Use Cancel on a second edit: nothing changes.
4. Clear the title: Save is disabled and the message shows. Make the tags only `" , "`: Save is disabled.
5. Log in as user B: no pencils on A's posts. A `curl` PUT with B's token returns 403. Do the same with an admin account: 403.
6. The feed and tag views show no pencils and no "Edited" labels.
7. Run `npm test` in both packages and `npx eslint src`. The only differences from the baseline are the new tests and the three deliberate changes.
