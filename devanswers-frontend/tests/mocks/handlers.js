import { http, HttpResponse } from "msw";
import {
  mockUsers,
  mockQuestions,
  mockAnswers,
  mockTags,
  mockBookmarks,
  mockAuthResponse,
} from "./mockData";

const BASE_URL = "http://localhost:3000/api";

// ── Helpers for the edit (PUT) handlers, which mirror the real backend ──────
// Maps a mock JWT to its user id, as authHandler does for real tokens.
const userIdFromRequest = (request) => {
  const token = request.headers.get("Authorization")?.replace("Bearer ", "");
  return Object.values(mockUsers).find((user) => user.token === token)?.userId ?? null;
};

const isBlank = (value) => typeof value !== "string" || value.trim() === "";

const parseTagNames = (tags) =>
  typeof tags === "string"
    ? [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))]
    : [];

const errorResponse = (status, message) =>
  HttpResponse.json({ success: false, message }, { status });

export const handlers = [
  // ── Auth endpoints ────────────────────────────────────────────────────────
  http.post(`${BASE_URL}/auth/login`, async ({ request }) => {
    const body = await request.json();

    if (body.email === "alice@example.com" && body.password === "password123") {
      return HttpResponse.json({ data: mockAuthResponse.login });
    }

    return HttpResponse.json(
      { message: "Invalid email or password" },
      { status: 401 },
    );
  }),

  http.post(`${BASE_URL}/auth/register`, async ({ request }) => {
    const body = await request.json();

    if (body.email === "existing@example.com") {
      return HttpResponse.json(
        { message: "Email already exists" },
        { status: 400 },
      );
    }

    return HttpResponse.json({ data: mockAuthResponse.register });
  }),

  // ── Question endpoints ────────────────────────────────────────────────────
  http.get(`${BASE_URL}/questions`, () => {
    return HttpResponse.json({ data: mockQuestions });
  }),

  http.get(`${BASE_URL}/questions/:id`, ({ params }) => {
    const question = mockQuestions.find((q) => q._id === params.id);

    if (!question) {
      return HttpResponse.json(
        { message: "Question not found" },
        { status: 404 },
      );
    }

    return HttpResponse.json({ data: question });
  }),

  http.post(`${BASE_URL}/questions`, async ({ request }) => {
    const body = await request.json();

    const newQuestion = {
      _id: `question-${Date.now()}`,
      ...body,
      voteCount: 0,
      upvotes: [],
      downvotes: [],
      answerCount: 0,
      answers: [],
      author: { _id: body.author, name: mockUsers.user1.name },
      createdAt: new Date().toISOString(),
    };

    return HttpResponse.json({ data: newQuestion }, { status: 201 });
  }),

  http.post(`${BASE_URL}/questions/:id/upvote`, ({ params }) => {
    const question = mockQuestions.find((q) => q._id === params.id);

    if (!question) {
      return HttpResponse.json(
        { message: "Question not found" },
        { status: 404 },
      );
    }

    return HttpResponse.json({
      data: { ...question, voteCount: question.voteCount + 1 },
    });
  }),

  http.post(`${BASE_URL}/questions/:id/downvote`, ({ params }) => {
    const question = mockQuestions.find((q) => q._id === params.id);

    if (!question) {
      return HttpResponse.json(
        { message: "Question not found" },
        { status: 404 },
      );
    }

    return HttpResponse.json({
      data: { ...question, voteCount: question.voteCount - 1 },
    });
  }),

  // Edit: same check order as the real API (401, 400, 404, 403) and the real
  // response shape: populated author/tags, editedAt, no answers/answerCount.
  http.put(`${BASE_URL}/questions/:id`, async ({ request, params }) => {
    const userId = userIdFromRequest(request);
    if (!userId) return errorResponse(401, "Token is not valid.");

    const { title, description, tags } = await request.json();
    if (isBlank(title)) return errorResponse(400, "Title is required");
    if (isBlank(description)) return errorResponse(400, "Description is required");
    const tagNames = parseTagNames(tags);
    if (tagNames.length === 0) return errorResponse(400, "At least one tag is required");

    const question = mockQuestions.find((q) => q._id === params.id);
    if (!question) return errorResponse(404, "Question not found");
    if (question.author._id !== userId) {
      return errorResponse(403, "Not authorized to update this question");
    }

    const updated = {
      ...question,
      title: title.trim(),
      description,
      tags: tagNames.map((name) => ({
        _id: mockTags.find((tag) => tag.name === name)?._id ?? `tag-${name}`,
        name,
      })),
      editedAt: new Date().toISOString(),
    };
    delete updated.answers;
    delete updated.answerCount;

    return HttpResponse.json({
      success: true,
      message: "Question updated successfully",
      data: updated,
    });
  }),

  // ── Answer endpoints ──────────────────────────────────────────────────────
  http.put(`${BASE_URL}/answers/:answerId`, async ({ request, params }) => {
    const userId = userIdFromRequest(request);
    if (!userId) return errorResponse(401, "Token is not valid.");

    const { answerText } = await request.json();
    if (isBlank(answerText)) return errorResponse(400, "Answer text is required");

    const answer = mockAnswers.find((a) => a._id === params.answerId);
    if (!answer) return errorResponse(404, "Answer not found");
    if (answer.author._id !== userId) {
      return errorResponse(403, "Not authorized to update this answer");
    }

    return HttpResponse.json({
      success: true,
      message: "Answer updated successfully",
      data: { ...answer, answerText, editedAt: new Date().toISOString() },
    });
  }),

  http.post(
    `${BASE_URL}/questions/:questionId/answers`,
    async ({ request, params }) => {
      const body = await request.json();

      const newAnswer = {
        _id: `answer-${Date.now()}`,
        answerText: body.answerText,
        author: { _id: body.author, name: mockUsers.user1.name },
        voteCount: 0,
        upvotes: [],
        downvotes: [],
        createdAt: new Date().toISOString(),
      };

      return HttpResponse.json({ data: newAnswer }, { status: 201 });
    },
  ),

  http.post(`${BASE_URL}/answers/:id/upvote`, ({ params }) => {
    const answer = mockAnswers.find((a) => a._id === params.id);

    if (!answer) {
      return HttpResponse.json(
        { message: "Answer not found" },
        { status: 404 },
      );
    }

    return HttpResponse.json({
      data: { ...answer, voteCount: answer.voteCount + 1 },
    });
  }),

  http.post(`${BASE_URL}/answers/:id/downvote`, ({ params }) => {
    const answer = mockAnswers.find((a) => a._id === params.id);

    if (!answer) {
      return HttpResponse.json(
        { message: "Answer not found" },
        { status: 404 },
      );
    }

    return HttpResponse.json({
      data: { ...answer, voteCount: answer.voteCount - 1 },
    });
  }),

  // ── Tag endpoints ─────────────────────────────────────────────────────────
  http.get(`${BASE_URL}/tags`, () => {
    return HttpResponse.json({ data: mockTags });
  }),

  http.get(`${BASE_URL}/tags/:tagId/questions`, ({ params }) => {
    const questions = mockQuestions.filter((q) =>
      q.tags.some((t) => t._id === params.tagId),
    );
    return HttpResponse.json({ data: questions });
  }),

  // ── Bookmark endpoints (shapes match the real API) ────────────────────────
  http.get(`${BASE_URL}/bookmarks`, () => {
    return HttpResponse.json({
      success: true,
      message: "Bookmarks fetched successfully",
      data: mockBookmarks,
    });
  }),

  http.post(`${BASE_URL}/bookmarks/:questionId`, ({ params }) => {
    if (!mockQuestions.some((q) => q._id === params.questionId)) {
      return HttpResponse.json(
        { success: false, message: "Question not found" },
        { status: 404 },
      );
    }

    return HttpResponse.json(
      {
        success: true,
        message: "Question saved successfully",
        data: { questionId: params.questionId, saved: true },
      },
      { status: 201 },
    );
  }),

  http.delete(`${BASE_URL}/bookmarks/:questionId`, ({ params }) => {
    return HttpResponse.json({
      success: true,
      message: "Question removed from saved",
      data: { questionId: params.questionId, saved: false },
    });
  }),

  // ── User stats endpoint ───────────────────────────────────────────────────
  http.get(`${BASE_URL}/auth/stats/:userId`, ({ params }) => {
    return HttpResponse.json({
      success: true,
      data: {
        totalQuestions: 3,
        totalAnswers: 5,
        totalVotesReceived: 12,
        reputation: 75,
      },
    });
  }),
];
