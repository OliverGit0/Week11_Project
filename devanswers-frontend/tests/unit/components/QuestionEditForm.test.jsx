import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import QuestionEditForm from '../../../src/components/Question/QuestionEditForm';
import questionReducer from '../../../src/reducers/questionSlice';
import { mockQuestions, mockUsers } from '../../mocks/mockData';

// question-1 is authored by user-1 (Alice); question-2 by user-2 (Bob).
const aliceInfo = { userId: mockUsers.user1.userId, token: mockUsers.user1.token, name: 'Alice Johnson' };

const renderForm = (question = mockQuestions[0]) => {
  const store = configureStore({
    reducer: {
      question: questionReducer,
      user: () => ({ userInfo: aliceInfo, loading: false, error: null }),
    },
    preloadedState: {
      question: { questions: [], currentQuestion: question, loading: false, error: null },
    },
  });
  const onCancel = vi.fn();
  const onSaved = vi.fn();
  render(
    <Provider store={store}>
      <QuestionEditForm question={question} onCancel={onCancel} onSaved={onSaved} />
    </Provider>,
  );
  return { store, onCancel, onSaved };
};

const saveButton = () => screen.getByRole('button', { name: 'Save changes' });

describe('QuestionEditForm Component', () => {
  it('is pre-filled with the current title, description and tags (AC-11)', () => {
    renderForm();

    expect(screen.getByLabelText('Title')).toHaveValue(mockQuestions[0].title);
    expect(screen.getByLabelText('Description')).toHaveValue(mockQuestions[0].description);
    expect(screen.getByLabelText('Tags')).toHaveValue('javascript, react');
  });

  it('disables Save while nothing has changed (AC-12)', async () => {
    renderForm();
    expect(saveButton()).toBeDisabled();

    // Whitespace-only changes to the title or tag list still count as unchanged.
    await userEvent.type(screen.getByLabelText('Title'), '   ');
    await userEvent.clear(screen.getByLabelText('Tags'));
    await userEvent.type(screen.getByLabelText('Tags'), 'javascript ,  react');
    expect(saveButton()).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Title'), ' (edited)');
    expect(saveButton()).toBeEnabled();
  });

  it.each([
    ['Title', '', 'Title is required'],
    ['Description', '', 'Description is required'],
    ['Tags', ' , ', 'At least one tag is required'],
  ])('blocks saving and explains why when %s is invalid (AC-12)', async (label, value, message) => {
    renderForm();

    await userEvent.clear(screen.getByLabelText(label));
    if (value) await userEvent.type(screen.getByLabelText(label), value);

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('calls onCancel and sends nothing when cancelled (AC-14)', async () => {
    const { store, onCancel, onSaved } = renderForm();

    await userEvent.type(screen.getByLabelText('Title'), ' changed');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(store.getState().question.currentQuestion.title).toBe(mockQuestions[0].title);
  });

  it('saves the edit, updates the store and calls onSaved (AC-13)', async () => {
    const { store, onSaved } = renderForm();

    await userEvent.clear(screen.getByLabelText('Title'));
    await userEvent.type(screen.getByLabelText('Title'), 'Managing React state, revisited');
    await userEvent.clear(screen.getByLabelText('Tags'));
    await userEvent.type(screen.getByLabelText('Tags'), 'react, hooks');
    await userEvent.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const saved = store.getState().question.currentQuestion;
    expect(saved.title).toBe('Managing React state, revisited');
    expect(saved.tags.map((t) => t.name)).toEqual(['react', 'hooks']);
    expect(saved.editedAt).toEqual(expect.any(String));
    expect(saved.answers).toEqual(mockQuestions[0].answers);
  });

  it('keeps the form open with the input and shows the server message when saving fails (AC-15)', async () => {
    // Alice is not the author of question-2, so the API answers 403.
    const { onSaved } = renderForm(mockQuestions[1]);

    await userEvent.type(screen.getByLabelText('Title'), ' (my edit)');
    await userEvent.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Not authorized to update this question');
    expect(screen.getByLabelText('Title')).toHaveValue(`${mockQuestions[1].title} (my edit)`);
    expect(onSaved).not.toHaveBeenCalled();
    expect(saveButton()).toBeEnabled();
  });
});
