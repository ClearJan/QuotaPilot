import { t, isEnglish } from "./i18n.ts";
import {
  stale,
  type Account,
  type Data,
  type Limit,
  type Pool,
  type Service,
} from "./domain.ts";

export interface ResetEvent {
  account: Account;
  pool: Pool;
  limit: Limit;
  at: number;
}

export function eventsFor(d: Data, now: number, service?: Service) {
  const events: ResetEvent[] = [];
  for (const account of d.accounts) {
    if (service && account.service !== service) continue;
    if (stale(account, now, d.settings.interval)) continue;
    for (const pool of account.pools) {
      for (const limit of pool.limits) {
        const at = limit.reset;
        if (
          at != null &&
          at > now &&
          Number.isFinite(new Date(at * 1000).getTime())
        ) {
          events.push({ account, pool, limit, at });
        }
      }
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

export function dayLabel(at: number, now: number) {
  const target = new Date(at * 1000);
  const today = new Date(now * 1000);
  const year = today.getFullYear();
  if (target.toDateString() === today.toDateString()) return t("今天");
  // A local calendar day can span 23 or 25 hours at a DST transition.
  today.setDate(today.getDate() + 1);
  if (target.toDateString() === today.toDateString()) return t("明天");
  if (isEnglish())
    return target.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: target.getFullYear() === year ? undefined : "numeric",
    });
  const prefix =
    target.getFullYear() === year ? "" : target.getFullYear() + "年";
  return prefix + (target.getMonth() + 1) + "月" + target.getDate() + t("日");
}
