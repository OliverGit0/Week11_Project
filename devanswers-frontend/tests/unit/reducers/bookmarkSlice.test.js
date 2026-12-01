import { describe, it, expect } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { http, HttpResponse } from 'msw';
import { server } from '../../mocks/server';
import { mockBookmarks } from '../../mocks/mockData';
import bookmarkReducer, {
  fetchBookmarks,
  toggleBookmark,
  selectBookmarkIds,
  selectIsBookmarked,
  selectIsBookmarkPending,
  selectSavedQuestions,
  selectBookmarksLoading,
  selectBookmarksError,
} from '../../../src/reducers/bookmarkSlice';
import { logout } from '../../../src/reducers/userSlice';
import { voteQuestion } from '../../../src/reducers/questionSlice';

const BASE_URL = 'http://localhost:3000/api';

const initialState = {
  ids: [],
  savedQuestions: [],
  loading: false,
  error: null,
  pendingIds: [],
};

const stateWith = (overrides = {}) => ({ ...initialState, ...overrides });

describe('bookmarkSlice reducer', () => {
  it('should return the initial state', () => {
    expect(bookmarkReducer(undefined, { type: 'unknown' })).toEqual(initialState);
  });

  describe('fetchBookmarks', () => {
    it('should set loading and clear error while pending', () => {
      const state = bookmarkReducer(
        stateWith({ error: 'old error' }),
        fetchBookmarks.pending('req-1'),
      );

      expect(state.loading).toBe(true);
      expect(state.error).toBeNull();
    });

    it('should store the saved questions and derive ids when fulfilled', () => {
      const state = bookmarkReducer(
        stateWith({ loading: true }),
        fetchBookmarks.fulfilled(mockBookmarks, 'req-1'),
      );

      expect(state.loading).toBe(false);
      expect(state.savedQuestions).toEqual(mockBookmarks);
      expect(state.ids).toEqual(mockBookmarks.map((q) => q._id));
    });

    it('should keep the optimistic value of ids that are mid-toggle when fulfilled', () => {
      // 'x' is being saved (optimistically in ids), 'y' is being unsaved
      // (optimistically out of ids). The server snapshot predates both toggles.
      const before = stateWith({ ids: ['x'], pendingIds: ['x', 'y'] });
      const serverSnapshot = [{ _id: 'y' }, { _id: 'z' }];

      const state = bookmarkReducer(before, fetchBookmarks.fulfilled(serverSnapshot, 'req-1'));

      expect([...state.ids].sort()).toEqual(['x', 'z']);
    });

    it('should empty ids and savedQuestions and set error when rejected', () => {
      const before = stateWith({
        ids: ['a'],
        savedQuestions: [{ _id: 'a' }],
        loading: true,
      });

      const state = bookmarkReducer(
        before,
        fetchBookmarks.rejected(null, 'req-1', undefined, 'Token is not valid.'),
      );

      expect(state.loading).toBe(false);
      expect(state.ids).toEqual([]);
      expect(state.savedQuestions).toEqual([]);
      expect(state.error).toBe('Token is not valid.');
    });
  });

  describe('toggleBookmark', () => {
    it('should add the id and mark it pending when saving', () => {
      const state = bookmarkReducer(
        initialState,
        toggleBookmark.pending('req-1', { questionId: 'q1', save: true }),
      );

      expect(state.ids).toEqual(['q1']);
      expect(state.pendingIds).toEqual(['q1']);
    });

    it('should remove the id and mark it pending when unsaving', () => {
      const state = bookmarkReducer(
        stateWith({ ids: ['q1', 'q2'] }),
        toggleBookmark.pending('req-1', { questionId: 'q1', save: false }),
      );

      expect(state.ids).toEqual(['q2']);
      expect(state.pendingIds).toEqual(['q1']);
    });

    it('should clear the pending entry and keep the new value when fulfilled', () => {
      const arg = { questionId: 'q1', save: true };
      const state = bookmarkReducer(
        stateWith({ ids: ['q1'], pendingIds: ['q1'] }),
        toggleBookmark.fulfilled({ questionId: 'q1', saved: true }, 'req-1', arg),
      );

      expect(state.ids).toEqual(['q1']);
      expect(state.pendingIds).toEqual([]);
    });

    it('should revert a failed save', () => {
      const arg = { questionId: 'q1', save: true };
      const state = bookmarkReducer(
        stateWith({ ids: ['q1'], pendingIds: ['q1'] }),
        toggleBookmark.rejected(null, 'req-1', arg, 'Question not found'),
      );

      expect(state.ids).toEqual([]);
      expect(state.pendingIds).toEqual([]);
    });

    it('should revert a failed unsave', () => {
      const arg = { questionId: 'q1', save: false };
      const state = bookmarkReducer(
        stateWith({ ids: [], pendingIds: ['q1'] }),
        toggleBookmark.rejected(null, 'req-1', arg, 'Network Error'),
      );

      expect(state.ids).toEqual(['q1']);
      expect(state.pendingIds).toEqual([]);
    });

    it('should never change savedQuestions (unsaved cards stay until the next load)', () => {
      const savedQuestions = [{ _id: 'q1', title: 'Saved' }];
      const arg = { questionId: 'q1', save: false };

      let state = bookmarkReducer(
        stateWith({ ids: ['q1'], savedQuestions }),
        toggleBookmark.pending('req-1', arg),
      );
      state = bookmarkReducer(state, toggleBookmark.fulfilled({}, 'req-1', arg));

      expect(state.savedQuestions).toEqual(savedQuestions);
    });

    it('should not set the fetch error when a toggle fails', () => {
      const arg = { questionId: 'q1', save: true };
      const state = bookmarkReducer(
        stateWith({ ids: ['q1'], pendingIds: ['q1'] }),
        toggleBookmark.rejected(null, 'req-1', arg, 'Question not found'),
      );

      expect(state.error).toBeNull();
    });
  });

  it('should reset to the initial state on logout', () => {
    const state = bookmarkReducer(
      stateWith({ ids: ['q1'], savedQuestions: [{ _id: 'q1' }], pendingIds: ['q2'], error: 'x' }),
      logout(),
    );

    expect(state).toEqual(initialState);
  });

  it('should update vote fields of the matching saved question using meta.arg (payload has no _id)', () => {
    const before = stateWith({
      savedQuestions: [
        { _id: 'q1', title: 'Target', voteCount: 1, upvotes: [], downvotes: [] },
        { _id: 'q2', title: 'Other', voteCount: 5, upvotes: [], downvotes: [] },
      ],
    });
    // Exactly what the real backend returns for a question vote: no _id.
    const payload = { upvotes: ['u9'], downvotes: [], voteCount: 2 };
    const arg = { question: { _id: 'q1' }, voteType: 'upvote' };

    const state = bookmarkReducer(before, voteQuestion.fulfilled(payload, 'req-1', arg));

    expect(state.savedQuestions[0]).toMatchObject({ voteCount: 2, upvotes: ['u9'], downvotes: [] });
    expect(state.savedQuestions[1]).toEqual(before.savedQuestions[1]);
  });
});

