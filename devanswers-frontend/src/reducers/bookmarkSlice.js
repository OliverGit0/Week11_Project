import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  getBookmarks,
  saveBookmark,
  unsaveBookmark,
} from "../services/bookmarkService.js";
import { logout } from "./userSlice.js";
import { voteQuestion } from "./questionSlice.js";

const initialState = {
  ids: [], // ids of questions the user has saved; drives every bookmark icon
  savedQuestions: [], // snapshot from the last fetch; rendered on the profile
  loading: false,
  error: null,
  pendingIds: [], // ids with a save/unsave request in flight
};

const errorMessage = (error, fallback) =>
  error.response?.data?.message || error.message || fallback;

export const fetchBookmarks = createAsyncThunk(
  "bookmarks/fetchBookmarks",
  async (_, { getState, rejectWithValue }) => {
    try {
      const { token } = getState().user.userInfo || {};
      return await getBookmarks(token);
    } catch (error) {
      return rejectWithValue(errorMessage(error, "Failed to fetch saved questions"));
    }
  },
);

// `save` is the target state, computed by the caller. Redux Toolkit dispatches
// `pending` (which flips `ids` optimistically) before this payload creator runs,
// so reading `ids` here would pick the wrong request.
export const toggleBookmark = createAsyncThunk(
  "bookmarks/toggleBookmark",
  async ({ questionId, save }, { getState, rejectWithValue }) => {
    try {
      const { token } = getState().user.userInfo || {};
      return save
        ? await saveBookmark(questionId, token)
        : await unsaveBookmark(questionId, token);
    } catch (error) {
      return rejectWithValue(errorMessage(error, "Failed to update saved questions"));
    }
  },
  {
    // One request per question at a time.
    condition: ({ questionId }, { getState }) =>
      !(getState().bookmarks?.pendingIds ?? []).includes(questionId),
  },
);

const setSaved = (state, questionId, saved) => {
  const withoutId = state.ids.filter((id) => id !== questionId);
  state.ids = saved ? [...withoutId, questionId] : withoutId;
};

const clearPending = (state, questionId) => {
  state.pendingIds = state.pendingIds.filter((id) => id !== questionId);
};

// Ids mid-toggle keep their optimistic value; everything else comes from the server.
const mergeWithPending = (state, serverIds) => {
  const pending = new Set(state.pendingIds);
  const optimistic = state.ids.filter((id) => pending.has(id));
  const confirmed = serverIds.filter((id) => !pending.has(id));
  state.ids = [...new Set([...confirmed, ...optimistic])];
};

const bookmarkSlice = createSlice({
  name: "bookmarks",
  initialState,
  extraReducers: (builder) => {
    builder
      .addCase(fetchBookmarks.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchBookmarks.fulfilled, (state, action) => {
        state.loading = false;
        state.savedQuestions = action.payload;
        mergeWithPending(state, action.payload.map((question) => question._id));
      })
      .addCase(fetchBookmarks.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || action.error.message;
        state.savedQuestions = [];
        mergeWithPending(state, []);
      })
      // Toggles never touch savedQuestions: an unsaved card stays on the
      // profile until the next fetch.
      .addCase(toggleBookmark.pending, (state, action) => {
        const { questionId, save } = action.meta.arg;
        setSaved(state, questionId, save);
        state.pendingIds.push(questionId);
      })
      .addCase(toggleBookmark.fulfilled, (state, action) => {
        clearPending(state, action.meta.arg.questionId);
      })
      .addCase(toggleBookmark.rejected, (state, action) => {
        const { questionId, save } = action.meta.arg;
        setSaved(state, questionId, !save);
        clearPending(state, questionId);
      })
      .addCase(logout, () => initialState)
      // Question vote responses carry no _id, so match on the thunk argument.
      .addCase(voteQuestion.fulfilled, (state, action) => {
        const saved = state.savedQuestions.find(
          (question) => question._id === action.meta.arg.question._id,
        );
        if (saved) {
          saved.upvotes = action.payload.upvotes;
          saved.downvotes = action.payload.downvotes;
          saved.voteCount = action.payload.voteCount;
        }
      });
  },
});

// Selectors tolerate a missing `bookmarks` slice (component tests build stores
// without it) and return stable references, so useSelector never sees a new
// value for unchanged state.
const EMPTY_IDS = [];
const EMPTY_QUESTIONS = [];

export const selectBookmarkIds = (state) => state.bookmarks?.ids ?? EMPTY_IDS;
export const selectIsBookmarked = (state, questionId) =>
  selectBookmarkIds(state).includes(questionId);
export const selectIsBookmarkPending = (state, questionId) =>
  (state.bookmarks?.pendingIds ?? EMPTY_IDS).includes(questionId);
export const selectSavedQuestions = (state) =>
  state.bookmarks?.savedQuestions ?? EMPTY_QUESTIONS;
export const selectBookmarksLoading = (state) => state.bookmarks?.loading ?? false;
export const selectBookmarksError = (state) => state.bookmarks?.error ?? null;

export default bookmarkSlice.reducer;
