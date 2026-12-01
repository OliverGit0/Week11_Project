// Unit tests for questionSlice.js using Vitest. The tests should verify:
// - The initial state is correctly defined.
// - Reducer state transitions for fetchQuestions (pending, fulfilled, rejected).
// - Creating a new question adds it to the state (postQuestion fulfilled, rejected).
//
// Uses the direct reducer + action creator pattern (same as MLS reducer tests):
// questionReducer(state, thunkAction.fulfilled(payload)) — no service mocking needed.

import { describe, it, expect } from 'vitest';
import questionReducer, {
  fetchQuestions,
  postQuestion,
  editQuestion,
  editAnswer,
} from '../../../src/reducers/questionSlice.js';

describe('questionSlice', () => {
  const initialState = {
    questions: [],
    currentQuestion: null,
    loading: false,
    error: null,
  };

  describe('initial state', () => {
    it('should return initial state', () => {
      const state = questionReducer(undefined, { type: 'unknown' });
      expect(state).toEqual(initialState);
    });
  });

  describe('fetchQuestions async thunk', () => {
    it('should handle pending state', () => {
      const state = questionReducer(initialState, fetchQuestions.pending());

      expect(state.loading).toBe(true);
      expect(state.error).toBeNull();
    });

    it('should handle fulfilled state and populate questions', () => {
      const mockQuestions = [
        { _id: 'q1', title: 'First Question' },
        { _id: 'q2', title: 'Second Question' },
      ];

      const state = questionReducer(
        initialState,
        fetchQuestions.fulfilled(mockQuestions, '')
      );

      expect(state.loading).toBe(false);
      expect(state.questions).toEqual(mockQuestions);
      expect(state.questions).toHaveLength(2);
      expect(state.error).toBeNull();
    });

    it('should handle rejected state', () => {
      const errorMessage = 'Failed to fetch questions';
      const state = questionReducer(
        initialState,
        fetchQuestions.rejected(null, '', null, errorMessage)
      );

      expect(state.loading).toBe(false);
      expect(state.error).toBe(errorMessage);
    });
  });

  describe('postQuestion async thunk', () => {
    it('should add new question to list on fulfilled', () => {
      const existingState = {
        ...initialState,
        questions: [{ _id: 'q1', title: 'Existing Question' }],
      };

      const newQuestion = {
        _id: 'q3',
        title: 'New Question',
        description: 'Description',
        tags: ['redux'],
      };

      const state = questionReducer(
        existingState,
        postQuestion.fulfilled(newQuestion, '', {})
      );

      expect(state.questions).toHaveLength(2);
      expect(state.questions).toContainEqual(newQuestion);
      expect(state.currentQuestion).toEqual(newQuestion);
      expect(state.loading).toBe(false);
    });

    it('should set error on rejected', () => {
      const errorMessage = 'Failed to post question';
      const state = questionReducer(
        initialState,
        postQuestion.rejected(null, '', {}, errorMessage)
      );

      expect(state.loading).toBe(false);
      expect(state.error).toBe(errorMessage);
    });
  });

  // ---- Spec 002: author editing ----
  const answers = [
    { _id: 'a1', answerText: 'First answer', author: { _id: 'u1', name: 'Alice' }, voteCount: 2, editedAt: null },
    { _id: 'a2', answerText: 'Second answer', author: { _id: 'u2', name: 'Bob' }, voteCount: 0, editedAt: null },
  ];
  const currentQuestion = {
    _id: 'q1',
    title: 'Old title',
    description: 'Old description',
    tags: [{ _id: 't1', name: 'old' }],
    author: { _id: 'u1', name: 'Alice' },
    voteCount: 5,
    views: 12,
    editedAt: null,
    answers,
  };
  const loadedState = {
    ...initialState,
    currentQuestion,
    questions: [
      { _id: 'q1', title: 'Old title', description: 'Old description', tags: [], answerCount: 2 },
      { _id: 'q2', title: 'Other question' },
    ],
  };

  describe('editQuestion async thunk', () => {
    const arg = { id: 'q1', title: 'New title', description: 'New description', tags: 'react, hooks' };
    // The real PUT response: populated, editedAt set, no answers/answerCount.
    const payload = {
      _id: 'q1',
      title: 'New title',
      description: 'New description',
      tags: [{ _id: 't2', name: 'react' }, { _id: 't3', name: 'hooks' }],
      author: { _id: 'u1', name: 'Alice' },
      voteCount: 5,
      views: 12,
      editedAt: '2026-11-30T10:00:00.000Z',
    };

    it('should merge the edited fields into currentQuestion and keep answers, author and votes', () => {
      const state = questionReducer(loadedState, editQuestion.fulfilled(payload, 'req', arg));

      expect(state.currentQuestion).toMatchObject({
        title: 'New title',
        description: 'New description',
        tags: payload.tags,
        editedAt: payload.editedAt,
        author: currentQuestion.author,
        voteCount: 5,
        views: 12,
      });
      expect(state.currentQuestion.answers).toEqual(answers);
    });

    it('should update the matching entry in questions[] and leave others alone', () => {
      const state = questionReducer(loadedState, editQuestion.fulfilled(payload, 'req', arg));

      expect(state.questions[0]).toMatchObject({
        title: 'New title',
        description: 'New description',
        tags: payload.tags,
        editedAt: payload.editedAt,
        answerCount: 2,
      });
      expect(state.questions[1]).toEqual(loadedState.questions[1]);
    });

    it('should not touch currentQuestion when a different question was edited', () => {
      const state = questionReducer(
        loadedState,
        editQuestion.fulfilled({ ...payload, _id: 'q2' }, 'req', { ...arg, id: 'q2' }),
      );

      expect(state.currentQuestion).toEqual(currentQuestion);
    });

    // QuestionDetail swaps the whole page to a spinner / error view on these.
    it('should not change loading or error on pending or rejected', () => {
      const pending = questionReducer(loadedState, editQuestion.pending('req', arg));
      const rejected = questionReducer(
        loadedState,
        editQuestion.rejected(null, 'req', arg, 'Not authorized to update this question'),
      );

      for (const state of [pending, rejected]) {
        expect(state.loading).toBe(false);
        expect(state.error).toBeNull();
        expect(state.currentQuestion).toEqual(currentQuestion);
      }
    });
  });

  describe('editAnswer async thunk', () => {
    const arg = { answerId: 'a1', answerText: 'Edited answer' };
    const payload = {
      _id: 'a1',
      answerText: 'Edited answer',
      author: { _id: 'u1', name: 'Alice' },
      voteCount: 2,
      editedAt: '2026-11-30T10:05:00.000Z',
    };

    it('should update only the matching answer text and editedAt', () => {
      const state = questionReducer(loadedState, editAnswer.fulfilled(payload, 'req', arg));

      expect(state.currentQuestion.answers[0]).toEqual({
        ...answers[0],
        answerText: 'Edited answer',
        editedAt: payload.editedAt,
      });
      expect(state.currentQuestion.answers[1]).toEqual(answers[1]);
      expect(state.currentQuestion.title).toBe('Old title');
    });

    it('should not change loading or error on pending or rejected', () => {
      const pending = questionReducer(loadedState, editAnswer.pending('req', arg));
      const rejected = questionReducer(
        loadedState,
        editAnswer.rejected(null, 'req', arg, 'Answer text is required'),
      );

      for (const state of [pending, rejected]) {
        expect(state.loading).toBe(false);
        expect(state.error).toBeNull();
        expect(state.currentQuestion.answers).toEqual(answers);
      }
    });
  });
});
