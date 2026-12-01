# Plan: Spec 002 Author editing

Source spec: [`002-author-editing.md`](./002-author-editing.md). "AC-n" refers to the spec's acceptance criteria.

Steps follow the `/plan-feature` order. The same two notes apply as in the 001 plan:
- **Tests first.** The test files in steps 5 and 10 are listed one by one, so each can be written *before* the code it covers. Write `editing.test.js` before steps 1–2, and the slice and form tests before steps 6–9.
- **Service before slice.** The slice (step 6) imports the service functions from step 7, so do step 7 first or in the same sitting.

This feature adds **no** new routes, controllers or endpoint config. Steps 3 and 4 are explicit "no change" checks.

## Step 0: Baseline and branch
- **Dependency on Spec 001:** `QuestionContent.jsx`'s header actions group comes from Spec 001.
  - **Preferred:** start after the bookmarks PR is merged, by creating `feat/002-author-editing` from the updated `main`.
  - **If 002 goes first:** this plan creates the actions group (step 9), and 001 adds `BookmarkButton` at the front of it later.
- **Record the baseline:**
  - backend `npm test` (known flaky pair excluded)
  - frontend `npm test`
  - frontend `npx eslint src`

---

## Backend

### Step 1: Models
- **Edit `devanswers-backend/src/models/Question.js`:** add `editedAt: { type: Date, default: null }`.
- **Edit `devanswers-backend/src/models/Answer.js`:** add the same field.
- No migration and no seed change: documents that don't have the field count as never edited.

### Step 2: Services
**Edit `src/services/questionService.js`.** Only `updateQuestionService` changes; every other function stays as it is.
- **New private helper `parseTagNames(tags)`:** returns `[]` when `tags` isn't a string. Otherwise it splits on `,`, trims each entry, drops empty ones and removes duplicates, keeping the first one's position (AC-5).
- **New private helper `isBlank(value)`:** true when the value isn't a string or is empty after trimming.
- **`updateQuestionService(id, title, description, tags, loggedInUser)`, in this order:**
  1. **Validate:** a blank title throws 400 `"Title is required"`. A blank description throws 400 `"Description is required"`. `parseTagNames(tags).length === 0` throws 400 `"At least one tag is required"`. All of this happens before any database call.
  2. **Find:** `Question.findById(id)`, or 404 (unchanged).
  3. **Author check:** throw 403 `"Not authorized to update this question"` when `question.author.toString() !== loggedInUser.id.toString()`. The `isAdmin` clause is **removed**.
  4. **Tags:** run the existing find-or-create loop over the `parseTagNames` result, in place of the current `tags.trim().split(",")` code.
  5. **Update:** `Question.findByIdAndUpdate(id, { title: title.trim(), description, tags: tagIds, editedAt: new Date() }, { new: true })`, chained with `.populate({ path: "author", select: "name" }).populate("tags")`. The options argument stays exactly `{ new: true }`.
  6. **Not found:** if the result is null, throw 404 (existing check). Otherwise return the populated document.

**Edit `src/services/answerService.js`.** Only `updateAnswerService` changes.
- **New private helper `isBlank(value)`:** the same one-line check as in the question service.
- **`updateAnswerService(answerId, answerText, loggedInUser)`:**
  1. **Validate:** a blank `answerText` throws 400 `"Answer text is required"`.
  2. **Find:** `findById`, or 404 (unchanged).
  3. **Author check:** throw 403 when the caller isn't the author. The `isAdmin` clause is **removed**.
  4. **Update:** set `answer.answerText = answerText` and `answer.editedAt = new Date()`, then `save()`.
  5. **Return:** the populated answer, as the code does now.

**Not touched:** `deleteQuestionService`, `deleteAnswerService` and `createQuestionService`.

### Step 3: Controllers (no change)
- Check that `updateQuestion` in `questionController.js` and `updateAnswer` in `answerController.js` already pass body fields through as they are. Missing fields arrive as `undefined` and the service rejects them with 400.
- Their envelope and messages already match the spec. No edits.

### Step 4: Routes (no change)
- Check that `PUT /:id` in `routes/questions.js` and `PUT /:answerId` in `routes/answers.js` already use `authenticate`. No edits.

### Step 5: Backend tests
- **`tests/integration/editing.test.js` (new):** covers AC-1 to AC-7, following the spec's test plan.
  - **Setup:**
    - Import `../setup.js`.
    - Create three users through register and login: the author, another user, and an admin who isn't the author (`isAdmin: true`).
    - Create questions, answers and tags directly through the models, as `questions.test.js` and `answers.test.js` do.
    - Use a module counter as well as `Date.now()` for unique tag names, to avoid the known duplicate-tag flake.
  - **Request limit:** keep the file under 100 requests, because of the rate limiter.
  - **AC-6 check:** create a post, upvote the question, `GET /api/questions/:id`, upvote an answer, then read both with `Model.findById` and assert `editedAt` is null.
