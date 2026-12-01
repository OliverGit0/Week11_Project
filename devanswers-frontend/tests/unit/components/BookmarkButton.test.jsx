import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Provider } from 'react-redux';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { http, HttpResponse } from 'msw';
import { server } from '../../mocks/server';
import BookmarkButton from '../../../src/components/Shared/BookmarkButton';
import bookmarkReducer from '../../../src/reducers/bookmarkSlice';

const BASE_URL = 'http://localhost:3000/api';

const createStore = ({
  userInfo = { userId: 'user-1', token: 'mock-jwt-token-alice' },
  ids = [],
} = {}) =>
  configureStore({
    reducer: {
      bookmarks: bookmarkReducer,
      user: () => ({ userInfo, loading: false, error: null }),
    },
    preloadedState: {
      bookmarks: { ids, savedQuestions: [], loading: false, error: null, pendingIds: [] },
    },
  });

const renderButton = (storeOptions = {}, questionId = 'question-1') =>
  render(
    <Provider store={createStore(storeOptions)}>
      <BookmarkButton questionId={questionId} />
    </Provider>,
  );

describe('BookmarkButton Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  it('renders an unpressed "Save question" button when the question is not saved (AC-11)', () => {
    renderButton();

    const button = screen.getByRole('button', { name: 'Save question' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders a pressed "Unsave question" button when the question is saved (AC-11)', () => {
    renderButton({ ids: ['question-1'] });

    const button = screen.getByRole('button', { name: 'Unsave question' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('flips immediately, stays disabled while the request is in flight, then settles (AC-12)', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    server.use(
      http.post(`${BASE_URL}/bookmarks/:questionId`, async ({ params }) => {
        await gate;
        return HttpResponse.json({ data: { questionId: params.questionId, saved: true } }, { status: 201 });
      }),
    );
    renderButton();

    await userEvent.click(screen.getByRole('button', { name: 'Save question' }));

    // The server has not answered yet, but the icon already shows "saved".
    const button = screen.getByRole('button', { name: 'Unsave question' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toBeDisabled();

    release();
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('unsaves a saved question (AC-12)', async () => {
    renderButton({ ids: ['question-1'] });

    await userEvent.click(screen.getByRole('button', { name: 'Unsave question' }));

    const button = await screen.findByRole('button', { name: 'Save question' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('reverts and alerts when the request fails (AC-12)', async () => {
    server.use(
      http.post(`${BASE_URL}/bookmarks/:questionId`, () =>
        HttpResponse.json({ success: false, message: 'Question not found' }, { status: 404 }),
      ),
    );
    renderButton();

    await userEvent.click(screen.getByRole('button', { name: 'Save question' }));

    await waitFor(() =>
      expect(window.alert).toHaveBeenCalledWith("Couldn't update saved questions. Please try again."),
    );
    const button = screen.getByRole('button', { name: 'Save question' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toBeEnabled();
  });

  it('asks an anonymous visitor to log in and sends no request (AC-13)', async () => {
    const onRequest = vi.fn();
    server.use(
      http.post(`${BASE_URL}/bookmarks/:questionId`, () => {
        onRequest();
        return HttpResponse.json({ data: {} }, { status: 201 });
      }),
    );
    renderButton({ userInfo: null });

    await userEvent.click(screen.getByRole('button', { name: 'Save question' }));

    expect(window.alert).toHaveBeenCalledWith('You must be logged in to save a question.');
    expect(onRequest).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save question' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('does not follow a surrounding link when clicked (AC-14)', async () => {
    render(
      <Provider store={createStore()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route
              path="/"
              element={(
                <Link to="/question/question-1">
                  Question title
                  <BookmarkButton questionId="question-1" />
                </Link>
              )}
            />
            <Route path="/question/:id" element={<div>Question page</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Save question' }));

    expect(screen.queryByText('Question page')).not.toBeInTheDocument();
    expect(screen.getByText('Question title')).toBeInTheDocument();
  });
});
