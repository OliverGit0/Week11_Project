import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import AnswerEditForm from '../../../src/components/Answer/AnswerEditForm';
import questionReducer from '../../../src/reducers/questionSlice';
import { mockQuestions, mockAnswers, mockUsers } from '../../mocks/mockData';

// answer-2 is authored by user-1 (Alice); answer-1 by user-2 (Bob).
const aliceInfo = { userId: mockUsers.user1.userId, token: mockUsers.user1.token, name: 'Alice Johnson' };
const aliceAnswer = mockAnswers[1];
const bobAnswer = mockAnswers[0];

const renderForm = (answer = aliceAnswer) => {
  const store = configureStore({
    reducer: {
      question: questionReducer,
      user: () => ({ userInfo: aliceInfo, loading: false, error: null }),
    },
    preloadedState: {
      question: { questions: [], currentQuestion: mockQuestions[0], loading: false, error: null },
    },
  });
  const onCancel = vi.fn();
  const onSaved = vi.fn();
  render(
    <Provider store={store}>
      <AnswerEditForm answer={answer} onCancel={onCancel} onSaved={onSaved} />
    </Provider>,
  );
  return { store, onCancel, onSaved };
};

const textArea = () => screen.getByLabelText('Answer text');
const saveButton = () => screen.getByRole('button', { name: 'Save changes' });

describe('AnswerEditForm Component', () => {
  it('is pre-filled with the current answer text (AC-11)', () => {
    renderForm();
    expect(textArea()).toHaveValue(aliceAnswer.answerText);
  });

  it('disables Save while nothing has changed (AC-12)', async () => {
    renderForm();
    expect(saveButton()).toBeDisabled();

    await userEvent.type(textArea(), ' More detail.');
    expect(saveButton()).toBeEnabled();
  });

  it('blocks saving blank text and explains why (AC-12)', async () => {
    renderForm();

    await userEvent.clear(textArea());
    await userEvent.type(textArea(), '   ');

    expect(screen.getByText('Answer text is required')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('calls onCancel and sends nothing when cancelled (AC-14)', async () => {
    const { store, onCancel, onSaved } = renderForm();

    await userEvent.type(textArea(), ' changed');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(store.getState().question.currentQuestion.answers[1].answerText).toBe(aliceAnswer.answerText);
  });

  it('saves the edit, updates the answer in the store and calls onSaved (AC-13)', async () => {
    const { store, onSaved } = renderForm();

    await userEvent.clear(textArea());
    await userEvent.type(textArea(), 'Lift state up, or reach for context when it gets deep.');
    await userEvent.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const [first, second] = store.getState().question.currentQuestion.answers;
    expect(second.answerText).toBe('Lift state up, or reach for context when it gets deep.');
    expect(second.editedAt).toEqual(expect.any(String));
    expect(first).toEqual(mockAnswers[0]);
  });

  it('keeps the form open with the input and shows the server message when saving fails (AC-15)', async () => {
    // Alice is not the author of answer-1, so the API answers 403.
    const { onSaved } = renderForm(bobAnswer);

    await userEvent.type(textArea(), ' (my edit)');
    await userEvent.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Not authorized to update this answer');
    expect(textArea()).toHaveValue(`${bobAnswer.answerText} (my edit)`);
    expect(onSaved).not.toHaveBeenCalled();
    expect(saveButton()).toBeEnabled();
  });
});