- **`tests/integration/questions.test.js`, deliberate change:** rewrite the test at line 332.
  - Rename it to "should return 403 when an admin who is not the author tries to update".
  - Expect 403 and `"Not authorized to update this question"`.
  - Assert the stored title is unchanged.
- **`tests/integration/answers.test.js`, deliberate change:** rewrite the test at line 276 the same way, expecting `"Not authorized to update this answer"`.
- **`tests/unit/services/questionService.test.js`:**
  - **Deliberate change:** in "should update and return question", change only the mock. `findByIdAndUpdate` returns an object whose `populate` returns an object whose `populate` resolves to `mockUpdatedQuestion`. The `toHaveBeenCalledWith(…, objectContaining({ title, description }), { new: true })` and `toEqual(mockUpdatedQuestion)` assertions stay the same.
  - **New cases:**
    - each 400 message, asserting `Question.findById` was not called
    - `tags` of `" , "` and of `undefined` both throw 400
    - `{ id: "otherUser", isAdmin: true }` throws 403
    - the update payload contains `editedAt` as a `Date` (`expect.any(Date)`) and a trimmed title
    - `"react, , react ,hooks"` calls `Tag.findOne` only with `{ name: "react" }` and `{ name: "hooks" }`
- **`tests/unit/services/answerService.test.js` (new cases):**
  - blank and missing `answerText` throw 400 without calling `findById`
  - `{ id: "otherUser", isAdmin: true }` throws 403
  - the document passed to `save()` has `editedAt` set to a `Date`
- **Run:**
  1. the changed and new files one at a time with `npx vitest run <file>`
  2. then the full `npm test`, which should be the baseline plus the new tests, with exactly the three deliberate changes
- **Commit:** `feat(backend): author-only editing with editedAt and validation`.

---

## Frontend

### Step 6: Redux slice
**Edit `devanswers-frontend/src/reducers/questionSlice.js`.**
- **New imports:** `updateQuestion` from `../services/questionService.js` and `updateAnswer` from `../services/answerService.js`.
- **`editQuestion` thunk:** created with `createAsyncThunk("question/editQuestion", …)`. It takes `{ id, title, description, tags }`, gets the token from `getState().user.userInfo`, and returns the result of `updateQuestion(id, { title, description, tags }, token)`. Use `rejectWithValue` with the slice's existing fallback chain (`error.response?.data?.message || error.message || "Failed to update question"`).
- **`editAnswer` thunk:** created with `createAsyncThunk("question/editAnswer", …)`. It takes `{ answerId, answerText }`, calls `updateAnswer(answerId, answerText, token)`, and falls back to `"Failed to update answer"`.
- **`extraReducers`, fulfilled cases only:**
  - **`editQuestion.fulfilled`:** for `currentQuestion` (when its `_id` equals `meta.arg.id`) and for the matching `questions[]` entry, copy `title`, `description`, `tags` and `editedAt` from the payload.
  - **`editAnswer.fulfilled`:** in `currentQuestion.answers`, find the entry whose `_id` equals `meta.arg.answerId` and copy `answerText` and `editedAt`.
  - **Do not** add pending or rejected cases for either thunk. Writing `loading` or `error` would make `QuestionDetail` swap the page to a spinner or an error view.
- Export both thunks.

### Step 7: Frontend services (config unchanged)
- **Edit `src/services/questionService.js`:** add `updateQuestion(id, questionData, token)`. It calls `axiosInstance.put(QUESTION_API.UPDATE(id), questionData, { headers: { Authorization: Bearer … } })` and returns `res.data.data`.
- **Edit `src/services/answerService.js`:** add `updateAnswer(answerId, answerText, token)`. It calls `put(ANSWER_API.UPDATE(answerId), { answerText }, headers)` and returns `res.data.data`.
- **`src/config/config.js`:** no change. The `UPDATE` entries already exist.

### Step 8: Components (new)
- **`src/components/Shared/EditButton.jsx`:**
  - **Props:** `label` and `onClick`.
  - **Renders:** a react-bootstrap `Button` with `variant="link"`, `aria-label={label}`, `title={label}` and the icon `FaPencilAlt`.
  - Like `BookmarkButton`, its placement classes go in the parent component's CSS.
