import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getBookmarksService,
  saveBookmarkService,
  unsaveBookmarkService,
} from "../../../src/services/bookmarkService.js";
import Bookmark from "../../../src/models/Bookmark.js";
import Question from "../../../src/models/Question.js";
import Answer from "../../../src/models/Answer.js";

vi.mock("../../../src/models/Bookmark.js");
vi.mock("../../../src/models/Question.js");
vi.mock("../../../src/models/Answer.js");

const USER_ID = "507f1f77bcf86cd799439011";
const QUESTION_ID = "507f1f77bcf86cd799439022";

// Bookmark.find(...).sort(...).populate(...) resolving to `result`.
const mockFindChain = (result) => {
  const populate = vi.fn().mockResolvedValue(result);
  const sort = vi.fn().mockReturnValue({ populate });
  Bookmark.find = vi.fn().mockReturnValue({ sort });
  return { sort, populate };
};

describe("bookmarkService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getBookmarksService", () => {
    it("should query the user's bookmarks newest-saved first with the question populated", async () => {
      // Arrange
      const { sort, populate } = mockFindChain([]);

      // Act
      await getBookmarksService(USER_ID);

      // Assert
      expect(Bookmark.find).toHaveBeenCalledWith({ user: USER_ID });
      expect(sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
      expect(populate).toHaveBeenCalledWith({
        path: "question",
        populate: [{ path: "author", select: "name" }, { path: "tags" }],
      });
    });

    it("should return the saved questions with answerCount attached, in query order", async () => {
      // Arrange
      const q1 = { _id: "q1", title: "Newest", author: { _id: "u1", name: "Alice" }, tags: [] };
      const q2 = {
        _id: "q2",
        title: "Older",
        toObject: () => ({ _id: "q2", title: "Older", author: { _id: "u2", name: "Bob" }, tags: [] }),
      };
      mockFindChain([{ question: q1 }, { question: q2 }]);
      Answer.countDocuments = vi
        .fn()
        .mockImplementation(({ questionId }) => Promise.resolve(questionId === "q1" ? 3 : 0));

      // Act
      const result = await getBookmarksService(USER_ID);

      // Assert
      expect(Answer.countDocuments).toHaveBeenCalledWith({ questionId: "q1" });
      expect(Answer.countDocuments).toHaveBeenCalledWith({ questionId: "q2" });
      expect(result).toEqual([
        { ...q1, answerCount: 3 },
        { _id: "q2", title: "Older", author: { _id: "u2", name: "Bob" }, tags: [], answerCount: 0 },
      ]);
    });

    it("should drop bookmarks whose question no longer exists", async () => {
      // Arrange
      const kept = { _id: "q1", title: "Kept" };
      mockFindChain([{ question: null }, { question: kept }]);
      Answer.countDocuments = vi.fn().mockResolvedValue(0);

      // Act
      const result = await getBookmarksService(USER_ID);

      // Assert
      expect(result).toEqual([{ ...kept, answerCount: 0 }]);
      expect(Answer.countDocuments).toHaveBeenCalledTimes(1);
    });

    it("should return an empty array (not throw) when nothing is saved", async () => {
      // Arrange
      mockFindChain([]);

      // Act & Assert
      await expect(getBookmarksService(USER_ID)).resolves.toEqual([]);
    });
  });

  describe("saveBookmarkService", () => {
    it("should create the bookmark and report created: true", async () => {
      // Arrange
      Question.exists = vi.fn().mockResolvedValue({ _id: QUESTION_ID });
      Bookmark.create = vi.fn().mockResolvedValue({});

      // Act
      const result = await saveBookmarkService(USER_ID, QUESTION_ID);

      // Assert
      expect(Question.exists).toHaveBeenCalledWith({ _id: QUESTION_ID });
      expect(Bookmark.create).toHaveBeenCalledWith({ user: USER_ID, question: QUESTION_ID });
      expect(result).toEqual({ created: true });
    });

    it("should report created: false when the bookmark already exists (duplicate key)", async () => {
      // Arrange
      Question.exists = vi.fn().mockResolvedValue({ _id: QUESTION_ID });
      const duplicateKeyError = Object.assign(new Error("E11000 duplicate key error"), { code: 11000 });
      Bookmark.create = vi.fn().mockRejectedValue(duplicateKeyError);

      // Act
      const result = await saveBookmarkService(USER_ID, QUESTION_ID);

      // Assert
      expect(result).toEqual({ created: false });
    });

    it("should rethrow any other database error", async () => {
      // Arrange
      Question.exists = vi.fn().mockResolvedValue({ _id: QUESTION_ID });
      const dbError = new Error("connection lost");
      Bookmark.create = vi.fn().mockRejectedValue(dbError);

      // Act & Assert
      await expect(saveBookmarkService(USER_ID, QUESTION_ID)).rejects.toBe(dbError);
    });

    it("should throw 404 when the question does not exist", async () => {
      // Arrange
      Question.exists = vi.fn().mockResolvedValue(null);
      Bookmark.create = vi.fn();

      // Act & Assert
      await expect(saveBookmarkService(USER_ID, QUESTION_ID)).rejects.toMatchObject({
        message: "Question not found",
        statusCode: 404,
      });
      expect(Bookmark.create).not.toHaveBeenCalled();
    });

    it("should throw 400 for a malformed question ID without touching the database", async () => {
      // Arrange
      Question.exists = vi.fn();
      Bookmark.create = vi.fn();

      // Act & Assert
      await expect(saveBookmarkService(USER_ID, "not-an-id")).rejects.toMatchObject({
        message: "Invalid question ID",
        statusCode: 400,
      });
      expect(Question.exists).not.toHaveBeenCalled();
      expect(Bookmark.create).not.toHaveBeenCalled();
    });
  });

  describe("unsaveBookmarkService", () => {
    it("should delete only this user's bookmark for the question", async () => {
      // Arrange
      Bookmark.deleteOne = vi.fn().mockResolvedValue({ deletedCount: 1 });

      // Act
      await unsaveBookmarkService(USER_ID, QUESTION_ID);

      // Assert
      expect(Bookmark.deleteOne).toHaveBeenCalledWith({ user: USER_ID, question: QUESTION_ID });
    });

    it("should succeed when there was nothing to delete", async () => {
      // Arrange
      Bookmark.deleteOne = vi.fn().mockResolvedValue({ deletedCount: 0 });

      // Act & Assert
      await expect(unsaveBookmarkService(USER_ID, QUESTION_ID)).resolves.toBeUndefined();
    });

    it("should not require the question to exist", async () => {
      // Arrange
      Bookmark.deleteOne = vi.fn().mockResolvedValue({ deletedCount: 1 });
      Question.exists = vi.fn();

      // Act
      await unsaveBookmarkService(USER_ID, QUESTION_ID);

      // Assert
      expect(Question.exists).not.toHaveBeenCalled();
    });

    it("should throw 400 for a malformed question ID without touching the database", async () => {
      // Arrange
      Bookmark.deleteOne = vi.fn();

      // Act & Assert
      await expect(unsaveBookmarkService(USER_ID, "not-an-id")).rejects.toMatchObject({
        message: "Invalid question ID",
        statusCode: 400,
      });
      expect(Bookmark.deleteOne).not.toHaveBeenCalled();
    });
  });
});
