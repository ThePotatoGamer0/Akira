import assert from "node:assert/strict";
import test from "node:test";
import { dmVerifyHref, loginHref, safeNext, usernameHref } from "./authRoutes.js";

test("next stays inside the app", () => {
  assert.equal(safeNext(null), "/");
  assert.equal(safeNext(""), "/");
  assert.equal(safeNext("//evil.example"), "/");
  assert.equal(safeNext("https://evil.example"), "/");
  assert.equal(safeNext("/login?next=/collection"), "/");
  assert.equal(safeNext("/login/dmverify"), "/");
  assert.equal(safeNext("/collection?page=2"), "/collection?page=2");
});

test("auth links preserve the username and next", () => {
  assert.equal(loginHref("Some One", "/collection"), "/login?u=Some+One&next=%2Fcollection");
  assert.equal(usernameHref("potato", "/stats"), "/login/username?u=potato&next=%2Fstats");
  assert.equal(dmVerifyHref("potato", "/"), "/login/dmverify?u=potato&next=%2F");
});
