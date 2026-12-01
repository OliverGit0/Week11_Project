import { describe, it, expect, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import questionReducer, {
  fetchQuestionById,
  editQuestion,
  editAnswer,
} from '../../src/reducers/questionSlice';
import { mockQuestions } from '../mocks/mockData';

/**
 * Integration Tests: Edit Flow with Redux + MSW
 * Verifies that author-editing Redux actions work correctly with MSW-intercepted API calls.
 * No component rendering — pure Redux + API integration.
 * question-1 and answer-2 are Alice's (user-1); question-2 and answer-1 are Bob's.
 */

const createTestStore = () => {
  return configureStore({
    reducer: {
      question: questionReducer,
      user: () => ({
        userInfo: { userId: 'user-1', token: 'mock-jwt-token-alice', name: 'Alice Johnson' },
        loading: false,
        error: null,
      }),
    },
  });
};

describe('Edit Flow Integration Tests (Redux + MSW)', () => {
  let store;

  beforeEach(async () => {
    store = createTestStore();
    await store.dispatch(fetchQuestionById('question-1'));
  });

  it('should edit a question and keep its answers', async () => {
    const result = await store.dispatch(editQuestion({
      id: 'question-1',
      title: '  Managing state in React  ',
      description: 'Updated description',
      tags: 'react, hooks, react',
    }));

    expect(editQuestion.fulfilled.match(result)).toBe(true);
    const { currentQuestion, loading, error } = store.getState().question;
    expect(currentQuestion.title).toBe('Managing state in React');
    expect(currentQuestion.description).toBe('Updated description');
    expect(currentQuestion.tags.map((t) => t.name)).toEqual(['react', 'hooks']);
    expect(currentQuestion.editedAt).toEqual(expect.any(String));
    expect(currentQuestion.answers).toEqual(mockQuestions[0].answers);
    expect(loading).toBe(false);
    expect(error).toBeNull();
  });

  it('should edit an answer in place', async () => {
    const result = await store.dispatch(editAnswer({ answerId: 'answer-2', answerText: 'Edited answer' }));

    expect(editAnswer.fulfilled.match(result)).toBe(true);
    const [first, second] = store.getState().question.currentQuestion.answers;
    expect(second.answerText).toBe('Edited answer');
    expect(second.editedAt).toEqual(expect.any(String));
    expect(first).toEqual(mockQuestions[0].answers[0]);
  });

  it("should reject editing someone else's post and leave the state untouched", async () => {
    const before = store.getState().question;

    const questionResult = await store.dispatch(editQuestion({
      id: 'question-2', title: 'Hijack', description: 'Hijack', tags: 'x',
    }));
    const answerResult = await store.dispatch(editAnswer({ answerId: 'answer-1', answerText: 'Hijack' }));

    expect(questionResult.payload).toBe('Not authorized to update this question');
    expect(answerResult.payload).toBe('Not authorized to update this answer');
    expect(store.getState().question).toEqual(before);
  });

  it('should reject blank content with the server message', async () => {
    const result = await store.dispatch(editQuestion({
      id: 'question-1', title: '   ', description: 'Desc', tags: 'react',
    }));

    expect(editQuestion.rejected.match(result)).toBe(true);
    expect(result.payload).toBe('Title is required');
    expect(store.getState().question.error).toBeNull();
  });
});
