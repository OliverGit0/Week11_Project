import { describe, it, expect, beforeEach, beforeAll } from "vitest";
import request from "supertest";
import "../setup.js";
import app from "../../src/app.js";
import Question from "../../src/models/Question.js";
import Answer from "../../src/models/Answer.js";
import Tag from "../../src/models/Tag.js";
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

// Spec: specs/002-author-editing.md (AC-1 .. AC-7).
// Kept in its own file so questions.test.js / answers.test.js stay under the
// 100-requests-per-15-minutes rate limit that also applies under test.

let author;
let authorToken;
let otherToken;
let adminToken; // isAdmin: true, but not the author

// Date.now() alone collides within one millisecond (the known duplicate-tag
// flake), so add a counter.
let seq = 0;
const unique = (prefix) => `${prefix}-${Date.now()}-${++seq}`;

async function createUserAndLogin(name, isAdmin = false) {
  const email = `${unique("edituser")}@example.com`;
  const password = "password123";

  const userRes = await request(app)
    .post("/api/auth/register")
    .send({ name, email, password, isAdmin });
  const loginRes = await request(app)
    .post("/api/auth/login")
    .send({ email, password });

  return { user: userRes.body.data, token: loginRes.body.data.token };
}

async function createQuestion(questionData = {}) {
  const tag = await new Tag({ name: unique("tag") }).save();
  const question = new Question({
    title: "Original title",
    description: "Original description",
    tags: [tag._id],
    author: author._id,
    ...questionData,
  });
  await question.save();
  return question;
}

async function createAnswer(answerData = {}) {
  const question = answerData.question || (await createQuestion());
  const answer = new Answer({
    questionId: question._id,
    answerText: "Original answer",
    author: author._id,
    ...answerData,
  });
  await answer.save();
  return answer;
}

const editQuestion = (id, body, token = authorToken) =>
  request(app)
    .put(`/api/questions/${id}`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);

const editAnswer = (id, body, token = authorToken) =>
  request(app)
    .put(`/api/answers/${id}`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);

const validQuestionEdit = {
  title: "Edited title",
  description: "Edited description",
  tags: "react, hooks",
};

beforeAll(async () => {
  ({ user: author, token: authorToken } = await createUserAndLogin("Edit Author"));
  ({ token: otherToken } = await createUserAndLogin("Edit Other"));
  ({ token: adminToken } = await createUserAndLogin("Edit Admin", true));
});