- **`src/components/Shared/EditedIndicator.jsx`:**
  - **Props:** `editedAt`.
  - **Renders:** `null` when `editedAt` is falsy. Otherwise a `<span>` with the text `Edited {formatDate(editedAt)}`, from `utils/timeFormat.js`, and `title={new Date(editedAt).toLocaleString()}`.
- **`src/components/Question/QuestionEditForm.jsx`:**
  - **Props:** `question`, `onCancel` and `onSaved`.
  - **Module helper `parseTagNames(str)`:** the same rules as the backend helper.
  - **State:** `title`, `description` and `tags`, filled from `question` (tags filled with `question.tags.map(t => t.name).join(", ")`), plus `saving` and `error`.
  - **Derived values:** a validation message for each field (AC-4 strings); `isUnchanged`, which compares the trimmed title, the description and the parsed tag names against the question's; and `canSave = valid && !isUnchanged && !saving`.
  - **`handleSubmit`:**
    1. `setSaving(true)`.
    2. `await dispatch(editQuestion({ id: question._id, title, description, tags })).unwrap()`.
    3. On success, call `onSaved()`. On failure, set `error` from the rejected value and keep the input.
    4. `setSaving(false)` in all cases.
  - **Render:** react-bootstrap `Form` with `isInvalid` and `Form.Control.Feedback`, an `Alert` for `error`, a Cancel button that calls `onCancel`, and a Save button that is disabled unless `canSave`.
- **`src/components/Answer/AnswerEditForm.jsx`:**
  - **Props:** `answer`, `onCancel` and `onSaved`.
  - **State:** a single `answerText` field filled from `answer`.
  - Otherwise the same pattern, dispatching `editAnswer({ answerId: answer._id, answerText })`.

### Step 9: Wire-up
- **`src/components/Question/QuestionContent.jsx`:**
  - **New state and checks:** `const [isEditing, setIsEditing] = useState(false)`, `userInfo` from `state.user`, and `isAuthor = !!userInfo && userInfo.userId === question.author?._id`.
  - **Header card:** wrap the title in `d-flex justify-content-between align-items-start`, with the title on the left and an actions `div` on the right. The actions are `BookmarkButton` (when Spec 001 is merged), then `{isAuthor && <EditButton label="Edit question" onClick={() => setIsEditing(true)} />}`.
  - **Meta row:** add `<EditedIndicator editedAt={question.editedAt} />` after "Asked {date}", in its own `span`.
  - **Edit mode:** when `isEditing`, return a single `Card` containing `<QuestionEditForm question={question} onCancel={…} onSaved={…} />` in place of both cards. Both callbacks call `setIsEditing(false)`.
  - **CSS:** add header-actions and indicator classes to `QuestionContent.css`.
- **`src/components/Answer/AnswerList.jsx`:**
  - **New state:** `const [editingAnswerId, setEditingAnswerId] = useState(null)`. `userInfo` is already selected.
  - **For each answer:**
    - Show the text `div`, or `<AnswerEditForm answer={answer} onCancel={…} onSaved={…} />` when `editingAnswerId === answer._id`. Both callbacks set `editingAnswerId` back to `null`.
    - In the meta row, after the date, add `<EditedIndicator editedAt={answer.editedAt} />`.
    - When `userInfo?.userId === answer.author?._id`, add `<EditButton label="Edit answer" onClick={() => setEditingAnswerId(answer._id)} />`.
  - Leave the vote column and the summarize code as they are.
  - **CSS:** add indicator and pencil classes to `AnswerList.css`.
- **Not touched:** `QuestionCard.jsx`, `QuestionList.jsx`, `QuestionDetail.jsx`, `App.jsx` and routes.

### Step 10: Frontend tests
- **`tests/mocks/handlers.js`:** add `PUT /questions/:id` and `PUT /answers/:answerId`.
  - **Token to user:** map the `Authorization` token to a user ID with `mockUsers`; `mock-jwt-token-alice` is `user-1` and `mock-jwt-token-bob` is `user-2`.
  - **Responses:**
    - unknown ID: 404
    - blank field: 400 with the AC-4 message
    - token user isn't the author: 403
    - otherwise: 200
  - **Success shape:** the **real API shape**.
    - Questions: the mock question with the new title and description, `tags` built as `{ _id, name }` from the parsed names, `editedAt` set to now, and **no** `answers`.
    - Answers: the mock answer with the new text and `editedAt`.
- **`tests/unit/reducers/questionSlice.test.jsx` (add cases):**
  - Build the fulfilled actions by hand with the real response shape and `meta.arg`.
  - `editQuestion.fulfilled` keeps `answers`, `author` and votes, and updates `questions[]`.
  - `editAnswer.fulfilled` updates only the target answer.
  - Dispatch the pending and rejected actions and assert that `loading` and `error` are unchanged.
