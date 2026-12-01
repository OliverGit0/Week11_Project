import { describe, it, expect, beforeEach, beforeAll } from "vitest";
import request from "supertest";
import "../setup.js";
import app from "../../src/app.js";
import Question from "../../src/models/Question.js";
import Answer from "../../src/models/Answer.js";
import Tag from "../../src/models/Tag.js";
import Bookmark from "../../src/models/Bookmark.js";
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

// Spec: specs/001-bookmarks.md (AC-1 .. AC-10).
// Keep this file under ~100 requests: app.js rate-limits every route per IP.

let userA;
let tokenA;
let userB;
let tokenB;

// Date.now() alone collides when two helpers run in the same millisecond
// (the cause of the known duplicate-tag flake in other files), so add a counter.
let seq = 0;
const unique = (prefix) => `${prefix}-${Date.now()}-${++seq}`;

async function createUserAndLogin(name) {
  const email = `${unique("bookmarkuser")}@example.com`;
  const password = "password123";

  const userRes = await request(app)
    .post("/api/auth/register")
    .send({ name, email, password, isAdmin: false });

  const loginRes = await request(app)
    .post("/api/auth/login")
    .send({ email, password });

  return { user: userRes.body.data, token: loginRes.body.data.token };
}

async function createQuestion(questionData = {}) {
  const tag = await new Tag({ name: unique("tag") }).save();
  const question = new Question({
    title: "Test Question",
    description: "Test Description",
    tags: [tag._id],
    author: userA._id,
    ...questionData,
  });
  await question.save();
  return question;
}

const save = (questionId, token = tokenA) =>
  request(app)
    .post(`/api/bookmarks/${questionId}`)
    .set("Authorization", `Bearer ${token}`);

const unsave = (questionId, token = tokenA) =>
  request(app)
    .delete(`/api/bookmarks/${questionId}`)
    .set("Authorization", `Bearer ${token}`);

const list = (token = tokenA) =>
  request(app).get("/api/bookmarks").set("Authorization", `Bearer ${token}`);

beforeAll(async () => {
  ({ user: userA, token: tokenA } = await createUserAndLogin("Bookmark User A"));
  ({ user: userB, token: tokenB } = await createUserAndLogin("Bookmark User B"));
  // The unique { user, question } index is built asynchronously; the
  // duplicate-save tests below depend on it existing.
  await Bookmark.init();
});

