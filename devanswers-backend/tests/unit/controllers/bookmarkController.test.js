import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getBookmarks,
  saveBookmark,
  unsaveBookmark,
} from "../../../src/controllers/bookmarkController.js";
import * as bookmarkService from "../../../src/services/bookmarkService.js";

vi.mock("../../../src/services/bookmarkService.js");

describe("bookmarkController", () => {
  let req, res;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      params: {},
      body: {},
      user: { id: "user123", isAdmin: false },
    };

    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
  });

  describe("getBookmarks", () => {
    it("should return the user's saved questions with 200 status", async () => {
      // Arrange
      const savedQuestions = [{ _id: "q1", title: "Saved", answerCount: 2 }];
      bookmarkService.getBookmarksService = vi.fn().mockResolvedValue(savedQuestions);

      // Act
      await getBookmarks(req, res);

      // Assert
      expect(bookmarkService.getBookmarksService).toHaveBeenCalledWith("user123");
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: "Bookmarks fetched successfully",
        data: savedQuestions,
      });
    });

    it("should propagate service errors", async () => {
      // Arrange
      bookmarkService.getBookmarksService = vi.fn().mockRejectedValue(new Error("boom"));

      // Act & Assert
      await expect(getBookmarks(req, res)).rejects.toThrow("boom");
    });
  });

  describe("saveBookmark", () => {
    it("should return 201 when the bookmark is newly created", async () => {
      // Arrange
      req.params.questionId = "q1";
      bookmarkService.saveBookmarkService = vi.fn().mockResolvedValue({ created: true });

      // Act
      await saveBookmark(req, res);

      // Assert
      expect(bookmarkService.saveBookmarkService).toHaveBeenCalledWith("user123", "q1");
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: "Question saved successfully",
        data: { questionId: "q1", saved: true },
      });
    });

    it("should return 200 when the question was already saved", async () => {
      // Arrange
      req.params.questionId = "q1";
      bookmarkService.saveBookmarkService = vi.fn().mockResolvedValue({ created: false });

      // Act
      await saveBookmark(req, res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: "Question already saved",
        data: { questionId: "q1", saved: true },
      });
    });

    it("should propagate a 404 for a missing question", async () => {
      // Arrange
      req.params.questionId = "missing";
      const error = Object.assign(new Error("Question not found"), { statusCode: 404 });
      bookmarkService.saveBookmarkService = vi.fn().mockRejectedValue(error);

      // Act & Assert
      await expect(saveBookmark(req, res)).rejects.toThrow("Question not found");
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe("unsaveBookmark", () => {
    it("should return 200 with saved: false", async () => {
      // Arrange
      req.params.questionId = "q1";
      bookmarkService.unsaveBookmarkService = vi.fn().mockResolvedValue(undefined);

      // Act
      await unsaveBookmark(req, res);

      // Assert
      expect(bookmarkService.unsaveBookmarkService).toHaveBeenCalledWith("user123", "q1");
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: "Question removed from saved",
        data: { questionId: "q1", saved: false },
      });
    });

    it("should propagate a 400 for a malformed question ID", async () => {
      // Arrange
      req.params.questionId = "not-an-id";
      const error = Object.assign(new Error("Invalid question ID"), { statusCode: 400 });
      bookmarkService.unsaveBookmarkService = vi.fn().mockRejectedValue(error);

      // Act & Assert
      await expect(unsaveBookmark(req, res)).rejects.toThrow("Invalid question ID");
    });
  });
});
