import assert from "node:assert/strict";
import test from "node:test";
import { consumeVerificationCode, createVerificationCode } from "./verificationCodes.js";

test("a login code cannot be used as a step-up code", () => {
  const issued = createVerificationCode("user-1", "login");
  assert.equal(consumeVerificationCode(issued.code, "step-up"), null);
});

test("a code is single use and carries its purpose", () => {
  const issued = createVerificationCode("user-2", "step-up");
  assert.equal(consumeVerificationCode(issued.code, "step-up"), "user-2");
  assert.equal(consumeVerificationCode(issued.code, "step-up"), null);
});

test("codes are six digits", () => {
  const issued = createVerificationCode("user-3", "login");
  assert.match(issued.code, /^\d{6}$/);
});