describe('bookmarkSlice selectors', () => {
  it('should return defaults when the store has no bookmarks slice', () => {
    const state = {};

    expect(selectBookmarkIds(state)).toEqual([]);
    expect(selectSavedQuestions(state)).toEqual([]);
    expect(selectIsBookmarked(state, 'q1')).toBe(false);
    expect(selectIsBookmarkPending(state, 'q1')).toBe(false);
    expect(selectBookmarksLoading(state)).toBe(false);
    expect(selectBookmarksError(state)).toBeNull();
  });

  it('should return the same reference for defaults on repeated calls', () => {
    const state = {};

    expect(selectBookmarkIds(state)).toBe(selectBookmarkIds({}));
    expect(selectSavedQuestions(state)).toBe(selectSavedQuestions({}));
  });

  it('should read values from the bookmarks slice when present', () => {
    const state = {
      bookmarks: stateWith({
        ids: ['q1'],
        pendingIds: ['q2'],
        savedQuestions: [{ _id: 'q1' }],
        loading: true,
        error: 'boom',
      }),
    };

    expect(selectIsBookmarked(state, 'q1')).toBe(true);
    expect(selectIsBookmarked(state, 'q2')).toBe(false);
    expect(selectIsBookmarkPending(state, 'q2')).toBe(true);
    expect(selectSavedQuestions(state)).toBe(state.bookmarks.savedQuestions);
    expect(selectBookmarksLoading(state)).toBe(true);
    expect(selectBookmarksError(state)).toBe('boom');
  });
});

describe('toggleBookmark thunk (with MSW)', () => {
  const createStore = (bookmarks = initialState) =>
    configureStore({
      reducer: {
        bookmarks: bookmarkReducer,
        user: () => ({ userInfo: { userId: 'user-1', token: 'mock-jwt-token-alice' } }),
      },
      preloadedState: { bookmarks },
    });

  const recordBookmarkRequests = () => {
    const requests = [];
    server.use(
      http.post(`${BASE_URL}/bookmarks/:questionId`, ({ params }) => {
        requests.push(`POST ${params.questionId}`);
        return HttpResponse.json({ data: { questionId: params.questionId, saved: true } }, { status: 201 });
      }),
      http.delete(`${BASE_URL}/bookmarks/:questionId`, ({ params }) => {
        requests.push(`DELETE ${params.questionId}`);
        return HttpResponse.json({ data: { questionId: params.questionId, saved: false } });
      }),
    );
    return requests;
  };

  // Guards the pending-before-payloadCreator ordering: the direction must come
  // from the `save` argument, not from (already flipped) state.
  it('should send POST when save is true', async () => {
    const requests = recordBookmarkRequests();
    const store = createStore();

    await store.dispatch(toggleBookmark({ questionId: 'question-3', save: true }));

    expect(requests).toEqual(['POST question-3']);
    expect(selectIsBookmarked(store.getState(), 'question-3')).toBe(true);
  });

  it('should send DELETE when save is false', async () => {
    const requests = recordBookmarkRequests();
    const store = createStore(stateWith({ ids: ['question-1'] }));

    await store.dispatch(toggleBookmark({ questionId: 'question-1', save: false }));

    expect(requests).toEqual(['DELETE question-1']);
    expect(selectIsBookmarked(store.getState(), 'question-1')).toBe(false);
  });

  it('should skip a second toggle for a question that is still pending', async () => {
    const requests = recordBookmarkRequests();
    const store = createStore();

    const first = store.dispatch(toggleBookmark({ questionId: 'question-3', save: true }));
    const second = store.dispatch(toggleBookmark({ questionId: 'question-3', save: false }));
    const [, secondResult] = await Promise.all([first, second]);

    expect(requests).toEqual(['POST question-3']);
    expect(secondResult.meta.condition).toBe(true);
    expect(selectIsBookmarked(store.getState(), 'question-3')).toBe(true);
  });
});
