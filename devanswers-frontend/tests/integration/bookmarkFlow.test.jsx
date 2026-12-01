import { describe, it, expect, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import bookmarkReducer, {
  fetchBookmarks,
  toggleBookmark,
} from '../../src/reducers/bookmarkSlice';
import { logoutUser } from '../../src/reducers/userSlice';
import { mockBookmarks } from '../mocks/mockData';

/**
 * Integration Tests: Bookmark Flow with Redux + MSW
 * Verifies that bookmark Redux actions work correctly with MSW-intercepted API calls.
 * No component rendering — pure Redux + API integration.
 */

const createTestStore = () => {
  return configureStore({
    reducer: {
      bookmarks: bookmarkReducer,
      user: () => ({
        userInfo: { userId: 'user-1', token: 'mock-jwt-token-alice', name: 'Alice Johnson' },
        loading: false,
        error: null,
      }),
    },
  });
};

describe('Bookmark Flow Integration Tests (Redux + MSW)', () => {
  let store;

  beforeEach(() => {
    store = createTestStore();
  });

  it('should load saved questions and their ids', async () => {
    const result = await store.dispatch(fetchBookmarks());

    expect(fetchBookmarks.fulfilled.match(result)).toBe(true);
    const state = store.getState().bookmarks;
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
    expect(state.savedQuestions.map((q) => q.title)).toEqual(mockBookmarks.map((q) => q.title));
    expect(state.ids).toEqual(mockBookmarks.map((q) => q._id));
  });

  it('should save a question and keep it saved', async () => {
    await store.dispatch(fetchBookmarks());

    const result = await store.dispatch(toggleBookmark({ questionId: 'question-3', save: true }));

    expect(toggleBookmark.fulfilled.match(result)).toBe(true);
    const state = store.getState().bookmarks;
    expect(state.ids).toContain('question-3');
    expect(state.pendingIds).toEqual([]);
  });

  it('should unsave a question but leave the loaded list unchanged', async () => {
    await store.dispatch(fetchBookmarks());

    await store.dispatch(toggleBookmark({ questionId: 'question-1', save: false }));

    const state = store.getState().bookmarks;
    expect(state.ids).not.toContain('question-1');
    expect(state.savedQuestions).toHaveLength(mockBookmarks.length);
  });

  it('should revert when saving a question that does not exist', async () => {
    const result = await store.dispatch(toggleBookmark({ questionId: 'question-999', save: true }));

    expect(toggleBookmark.rejected.match(result)).toBe(true);
    expect(result.payload).toBe('Question not found');
    const state = store.getState().bookmarks;
    expect(state.ids).not.toContain('question-999');
    expect(state.pendingIds).toEqual([]);
  });

  it('should clear all bookmark state on logout (AC-16)', async () => {
    await store.dispatch(fetchBookmarks());
    expect(store.getState().bookmarks.ids.length).toBeGreaterThan(0);

    store.dispatch(logoutUser());

    expect(store.getState().bookmarks).toEqual({
      ids: [],
      savedQuestions: [],
      loading: false,
      error: null,
      pendingIds: [],
    });
  });
});
