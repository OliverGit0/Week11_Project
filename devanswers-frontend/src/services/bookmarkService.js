import axiosInstance from "../api/axiosInstance.js";
import { BOOKMARK_API } from "../config/config.js";

const authHeaders = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

export const getBookmarks = async (token) => {
  const res = await axiosInstance.get(BOOKMARK_API.GET_ALL, authHeaders(token));
  return res.data.data || [];
};

export const saveBookmark = async (questionId, token) => {
  const res = await axiosInstance.post(BOOKMARK_API.SAVE(questionId), {}, authHeaders(token));
  return res.data.data;
};

export const unsaveBookmark = async (questionId, token) => {
  const res = await axiosInstance.delete(BOOKMARK_API.UNSAVE(questionId), authHeaders(token));
  return res.data.data;
};
