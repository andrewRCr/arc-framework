/**
 * reminder-nudge rate limit — gate the batched reminder advisory to once per
 * calendar day.
 *
 * the reminder nudge is a single batched orientation line, not a per-entry
 * alert, and it should recur at most once a day until a housekeep drain clears
 * the flagged captures. a per-user gitignored last-nudge marker records the day
 * the batch last surfaced; this pure gate compares its calendar day to today.
 *
 * once/day is a framework constant, not user config — only the reminder
 * threshold (`inbox.remind_after_days`) is config-exposed.
 *
 * @module
 */

/**
 * resolved once-per-calendar-day marker state for a batched session-init nudge.
 * shared shape across the rate-limited surfaces (errand reminder / stale-errand,
 * work-unit staleness): the handler resolves it from the per-user marker file and
 * the workflow writes `today` back to `markerPath` after surfacing the nudge.
 */
export interface NudgeMarkerState {
  /** whether a batched nudge may surface today */
  shouldNudge: boolean;
  /** repo-relative marker path the workflow updates after surfacing the nudge; `null` when unresolved */
  markerPath: string | null;
  /** today's calendar day (`YYYY-MM-DD`) */
  today: string;
}

/** a `YYYY-MM-DD` calendar day, or `null` when no day could be read */
const calendarDay = (value: string): string | null => {
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
};

export interface ShouldNudgeOptions {
  /** the last-nudge marker's value (`YYYY-MM-DD` or an ISO timestamp), or `null` when never nudged */
  lastNudge: string | null;
  /** today's calendar day (`YYYY-MM-DD`) */
  today: string;
}

/**
 * decide whether the reminder nudge may surface today.
 *
 * returns `true` when no marker exists, when the marker's calendar day is
 * earlier than today, or when the marker is unparseable (fail-open — a corrupt
 * marker never silently suppresses the nudge). returns `false` when the marker
 * is today or dated ahead of today (clock skew).
 *
 * @param options - the last-nudge marker and today's calendar day
 * @returns whether the nudge may surface today
 */
export function shouldNudge(options: ShouldNudgeOptions): boolean {
  const { lastNudge, today } = options;
  if (lastNudge === null) return true;

  const last = calendarDay(lastNudge);
  if (last === null) return true;

  return last < today;
}
