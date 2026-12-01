// Decomp Of The Month: one vote per install per month (tanookistudios.com/api/decomp-month-vote, keyed by a salted hash
// of the install's own random id), and the winner written on/after the 1st (scripts/winners.mjs) when 10+ people voted.

export const MIN_VOTES = 10;
export const monthOf = (d = new Date()) => new Date(d).toISOString().slice(0, 7);
export function previousMonth(d = new Date()) { const t = new Date(d); return monthOf(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 15)); }

// The site's answer to a vote -> what the app records and says. One message per outcome.
export function voteOutcome(status, body) {
  if (body?.ok) return { ok: true, month: body.month };
  if (status === 409 || body?.error === "already_voted") return { ok: false, already: true, month: body?.month || null, message: "You already voted this month. Votes open again on the 1st." };
  if (status === 429) return { ok: false, message: "That's a lot of votes from one place in a short time - try again later." };
  if (status === 400) return { ok: false, message: "The site didn't recognize this game, so the vote wasn't counted." };
  return { ok: false, message: "The vote didn't go through. Check your internet and try again." };
}

// What winners.json becomes after asking about `month` (the one that just ended). answer: GET /api/decomp-month?month=…
// Returns { doc, added, why }: unchanged unless the month is over, not written yet, and had MIN_VOTES or more.
export function decideWinner(doc, month, answer, titleOf = () => null, now = new Date()) {
  const months = doc?.months || [];
  if (month >= monthOf(now)) return { doc: { months }, added: null, why: `${month} hasn't ended yet` };
  if (months.some((m) => m.month === month)) return { doc: { months }, added: null, why: `${month} is already written` };
  if (!answer?.ok || answer.month !== month) return { doc: { months }, added: null, why: "the site didn't answer for that month" };
  const top = answer.standings?.[0];
  if (!top || (answer.total || 0) < MIN_VOTES) return { doc: { months }, added: null, why: `${month} had ${answer.total || 0} vote(s), under ${MIN_VOTES}` };
  if (!/^[a-z0-9-]+:[a-z0-9._-]+\/[a-z0-9._-]+(#[a-z0-9._-]+)?$/i.test(String(top.game)) || !Number.isInteger(top.votes)) return { doc: { months }, added: null, why: `${month}'s leader isn't a catalog game id with a vote count` };
  if (answer.standings[1] && answer.standings[1].votes === top.votes) return { doc: { months }, added: null, why: `${month} is a tie at ${top.votes} vote(s): no winner` };
  const added = { month, game: String(top.game).toLowerCase(), title: titleOf(top.game) || null, votes: top.votes, total: answer.total };
  return { doc: { months: [added, ...months].sort((a, b) => b.month.localeCompare(a.month)) }, added, why: "winner" };
}
