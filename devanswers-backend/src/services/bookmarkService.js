import mongoose from "mongoose";
import Bookmark from "../models/Bookmark.js";
import Question from "../models/Question.js";
import Answer from "../models/Answer.js";
import { createAppError } from "../utils/createAppError.js";

const DUPLICATE_KEY_ERROR = 11000;

const assertValidQuestionId = (questionId) => {
  if (!mongoose.isValidObjectId(questionId)) {
    throw createAppError("Invalid question ID", 400);
  }
};

export const getBookmarksService = async (userId) => {
  // _id breaks ties between bookmarks saved in the same millisecond, so
  // "most recently saved first" stays deterministic.
  const bookmarks = await Bookmark.find({ user: userId })
    .sort({ createdAt: -1, _id: -1 })
    .populate({
      path: "question",
      populate: [{ path: "author", select: "name" }, { path: "tags" }],
    });

  // A bookmark outlives its question if the question is deleted; skip those.
  const savedQuestions = bookmarks
    .map((bookmark) => bookmark.question)
    .filter(Boolean);

  // Same shape as GET /api/questions items, so the frontend can reuse QuestionList.
  return Promise.all(
    savedQuestions.map(async (q) => {
      const answerCount = await Answer.countDocuments({ questionId: q._id });
      return { ...(q.toObject?.() ?? q), answerCount };
    }),
  );
};

export const saveBookmarkService = async (userId, questionId) => {
  assertValidQuestionId(questionId);

  const questionExists = await Question.exists({ _id: questionId });
  if (!questionExists) {
    throw createAppError("Question not found", 404);
  }

  try {
    await Bookmark.create({ user: userId, question: questionId });
    return { created: true };
  } catch (error) {
    // The unique { user, question } index makes saving idempotent: a duplicate
    // (including two concurrent saves) means it is already saved.
    if (error.code === DUPLICATE_KEY_ERROR) {
      return { created: false };
    }
    throw error;
  }
};

export const unsaveBookmarkService = async (userId, questionId) => {
  assertValidQuestionId(questionId);

  // Idempotent, and deliberately no question-exists check, so a bookmark left
  // behind by a deleted question can still be removed.
  await Bookmark.deleteOne({ user: userId, question: questionId });
};