- **`tests/unit/components/QuestionEditForm.test.jsx` (new):** the spec's cases for AC-11 to AC-15.
  - Store: the real `question` reducer, with a `user` stub whose token is `mock-jwt-token-alice`.
  - The 403 case uses a question authored by `user-2`, or `server.use` to force a 403.
- **`tests/unit/components/AnswerEditForm.test.jsx` (new):** the same pattern for answers.
- **`tests/unit/components/EditedIndicator.test.jsx` (new):** covers AC-16.
- **`QuestionContent.test.jsx` (add cases):**
  - A store variant whose `userInfo.userId` equals the author's ID shows the pencil.
  - The default store (another user) and a store with `userInfo: null` show no pencil.
  - The pencil opens a filled form, and Cancel restores the view.
  - The indicator shows only when `editedAt` is set.
- **`AnswerList.test.jsx` (add cases):**
  - With `userInfo.userId: 'user-2'`, only Alice's answer has a pencil.
  - Edit, save through MSW, then the new text and "Edited" are visible.
- **`QuestionCard.test.jsx` (add case):** an author store shows no "Edit question" button and no "Edited" text.
- **`tests/integration/editFlow.test.jsx` (new):** follows the store pattern in `answerFlow.test.jsx`.
  - `fetchQuestionById('question-1')`, then `editQuestion`: the new content and `editedAt` are in place and `answers` is unchanged.
  - `editAnswer` on `answer-2`, which `user-1` wrote.
  - A 403 when editing another user's post leaves the state unchanged, with `error` null.
- **Run:**
  1. each new or changed file
  2. then the full `npm test`, which should be the baseline plus the new tests with no existing test changed
  3. then `npx eslint src`, with no new errors or warnings
- **Commit:** `feat(frontend): inline editing for authors with edited indicator`.

---

## Step 11: Docs and final verification
- **Edit `CLAUDE.md`:**
  - Change the ownership sentence to: "update is author-only; delete still allows the author or an admin".
  - Add: "`editedAt` marks edits; don't use `updatedAt`, which votes and view counts change".
  - Add: "Edit thunks don't write `question.loading`/`error`, because `QuestionDetail` swaps the page on those".
- **Manual check:** run the spec's manual verification steps 1–7 against the running app.
- **Open the PR:** `/open-pr`, with title `feat: author editing of questions and answers` and a body that links `specs/002-author-editing.md`. The Test plan section lists the three deliberate test changes.

---

## Checklist
- [ ] 0. Branch `feat/002-author-editing` created (after the 001 merge if possible); baseline recorded
- [ ] 1. `editedAt: { type: Date, default: null }` added to `Question.js` and `Answer.js`
- [ ] 2. `questionService.js`: `parseTagNames` and `isBlank` helpers
- [ ] 2. `questionService.js`: `updateQuestionService` validates, is author-only, parses tags, sets `editedAt`, populates the response
- [ ] 2. `answerService.js`: `updateAnswerService` validates, is author-only, sets `editedAt`
- [ ] 3–4. Controllers and routes checked; no changes
- [ ] 5. `tests/integration/editing.test.js` (AC-1 to AC-7)
- [ ] 5. Deliberate changes: two admin-update integration tests now expect 403; one unit mock reshaped
- [ ] 5. New unit cases in `questionService.test.js` and `answerService.test.js`
- [ ] 5. Backend suite: baseline plus new tests; backend committed
- [ ] 7. `updateQuestion` and `updateAnswer` frontend service functions (before the slice)
- [ ] 6. `questionSlice.js`: `editQuestion` and `editAnswer` thunks, fulfilled-only reducers that merge fields
- [ ] 8. `EditButton.jsx` and `EditedIndicator.jsx`
- [ ] 8. `QuestionEditForm.jsx`: fills from the question, validates, disables Save when unchanged, cancels, shows errors
- [ ] 8. `AnswerEditForm.jsx`
- [ ] 9. `QuestionContent.jsx`: actions group (bookmark then pencil), indicator, edit mode
- [ ] 9. `AnswerList.jsx`: pencil on own answers, indicator, edit in place
- [ ] 10. MSW `PUT` handlers with the real response shape and author check
- [ ] 10. Slice cases; `QuestionEditForm`, `AnswerEditForm` and `EditedIndicator` tests
- [ ] 10. Cases added to `QuestionContent`, `AnswerList` and `QuestionCard` tests; `editFlow.test.jsx`
- [ ] 10. Frontend suite green, no existing test changed; `eslint src` no worse than baseline; frontend committed
- [ ] 11. `CLAUDE.md` updated; manual verification done; PR opened
