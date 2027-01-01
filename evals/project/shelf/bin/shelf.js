#!/usr/bin/env node
import { load, save } from "../src/store.js";
import { add, giveBack, lend, openLoan } from "../src/shelf.js";

const [command, ...args] = process.argv.slice(2);
const data = load();
try {
  if (command === "add") console.log(`added ${add(data, args.join(" ")).id}`);
  else if (command === "lend") lend(data, Number(args[0]), args.slice(1).join(" "));
  else if (command === "return") giveBack(data, Number(args[0]));
  else if (command === "list")
    for (const b of data.books) {
      const loan = openLoan(data, b.id);
      console.log(`${b.id}  ${b.title}${loan ? `  (lent to ${loan.borrower})` : ""}`);
    }
  else throw new Error("usage: shelf add|lend|return|list");
  save(data);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
