import {
  identity,
  names,
  origin,
  stale,
  type Account,
  type Data,
  type Limit,
  type Service,
} from "./domain.ts";

export type ViewFilter = "all" | "favorite" | "low" | "stale";
export type Sort = "default" | "remaining" | "current" | "reset";

export function poolIndex(a: Account) {
  return Math.max(
    0,
    a.pools.findIndex((p) => p.name === a.displayPool),
  );
}

export function matchesAccount(a: Account, d: Data, query: string) {
  if (!query.trim()) return true;
  const fields = [
    identity(a, d),
    d.settings.privacy ? "" : a.email,
    names[a.service],
    a.service === "antigravity" ? "反重力 agy" : "",
    origin(a, d),
    a.plan,
  ]
    .join(" ")
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => fields.includes(word));
}

export function lowLimit(l: Limit, threshold: number) {
  return l.unit === "%" ? l.remaining <= threshold : l.remaining === 0;
}

export function status(a: Account, d: Data, now: number) {
  const limits = a.pools[poolIndex(a)]?.limits;
  if (!limits?.length || stale(a, now, d.settings.interval)) return "stale";
  return limits.some((l) => lowLimit(l, d.settings.threshold)) ? "low" : "ok";
}

export function nextLimit(a: Account, now: number) {
  return a.pools[poolIndex(a)]?.limits.reduce<Limit | undefined>(
    (next, l) =>
      l.reset && l.reset > now && l.reset < (next?.reset ?? Infinity)
        ? l
        : next,
    undefined,
  );
}

// Do not change the storage order. It also determines the stable account numbers in privacy mode.
export function accountsFor(
  d: Data,
  now: number,
  service?: Service,
  query = "",
  filter: ViewFilter = "all",
  sort: Sort = "default",
) {
  const rows = d.accounts.filter(
    (a) =>
      (!service || a.service === service) &&
      (filter === "all" ||
        (filter === "favorite"
          ? !!a.favorite
          : status(a, d, now) === filter)) &&
      matchesAccount(a, d, query),
  );
  function rank(a: Account) {
    if (sort === "default") return a.favorite ? 0 : 1;
    if (sort === "current") return a.active ? 0 : 1;
    if (status(a, d, now) === "stale") return Infinity;
    if (sort === "reset") return nextLimit(a, now)?.reset ?? Infinity;
    const pcts = a.pools[poolIndex(a)].limits
      .filter((l) => l.unit === "%")
      .map((l) => l.remaining);
    return pcts.length ? -Math.min(...pcts) : Infinity;
  }
  return rows
    .map((a) => ({ a, rank: rank(a) }))
    .sort((a, b) => a.rank - b.rank)
    .map((row) => row.a);
}
