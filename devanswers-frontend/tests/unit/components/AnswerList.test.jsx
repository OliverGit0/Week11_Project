import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Provider, useSelector } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import AnswerList from '../../../src/components/Answer/AnswerList';
import questionReducer from '../../../src/reducers/questionSlice';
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

const mockAnswers = [
  {
    _id: 'a1',
    answerText: 'Use the useState hook for local state.',
    author: { _id: 'user-2', name: 'Alice' },
    voteCount: 5,
    createdAt: '2026-01-15T12:00:00.000Z',
  },
  {
    _id: 'a2',
    answerText: 'You can also try lifting state up.',
    author: { _id: 'user-3', name: 'Bob' },
    voteCount: -2,
    createdAt: '2026-01-15T13:00:00.000Z',
  },
];

const renderAnswerList = (answers = mockAnswers) => {
  const store = createMockStore();
  return render(
    <Provider store={store}>
      <AnswerList answers={answers} />
    </Provider>
  );
};

describe('AnswerList Component', () => {
  it('renders all answer texts', () => {
    renderAnswerList();
    expect(screen.getByText('Use the useState hook for local state.')).toBeInTheDocument();
    expect(screen.getByText('You can also try lifting state up.')).toBeInTheDocument();
  });

  it('renders answer authors', () => {
    renderAnswerList();
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });

  it('renders answer vote counts', () => {
    renderAnswerList();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('-2')).toBeInTheDocument();
  });

  it('renders the answers count heading', () => {
    renderAnswerList();
    expect(screen.getByText('2 Answers')).toBeInTheDocument();
  });

  it('shows singular "Answer" for one answer', () => {
    renderAnswerList([mockAnswers[0]]);
    expect(screen.getByText('1 Answer')).toBeInTheDocument();
  });

  it('renders upvote and downvote buttons for each answer', () => {
    renderAnswerList();
    const buttons = screen.getAllByRole('button');
    // At least 2 upvote + 2 downvote = 4 buttons
    expect(buttons.length).toBeGreaterThanOrEqual(4);
  });

  it('renders "Answered by" label for each answer', () => {
    renderAnswerList();
    const answeredByTexts = screen.getAllByText(/Answered by/i);
    expect(answeredByTexts).toHaveLength(2);
  });

  it('renders empty state when no answers provided', () => {
    renderAnswerList([]);
    expect(screen.getByText(/No answers yet/i)).toBeInTheDocument();
  });

  it('shows "0 Answers" heading when answers array is empty', () => {
    renderAnswerList([]);
    expect(screen.getByText('0 Answers')).toBeInTheDocument();
  });
});

// Spec 002: author editing. In mockAnswers, a1 is by user-2 and a2 by user-3.
describe('AnswerList – author editing', () => {
  const renderAs = (userInfo, answers = mockAnswers) => {
    const store = configureStore({
      reducer: {
        question: questionReducer,
        user: () => ({ userInfo, loading: false, error: null }),
      },
    });
    return render(
      <Provider store={store}>
        <AnswerList answers={answers} />
      </Provider>
    );
  };

  it("shows a pencil only on the logged-in user's own answers (AC-9)", () => {
    renderAs({ userId: 'user-2' });

    const pencils = screen.getAllByRole('button', { name: 'Edit answer' });
    expect(pencils).toHaveLength(1);
    const card = pencils[0].closest('.alist-answer-card');
    expect(within(card).getByText('Use the useState hook for local state.')).toBeInTheDocument();
  });

  it('shows no pencils to anonymous visitors (AC-9)', () => {
    renderAs(null);
    expect(screen.queryByRole('button', { name: 'Edit answer' })).not.toBeInTheDocument();
  });

  it('shows the edited indicator only on edited answers (AC-16)', () => {
    renderAs({ userId: 'user-1' }, [
      { ...mockAnswers[0], editedAt: null },
      { ...mockAnswers[1], editedAt: '2026-11-30T10:20:00.000Z' },
    ]);

    const indicators = screen.getAllByText(/^Edited /);
    expect(indicators).toHaveLength(1);
    const card = indicators[0].closest('.alist-answer-card');
    expect(within(card).getByText('You can also try lifting state up.')).toBeInTheDocument();
  });

  it('edits an answer in place and shows the new text and indicator immediately (AC-11, AC-13)', async () => {
    // Render from the store, as QuestionDetail does. answer-2 is Alice's (user-1).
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
      return <AnswerList answers={question.answers} question={question} />;
    };
    render(
      <Provider store={store}>
        <FromStore />
      </Provider>
    );

    await userEvent.click(screen.getByRole('button', { name: 'Edit answer' }));
    const textArea = screen.getByLabelText('Answer text');
    expect(textArea).toHaveValue(mockQuestions[0].answers[1].answerText);

    await userEvent.clear(textArea);
    await userEvent.type(textArea, 'Lift state up to the nearest common parent.');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    const newText = await screen.findByText('Lift state up to the nearest common parent.');
    const card = newText.closest('.alist-answer-card');
    expect(within(card).getByText(/^Edited /)).toBeInTheDocument();
    expect(screen.queryByLabelText('Answer text')).not.toBeInTheDocument();
    expect(screen.getByText(mockQuestions[0].answers[0].answerText)).toBeInTheDocument();
  });
});
