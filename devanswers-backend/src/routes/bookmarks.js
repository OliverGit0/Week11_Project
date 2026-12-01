import express from "express";
import {
  getBookmarks,
  saveBookmark,
  unsaveBookmark,
} from "../controllers/bookmarkController.js";
import authenticate from "../middleware/authHandler.js";

const router = express.Router();

// Protected routes - authentication required
router.get("/", authenticate, getBookmarks);
router.post("/:questionId", authenticate, saveBookmark);
router.delete("/:questionId", authenticate, unsaveBookmark);

export default router;
