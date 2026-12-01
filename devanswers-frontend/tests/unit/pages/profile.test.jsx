import React from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { http, HttpResponse } from 'msw';
import { server } from '../../mocks/server';
import { mockBookmarks } from '../../mocks/mockData';
import Profile from '../../../src/pages/Profile/Profile';
import bookmarkReducer from '../../../src/reducers/bookmarkSlice';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const createMockStore = ({
  userInfo = { userId: 'u1', name: 'TestUser', token: 'tok' },
} = {}) => {
  return configureStore({
    reducer: {
      user: () => ({ userInfo, loading: false, error: null }),
    },
  });
};

const renderProfile = (storeOptions = {}) => {
  const store = createMockStore(storeOptions);
  return render(
    <Provider store={store}>
      <BrowserRouter>
        <Profile />
      </BrowserRouter>
    </Provider>
  );
};

describe('Profile Page', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('renders the profile heading when authenticated', () => {
    renderProfile();
    expect(screen.getByText('My Profile')).toBeInTheDocument();
  });

  it('shows Edit Profile button when not in edit mode', () => {
    renderProfile();
    expect(screen.getByText(/edit profile/i)).toBeInTheDocument();
  });

  it('redirects to /login when not authenticated', () => {
    renderProfile({ userInfo: null });
    expect(mockNavigate).toHaveBeenCalledWith('/login');
  });

  it('shows activity stats section when authenticated', () => {
    renderProfile();
    expect(screen.getByText('Activity Stats')).toBeInTheDocument();
    expect(screen.getByText('Questions')).toBeInTheDocument();
    expect(screen.getByText('Answers')).toBeInTheDocument();
  });

  it('enters edit mode when Edit Profile button is clicked', async () => {
    renderProfile();
    await userEvent.click(screen.getByText(/edit profile/i));

    expect(screen.getByText(/save changes/i)).toBeInTheDocument();
    expect(screen.getByText(/cancel/i)).toBeInTheDocument();
  });

  it('exits edit mode when Cancel button is clicked', async () => {
    renderProfile();
    await userEvent.click(screen.getByText(/edit profile/i));
    await userEvent.click(screen.getByText(/cancel/i));

    expect(screen.getByText(/edit profile/i)).toBeInTheDocument();
  });

  it('shows form inputs in edit mode', async () => {
    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByText(/edit profile/i));

    // Full Name and Email inputs should now be enabled
    expect(screen.getByPlaceholderText(/enter your name/i)).not.toBeDisabled();
    expect(screen.getByPlaceholderText(/enter your email/i)).not.toBeDisabled();
  });
});

// Spec 001: Saved Questions section. Profile fetches bookmarks on mount, so the
// MSW response (not preloaded state) decides what the section shows.
describe('Profile Page – Saved Questions', () => {
  const BASE_URL = 'http://localhost:3000/api';
  // One stable object: a new userInfo per reducer call would re-run Profile's
  // existing stats effect (keyed on userInfo) after every dispatched action.
  const userInfo = { userId: 'user-1', name: 'Alice Johnson', token: 'mock-jwt-token-alice' };

  const renderProfileWithBookmarks = () => {
    const store = configureStore({
      reducer: {
        bookmarks: bookmarkReducer,
        user: () => ({ userInfo, loading: false, error: null }),
      },
    });
    return render(
      <Provider store={store}>
        <BrowserRouter>
          <Profile />
        </BrowserRouter>
      </Provider>
    );
  };

  const findSavedCard = async (title) => {
    const titleLink = await screen.findByText(title);
    return titleLink.closest('.qcard');
  };

  it('shows the Saved Questions heading', async () => {
    renderProfileWithBookmarks();
    expect(await screen.findByText('Saved Questions')).toBeInTheDocument();
  });

  it('shows a friendly empty state when nothing is saved (AC-18)', async () => {
    server.use(
      http.get(`${BASE_URL}/bookmarks`, () =>
        HttpResponse.json({ success: true, message: 'Bookmarks fetched successfully', data: [] }),
      ),
    );
    renderProfileWithBookmarks();

    expect(await screen.findByText(/no saved questions yet/i)).toBeInTheDocument();
    expect(screen.getByText(/use the bookmark icon on any question/i)).toBeInTheDocument();
  });

  it('lists saved questions with the existing question list UI (AC-17)', async () => {
    renderProfileWithBookmarks();

    for (const question of mockBookmarks) {
      expect(await screen.findByText(question.title)).toBeInTheDocument();
    }
    // QuestionList's search box is part of the reused UI.
    expect(screen.getByPlaceholderText(/search questions/i)).toBeInTheDocument();
    expect(screen.queryByText(/no saved questions yet/i)).not.toBeInTheDocument();
  });

  it('keeps an unsaved card in place with an outline icon until the next load (AC-19)', async () => {
    renderProfileWithBookmarks();
    const card = await findSavedCard(mockBookmarks[0].title);

    await userEvent.click(within(card).getByRole('button', { name: 'Unsave question' }));

    const button = await within(card).findByRole('button', { name: 'Save question' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(mockBookmarks[0].title)).toBeInTheDocument();
  });

  it('shows a message when saved questions cannot be loaded', async () => {
    server.use(
      http.get(`${BASE_URL}/bookmarks`, () =>
        HttpResponse.json({ success: false, message: 'Token is not valid.' }, { status: 401 }),
      ),
    );
    renderProfileWithBookmarks();

    expect(await screen.findByText("Couldn't load saved questions.")).toBeInTheDocument();
  });
});
