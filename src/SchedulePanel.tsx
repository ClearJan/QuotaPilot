import { t, isEnglish } from "./i18n.ts";
import { useState, type KeyboardEvent } from "react";
import { CalendarClock, ChevronRight } from "lucide-react";
import {
  identity,
  label,
  names,
  services,
  value,
  type Service,
} from "./domain";
import type { Controller } from "./panels";
import { dayLabel, eventsFor, type ResetEvent } from "./schedule";
import { lowLimit } from "./accounts";
import { Mark, Modal } from "./visuals";
import "./schedule.css";

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function moveInSchedule(e: KeyboardEvent<HTMLDivElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const current = e.target;
  if (!(current instanceof HTMLButtonElement)) return;
  const filter = current.hasAttribute("aria-pressed");
  const prev = filter ? "ArrowLeft" : "ArrowUp";
  const next = filter ? "ArrowRight" : "ArrowDown";
  if (e.key !== prev && e.key !== next) return;
  const items = Array.from(e.currentTarget.querySelectorAll("button"));
  const target = items[items.indexOf(current) + (e.key === next ? 1 : -1)];
  if (!target) return;
  e.preventDefault();
  target.focus();
  if (filter) target.click();
}

export function SchedulePanel({
  c,
  initial,
}: {
  c: Controller;
  initial?: Service;
}) {
  const { d, now } = c;
  const [filter, select] = useState(initial);
  const events = eventsFor(d, now, filter);
  const days = new Map<string, ResetEvent[]>();
  for (const event of events) {
    const day = dayLabel(event.at, now);
    const rows = days.get(day);
    if (rows) rows.push(event);
    else days.set(day, [event]);
  }
  const hasAccounts = d.accounts.some((a) => !filter || filter === a.service);

  return (
    <Modal title={t("重置日程")} close={c.close}>
      <div className="schedule">
        <div
          className="segment"
          role="group"
          aria-label={t("按服务筛选重置日程")}
          onKeyDown={moveInSchedule}
        >
          {([undefined, ...services] as const).map((s) => (
            <button
              key={s || "all"}
              aria-pressed={filter === s}
              onClick={() => select(s)}
            >
              {s ? names[s] : t("全部")}
            </button>
          ))}
        </div>
        <div
          className="scheduleList"
          key={filter || "all"}
          onKeyDown={moveInSchedule}
        >
          {Array.from(days, ([day, rows]) => (
            <section key={day}>
              <h3>
                {day}
                <small>
                  {rows.length}
                  {isEnglish()
                    ? rows.length === 1
                      ? " reset"
                      : " resets"
                    : " 项"}
                </small>
              </h3>
              {rows.map(({ account, pool, limit, at }, i) => {
                const low = lowLimit(limit, d.settings.threshold);
                const name = identity(account, d);
                const group = pool.name + " · " + label(limit.label);
                return (
                  <button
                    className="scheduleRow"
                    key={[account.id, at, i].join("-")}
                    onClick={() => c.detail(account)}
                  >
                    <time dateTime={new Date(at * 1000).toISOString()}>
                      {clock.format(at * 1000)}
                    </time>
                    <Mark s={account.service} size={28} />
                    <span className="text">
                      <b className="cut" title={name}>
                        {name}
                      </b>
                      <small className="cut" title={group}>
                        {group}
                      </small>
                    </span>
                    <span className="scheduleRemaining">
                      <small>{t("剩余")}</small>
                      <b className={low ? "low" : ""}>{value(limit)}</b>
                    </span>
                    <ChevronRight size={14} />
                  </button>
                );
              })}
            </section>
          ))}
          {!events.length && (
            <div className="empty" role="status">
              <CalendarClock size={28} />
              {hasAccounts ? (
                <>
                  <b>{t("暂无重置日程")}</b>
                  <small>
                    {t("刷新额度后，有明确重置时间的项目会显示在这里。")}
                  </small>
                </>
              ) : (
                <>
                  <b>
                    {filter
                      ? isEnglish()
                        ? "No " + names[filter] + " accounts yet"
                        : "尚未添加 " + names[filter] + " 账号"
                      : t("还没有账号")}
                  </b>
                  <button
                    className="link"
                    onClick={() => c.add(filter || "gemini")}
                  >
                    {t("添加账号")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        {!!events.length && (
          <small className="scheduleNote" role="status">
            {isEnglish()
              ? events.length +
                (events.length === 1 ? " reset" : " resets") +
                " · Local time · Current readings only"
              : "共 " + events.length + " 项 · 按本地时间显示，仅含有效记录"}
          </small>
        )}
      </div>
    </Modal>
  );
}
