const test = require("node:test");
const assert = require("node:assert/strict");
const { isQaPreview, tokenMatches } = require("../backend/src/qa-admin-bootstrap");

test("QA bootstrap is enabled only for the exact Vercel preview branch", () => {
  assert.equal(isQaPreview({
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "feature/modulo-farmaceutico-arquitetura"
  }), true);
  assert.equal(isQaPreview({
    VERCEL_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "feature/modulo-farmaceutico-arquitetura"
  }), false);
  assert.equal(isQaPreview({
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "main"
  }), false);
  assert.equal(isQaPreview({}), false);
});

test("QA bootstrap token comparison accepts only exact matching values", () => {
  assert.equal(tokenMatches("high-entropy-token", "high-entropy-token"), true);
  assert.equal(tokenMatches("high-entropy-token", "different-token"), false);
  assert.equal(tokenMatches("short", "a-much-longer-token"), false);
  assert.equal(tokenMatches(undefined, "high-entropy-token"), false);
});
