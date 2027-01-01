export function add(data, title) {
  const book = { id: data.nextId++, title };
  data.books.push(book);
  return book;
}

export function lend(data, bookId, borrower, now = new Date()) {
  const book = data.books.find((b) => b.id === bookId);
  if (!book) throw new Error(`no book ${bookId}`);
  if (data.loans.some((l) => l.bookId === bookId && !l.returnedAt)) throw new Error(`${book.title} is already lent`);
  const loan = { bookId, borrower, lentAt: now.toISOString() };
  data.loans.push(loan);
  return loan;
}

export function giveBack(data, bookId, now = new Date()) {
  const loan = data.loans.find((l) => l.bookId === bookId && !l.returnedAt);
  if (!loan) throw new Error(`book ${bookId} is not lent`);
  loan.returnedAt = now.toISOString();
  return loan;
}

export const openLoan = (data, bookId) => data.loans.find((l) => l.bookId === bookId && !l.returnedAt);