describe("Bookmarks API", () => {
  beforeEach(async () => {
    await Bookmark.deleteMany({});
    await Answer.deleteMany({});
    await Question.deleteMany({});
    await Tag.deleteMany({});
  });

  // -------------------
  // POST /api/bookmarks/:questionId
  // -------------------
  it("POST /api/bookmarks/:questionId -> should save a question and return 201 (AC-1)", async () => {
    const question = await createQuestion();

    const response = await save(question._id);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      success: true,
      message: "Question saved successfully",
      data: { questionId: question._id.toString(), saved: true },
    });
    const stored = await Bookmark.find({ user: userA._id });
    expect(stored).toHaveLength(1);
    expect(stored[0].question.toString()).toBe(question._id.toString());
  });

  it("POST /api/bookmarks/:questionId -> should take the user from the JWT, not the body", async () => {
    const question = await createQuestion();

    const response = await save(question._id).send({ user: userB._id });

    expect(response.status).toBe(201);
    expect(await Bookmark.countDocuments({ user: userA._id })).toBe(1);
    expect(await Bookmark.countDocuments({ user: userB._id })).toBe(0);
  });

  it("POST /api/bookmarks/:questionId -> should return 200 and keep one bookmark when already saved (AC-2)", async () => {
    const question = await createQuestion();
    await save(question._id);

    const response = await save(question._id);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: "Question already saved",
      data: { questionId: question._id.toString(), saved: true },
    });
    expect(await Bookmark.countDocuments({ user: userA._id })).toBe(1);
  });

  it("POST /api/bookmarks/:questionId -> should keep exactly one bookmark under concurrent saves (AC-2)", async () => {
    const question = await createQuestion();

    const responses = await Promise.all([save(question._id), save(question._id)]);

    expect(responses.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await Bookmark.countDocuments({ user: userA._id })).toBe(1);
  });

  it("POST /api/bookmarks/:questionId -> should return 404 for a question that does not exist (AC-7)", async () => {
    const response = await save(new mongoose.Types.ObjectId());

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Question not found");
    expect(await Bookmark.countDocuments({})).toBe(0);
  });

  it("POST /api/bookmarks/:questionId -> should return 400 for a malformed question ID (AC-8)", async () => {
    const response = await save("not-an-id");

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Invalid question ID");
  });

  // -------------------
  // DELETE /api/bookmarks/:questionId
  // -------------------
  it("DELETE /api/bookmarks/:questionId -> should remove a saved question (AC-3)", async () => {
    const question = await createQuestion();
    await save(question._id);

    const response = await unsave(question._id);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: "Question removed from saved",
      data: { questionId: question._id.toString(), saved: false },
    });
    expect(await Bookmark.countDocuments({ user: userA._id })).toBe(0);
  });

  it("DELETE /api/bookmarks/:questionId -> should return 200 when repeated or never saved (AC-3)", async () => {
    const question = await createQuestion();
    await save(question._id);
    await unsave(question._id);

    const repeated = await unsave(question._id);
    const neverSaved = await unsave((await createQuestion())._id);

    expect(repeated.status).toBe(200);
    expect(repeated.body.data.saved).toBe(false);
    expect(neverSaved.status).toBe(200);
  });

  it("DELETE /api/bookmarks/:questionId -> should return 400 for a malformed question ID (AC-8)", async () => {
    const response = await unsave("not-an-id");

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Invalid question ID");
  });

  // -------------------
  // GET /api/bookmarks
  // -------------------
  it("GET /api/bookmarks -> should return saved questions newest-saved first with populated fields and answerCount (AC-4)", async () => {
    const first = await createQuestion({ title: "First saved" });
    const second = await createQuestion({ title: "Second saved" });
    const third = await createQuestion({ title: "Third saved" });
    await Answer.create([
      { questionId: second._id, answerText: "A1", author: userB._id },
      { questionId: second._id, answerText: "A2", author: userB._id },
    ]);
    await save(first._id);
    await save(second._id);
    await save(third._id);

    const response = await list();

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe("Bookmarks fetched successfully");
    expect(response.body.data.map((q) => q.title)).toEqual([
      "Third saved",
      "Second saved",
      "First saved",
    ]);
    const secondItem = response.body.data[1];
    expect(secondItem._id).toBe(second._id.toString());
    expect(secondItem.author).toEqual({ _id: userA._id, name: "Bookmark User A" });
    expect(secondItem.tags[0]).toHaveProperty("name");
    expect(secondItem.answerCount).toBe(2);
    expect(response.body.data[0].answerCount).toBe(0);
  });

  it("GET /api/bookmarks -> should return 200 with an empty array when nothing is saved (AC-5)", async () => {
    const response = await list();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: "Bookmarks fetched successfully",
      data: [],
    });
  });

  it("GET /api/bookmarks -> should omit bookmarks whose question was deleted, and still allow unsaving them (AC-10)", async () => {
    const kept = await createQuestion({ title: "Kept" });
    const doomed = await createQuestion({ title: "Doomed" });
    await save(kept._id);
    await save(doomed._id);

    const deleteRes = await request(app)
      .delete(`/api/questions/${doomed._id}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(deleteRes.status).toBe(200);

    const response = await list();
    expect(response.status).toBe(200);
    expect(response.body.data.map((q) => q.title)).toEqual(["Kept"]);

    const unsaveOrphan = await unsave(doomed._id);
    expect(unsaveOrphan.status).toBe(200);
    expect(await Bookmark.countDocuments({ user: userA._id })).toBe(1);
  });

  // -------------------
  // Per-user isolation
  // -------------------
  it("should keep each user's saved questions separate (AC-9)", async () => {
    const q1 = await createQuestion({ title: "Q1" });
    const q2 = await createQuestion({ title: "Q2" });
    await save(q1._id, tokenA);
    await save(q2._id, tokenB);

    // A unsaving something only B saved must not touch B's bookmark.
    await unsave(q2._id, tokenA);

    const listA = await list(tokenA);
    const listB = await list(tokenB);
    expect(listA.body.data.map((q) => q.title)).toEqual(["Q1"]);
    expect(listB.body.data.map((q) => q.title)).toEqual(["Q2"]);
  });

  // -------------------
  // Authentication
  // -------------------
  it("should return 401 on every bookmark endpoint without a token (AC-6)", async () => {
    const question = await createQuestion();

    const responses = await Promise.all([
      request(app).get("/api/bookmarks"),
      request(app).post(`/api/bookmarks/${question._id}`),
      request(app).delete(`/api/bookmarks/${question._id}`),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    }
    expect(await Bookmark.countDocuments({})).toBe(0);
  });

  it("should return 401 with an invalid token (AC-6)", async () => {
    const response = await list("not-a-real-token");

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });
});
