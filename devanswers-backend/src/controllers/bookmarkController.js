import {
  getBookmarksService,
  saveBookmarkService,
  unsaveBookmarkService,
} from "../services/bookmarkService.js";

export const getBookmarks = async (req, res) => {
  const savedQuestions = await getBookmarksService(req.user.id);

  res.status(200).json({
    success: true,
    message: "Bookmarks fetched successfully",
    data: savedQuestions,
  });
};

export const saveBookmark = async (req, res) => {
  const { questionId } = req.params;

  const { created } = await saveBookmarkService(req.user.id, questionId);

  res.status(created ? 201 : 200).json({
    success: true,
    message: created ? "Question saved successfully" : "Question already saved",
    data: { questionId, saved: true },
  });
};

export const unsaveBookmark = async (req, res) => {
  const { questionId } = req.params;

  await unsaveBookmarkService(req.user.id, questionId);

  res.status(200).json({
    success: true,
    message: "Question removed from saved",
    data: { questionId, saved: false },
  });
};
