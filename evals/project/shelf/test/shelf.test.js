import assert from "node:assert/strict";
import { test } from "node:test";
import { add, giveBack, lend, openLoan } from "../src/shelf.js";

const fresh = () => ({ nextId: 1, books: [], loans: [] });

test("lending and returning a book", () => {
  const data = fresh();
  add(data, "Dune");
  lend(data, 1, "Priya");
  assert.equal(openLoan(data, 1).borrower, "Priya");
  giveBack(data, 1);
  assert.equal(openLoan(data, 1), undefined);
});

test("a lent book cannot be lent again", () => {
  const data = fresh();
  add(data, "Dune");
  lend(data, 1, "Priya");
  assert.throws(() => lend(data, 1, "Sam"));
});
