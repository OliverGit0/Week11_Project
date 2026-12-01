import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Provider, useSelector } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import QuestionContent from '../../../src/components/Question/QuestionContent';
import questionReducer from '../../../src/reducers/questionSlice';
import bookmarkReducer from '../../../src/reducers/bookmarkSlice';
import { mockQuestions, mockUsers } from '../../mocks/mockData';

const createMockStore = () => {
  return configureStore({
    reducer: {
      question: questionReducer,
      user: () => ({
        userInfo: { userId: 'user-1' },
        loading: false,
        error: null,
      }),
    },
  });
};

const mockQuestion = {
  _id: 'q1',
  title: 'How do I use the useEffect hook?',
  description: 'I have trouble with the dependency array.',
  voteCount: 8,
  tags: [
    { _id: 't1', name: 'react' },
    { _id: 't2', name: 'hooks' },
  ],
  author: { _id: 'user-2', name: 'Alice' },
  createdAt: '2026-01-15T00:00:00.000Z',
};

const renderQuestionContent = (question = mockQuestion) => {
  const store = createMockStore();
  return render(
    <Provider store={store}>
      <QuestionContent question={question} />
    </Provider>
  );
};

describe('QuestionContent Component', () => {
  it('renders the question title', () => {
    renderQuestionContent();
    expect(screen.getByText('How do I use the useEffect hook?')).toBeInTheDocument();
  });

  it('renders the question description', () => {
    renderQuestionContent();
    expect(screen.getByText('I have trouble with the dependency array.')).toBeInTheDocument();
  });

  it('renders the vote count', () => {
    renderQuestionContent();
    expect(screen.getByText('8')).toBeInTheDocument();
  });

  it('renders tags as badges', () => {
    renderQuestionContent();
    expect(screen.getByText('react')).toBeInTheDocument();
    expect(screen.getByText('hooks')).toBeInTheDocument();
  });

  it('renders the author name', () => {
    renderQuestionContent();
    expect(screen.getByText('Alice')).toBeInTheDocument();
  });

  it('renders upvote and downvote buttons', () => {
    renderQuestionContent();
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(2);
  });

  it('renders the "Asked" date text', () => {
    renderQuestionContent();
    expect(screen.getByText(/Asked/i)).toBeInTheDocument();
  });

  it('renders "Posted by" label for the author', () => {
    renderQuestionContent();
    expect(screen.getByText(/Posted by/i)).toBeInTheDocument();
  });

  // Bookmarks (spec 001)
  it('renders an unpressed bookmark button when the store has no bookmarks slice (AC-20)', () => {
    renderQuestionContent();
    const button = screen.getByRole('button', { name: 'Save question' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders a pressed bookmark button when the question is saved (AC-11)', () => {
    const store = configureStore({
      reducer: {
        question: questionReducer,
        bookmarks: bookmarkReducer,
        user: () => ({ userInfo: { userId: 'user-1' }, loading: false, error: null }),
      },
      preloadedState: {
        bookmarks: { ids: ['q1'], savedQuestions: [], loading: false, error: null, pendingIds: [] },
      },
    });
    render(
      <Provider store={store}>
        <QuestionContent question={mockQuestion} />
      </Provider>
    );

    const button = screen.getByRole('button', { name: 'Unsave question' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });
});

// Spec 002: author editing. mockQuestion is authored by user-2.
describe('QuestionContent – author editing', () => {
  const renderAs = (userInfo, question = mockQuestion) => {
    const store = configureStore({
      reducer: {
        question: questionReducer,
        user: () => ({ userInfo, loading: false, error: null }),
      },
    });
    return render(
      <Provider store={store}>
        <QuestionContent question={question} />
      </Provider>
    );
  };

  it('shows the pencil to the author, after the bookmark button (AC-8)', () => {
    renderAs({ userId: 'user-2' });

    const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(labels).toContain('Edit question');
    expect(labels.indexOf('Save question')).toBeLessThan(labels.indexOf('Edit question'));
  });

  it('hides the pencil from other users and anonymous visitors (AC-8)', () => {
    const { unmount } = renderAs({ userId: 'user-1' });
    expect(screen.queryByRole('button', { name: 'Edit question' })).not.toBeInTheDocument();
    unmount();

    renderAs(null);
    expect(screen.queryByRole('button', { name: 'Edit question' })).not.toBeInTheDocument();
  });

  it('opens a pre-filled form and Cancel restores the view without changes (AC-11, AC-14)', async () => {
    renderAs({ userId: 'user-2' });

    await userEvent.click(screen.getByRole('button', { name: 'Edit question' }));
    expect(screen.getByLabelText('Title')).toHaveValue(mockQuestion.title);
    expect(screen.getByLabelText('Tags')).toHaveValue('react, hooks');

    await userEvent.type(screen.getByLabelText('Title'), ' changed');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
    expect(screen.getByText(mockQuestion.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit question' })).toBeInTheDocument();
  });

  it('shows the edited indicator only when editedAt is set (AC-16)', () => {
    const { unmount } = renderAs({ userId: 'user-1' }, { ...mockQuestion, editedAt: null });
    expect(screen.queryByText(/^Edited /)).not.toBeInTheDocument();
    unmount();

    renderAs({ userId: 'user-1' }, { ...mockQuestion, editedAt: '2026-11-30T10:15:00.000Z' });
    expect(screen.getByText(/^Edited /)).toBeInTheDocument();
  });

  it('shows the saved content and the indicator immediately after saving (AC-13)', async () => {
    // Render from the store, as QuestionDetail does, so the save flows back in.
    const store = configureStore({
      reducer: {
        question: questionReducer,
        user: () => ({
          userInfo: { userId: mockUsers.user1.userId, token: mockUsers.user1.token },
          loading: false,
          error: null,
        }),
      },
      preloadedState: {
        question: { questions: [], currentQuestion: mockQuestions[0], loading: false, error: null },
      },
    });
    const FromStore = () => {
      const question = useSelector((state) => state.question.currentQuestion);
      return <QuestionContent question={question} />;
    };
    render(
      <Provider store={store}>
        <FromStore />
      </Provider>
    );

    await userEvent.click(screen.getByRole('button', { name: 'Edit question' }));
    await userEvent.clear(screen.getByLabelText('Title'));
    await userEvent.type(screen.getByLabelText('Title'), 'State in React, revisited');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('State in React, revisited')).toBeInTheDocument();
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
    expect(screen.getByText(/^Edited /)).toBeInTheDocument();
  });
});