describe("Author editing API", () => {
  beforeEach(async () => {
    await Answer.deleteMany({});
    await Question.deleteMany({});
    await Tag.deleteMany({});
  });

  // -------------------
  // Successful edits (AC-1, AC-2)
  // -------------------
  it("PUT /api/questions/:id -> author edit returns populated author and tags plus editedAt, and persists (AC-1)", async () => {
    const question = await createQuestion();
    const before = Date.now();

    const response = await editQuestion(question._id, {
      title: "  Edited title  ",
      description: "    indented code stays as sent",
      tags: "react, hooks",
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe("Question updated successfully");
    const data = response.body.data;
    expect(data.title).toBe("Edited title");
    expect(data.description).toBe("    indented code stays as sent");
    expect(data.author).toEqual({ _id: author._id, name: "Edit Author" });
    expect(data.tags.map((t) => t.name)).toEqual(["react", "hooks"]);
    expect(new Date(data.editedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(data).not.toHaveProperty("answers");

    const stored = await Question.findById(question._id);
    expect(stored.title).toBe("Edited title");
    expect(stored.editedAt).toBeInstanceOf(Date);
  });

  it("PUT /api/answers/:answerId -> author edit returns populated author and editedAt, and persists (AC-2)", async () => {
    const answer = await createAnswer();

    const response = await editAnswer(answer._id, { answerText: "Edited answer" });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Answer updated successfully");
    expect(response.body.data.answerText).toBe("Edited answer");
    expect(response.body.data.author).toEqual({ _id: author._id, name: "Edit Author" });
    expect(response.body.data.editedAt).toEqual(expect.any(String));

    const stored = await Answer.findById(answer._id);
    expect(stored.answerText).toBe("Edited answer");
    expect(stored.editedAt).toBeInstanceOf(Date);
  });

  // -------------------
  // Author-only (AC-3)
  // -------------------
  it("PUT /api/questions/:id -> rejects another user and an admin who is not the author with 403, leaving it unchanged (AC-3)", async () => {
    const question = await createQuestion();

    const other = await editQuestion(question._id, validQuestionEdit, otherToken);
    const admin = await editQuestion(question._id, validQuestionEdit, adminToken);

    for (const response of [other, admin]) {
      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe("Not authorized to update this question");
    }
    const stored = await Question.findById(question._id);
    expect(stored.title).toBe("Original title");
    expect(stored.editedAt).toBeNull();
  });

  it("PUT /api/answers/:answerId -> rejects another user and an admin who is not the author with 403, leaving it unchanged (AC-3)", async () => {
    const answer = await createAnswer();

    const other = await editAnswer(answer._id, { answerText: "Hacked" }, otherToken);
    const admin = await editAnswer(answer._id, { answerText: "Hacked" }, adminToken);

    for (const response of [other, admin]) {
      expect(response.status).toBe(403);
      expect(response.body.message).toBe("Not authorized to update this answer");
    }
    const stored = await Answer.findById(answer._id);
    expect(stored.answerText).toBe("Original answer");
    expect(stored.editedAt).toBeNull();
  });

  // -------------------
  // Validation (AC-4)
  // -------------------
  it("PUT /api/questions/:id -> rejects blank or missing content with 400 and saves nothing (AC-4)", async () => {
    const question = await createQuestion();
    const cases = [
      [{ ...validQuestionEdit, title: "   " }, "Title is required"],
      [{ ...validQuestionEdit, title: undefined }, "Title is required"],
      [{ ...validQuestionEdit, description: "" }, "Description is required"],
      [{ ...validQuestionEdit, tags: "" }, "At least one tag is required"],
      [{ ...validQuestionEdit, tags: " , " }, "At least one tag is required"],
      // Previously a TypeError on tags.trim() -> 500.
      [{ title: "Edited title", description: "Edited description" }, "At least one tag is required"],
    ];

    for (const [body, message] of cases) {
      const response = await editQuestion(question._id, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body.message).toBe(message);
    }

    const stored = await Question.findById(question._id);
    expect(stored.title).toBe("Original title");
    expect(stored.editedAt).toBeNull();
  });

  it("PUT /api/answers/:answerId -> rejects blank or missing answer text with 400 and saves nothing (AC-4)", async () => {
    const answer = await createAnswer();

    const blank = await editAnswer(answer._id, { answerText: "   " });
    const missing = await editAnswer(answer._id, {});

    for (const response of [blank, missing]) {
      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Answer text is required");
    }
    const stored = await Answer.findById(answer._id);
    expect(stored.answerText).toBe("Original answer");
    expect(stored.editedAt).toBeNull();
  });

  it("validates content before the existence check (check order: 400 before 404)", async () => {
    const response = await editQuestion(new mongoose.Types.ObjectId(), {
      ...validQuestionEdit,
      title: "",
    });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Title is required");
  });

  // -------------------
  // Tag parsing (AC-5)
  // -------------------
  it("PUT /api/questions/:id -> trims tags, drops empty entries and removes duplicates in order (AC-5)", async () => {
    const question = await createQuestion();

    const response = await editQuestion(question._id, {
      ...validQuestionEdit,
      tags: "react, , react ,hooks",
    });

    expect(response.status).toBe(200);
    expect(response.body.data.tags.map((t) => t.name)).toEqual(["react", "hooks"]);
    const stored = await Question.findById(question._id).populate("tags");
    expect(stored.tags.map((t) => t.name)).toEqual(["react", "hooks"]);
    expect(await Tag.countDocuments({ name: "" })).toBe(0);
  });

  // -------------------
  // editedAt is only set by edits (AC-6)
  // -------------------
  it("does not set editedAt when posts are voted on or viewed (AC-6)", async () => {
    const question = await createQuestion();
    const answer = await createAnswer({ question });

    const qVote = await request(app)
      .post(`/api/questions/${question._id}/upvote`)
      .set("Authorization", `Bearer ${otherToken}`);
    const view = await request(app).get(`/api/questions/${question._id}`);
    const aVote = await request(app)
      .post(`/api/answers/${answer._id}/upvote`)
      .set("Authorization", `Bearer ${otherToken}`);

    expect([qVote.status, view.status, aVote.status]).toEqual([200, 200, 200]);
    expect(view.body.data.editedAt).toBeNull();
    expect(view.body.data.answers[0].editedAt).toBeNull();

    const storedQuestion = await Question.findById(question._id);
    const storedAnswer = await Answer.findById(answer._id);
    expect(storedQuestion.voteCount).toBe(1);
    expect(storedQuestion.views).toBe(1);
    expect(storedQuestion.editedAt).toBeNull();
    expect(storedAnswer.voteCount).toBe(1);
    expect(storedAnswer.editedAt).toBeNull();
  });

  // -------------------
  // Unchanged 401 / 404 (AC-7)
  // -------------------
  it("keeps 401 without a token and 404 for unknown ids (AC-7)", async () => {
    const question = await createQuestion();

    const noToken = await request(app).put(`/api/questions/${question._id}`).send(validQuestionEdit);
    const unknownQuestion = await editQuestion(new mongoose.Types.ObjectId(), validQuestionEdit);
    const unknownAnswer = await editAnswer(new mongoose.Types.ObjectId(), { answerText: "Text" });

    expect(noToken.status).toBe(401);
    expect(unknownQuestion.status).toBe(404);
    expect(unknownQuestion.body.message).toBe("Question not found");
    expect(unknownAnswer.status).toBe(404);
    expect(unknownAnswer.body.message).toBe("Answer not found");
  });
});
