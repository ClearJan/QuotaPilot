import { t, isEnglish } from "./i18n.ts";
import {
  CalendarClock,
  ChevronRight,
  CircleAlert,
  Star,
  TimerReset,
} from "lucide-react";
import {
  identity,
  label,
  duration,
  names,
  time,
  type Account,
  type Service,
} from "./domain";
import { status, type ViewFilter } from "./accounts";
import { eventsFor } from "./schedule";
import type { Controller } from "./panels";
import { Mark } from "./visuals";

export function NextReset({
  c,
  service,
}: {
  c: Controller;
  service?: Service;
}) {
  const next = eventsFor(c.d, c.now, service)[0];
  return (
    <button
      className="nextReset"
      onClick={() => c.open({ type: "schedule", s: service })}
      title={next ? time(next.at) : t("重置日程")}
    >
      <CalendarClock size={17} />
      {next ? (
        <>
          <span className="nextTitle">{t("下次重置")}</span>
          <Mark s={next.account.service} size={20} />
          <span className="cut">
            {identity(next.account, c.d)}
            {" · "}
            {next.pool.name !== names[next.account.service]
              ? next.pool.name + " · "
              : ""}
            {label(next.limit.label)}
          </span>
          <b key={next.at}>
            {isEnglish()
              ? "in " + duration(next.at - c.now)
              : duration(next.at - c.now) + "后"}
          </b>
        </>
      ) : (
        <span className="cut">{t("暂无已知的重置时间")}</span>
      )}
      <span className="moreDates">
        {t("重置日程")}
        <ChevronRight size={14} />
      </span>
    </button>
  );
}

export function AccountFilters({
  c,
  list,
  filter,
  change,
}: {
  c: Controller;
  list: Account[];
  filter: ViewFilter;
  change: (v: ViewFilter) => void;
}) {
  const counts = { favorite: 0, low: 0, stale: 0, ok: 0 };
  for (const a of list) {
    if (a.favorite) counts.favorite++;
    counts[status(a, c.d, c.now)]++;
  }
  return (
    <div className="scopes">
      {(
        [
          ["favorite", t("星标"), Star],
          ["low", t("低额度"), CircleAlert],
          ["stale", t("待更新"), TimerReset],
        ] as const
      ).map(([key, title, Icon]) =>
        counts[key] || filter === key ? (
          <button
            key={key}
            className={"scope scope-" + key}
            aria-pressed={filter === key}
            title={
              key === "low"
                ? isEnglish()
                  ? "Any window in the displayed group has " +
                    c.d.settings.threshold +
                    "% or less remaining, or no uses left"
                  : "当前显示组任一周期剩余不超过 " +
                    c.d.settings.threshold +
                    "% 或次数已用完"
                : key === "favorite"
                  ? t("在账号详情中点亮星标")
                  : t("含同步失败、未同步和过期的记录")
            }
            onClick={() => change(filter === key ? "all" : key)}
          >
            <Icon
              size={13}
              fill={key === "favorite" ? "currentColor" : "none"}
            />
            {title} {counts[key]}
          </button>
        ) : null,
      )}
    </div>
  );
}
