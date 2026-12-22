import { t } from "./i18n.ts";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowUpRight,
  Check,
  LogIn,
  Plus,
  RotateCcw,
  Search,
  Star,
  X,
} from "lucide-react";
import { accountsFor, lowLimit, poolIndex, status } from "./accounts";
import {
  identity,
  label,
  names,
  ordered,
  origin,
  primary,
  services,
  value,
  type Account,
  type Service,
} from "./domain";
import type { Controller } from "./panels";
import { Mark, Modal } from "./visuals";

export function QuickSwitch({
  c,
  initial,
}: {
  c: Controller;
  initial?: Service;
}) {
  const { d, now } = c;
  const [service, select] = useState(initial);
  const [query, setQuery] = useState("");
  const [target, pick] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const rows = accountsFor(d, now, service, query);
  const index = rows.findIndex((a) => a.id === target);
  const current = rows[index];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (index < 0) ref.current?.scrollTo(0, 0);
    else
      document
        .getElementById("pick-" + target)
        ?.scrollIntoView({ block: "nearest" });
  }, [index, target, service]);
  function update(text: string) {
    setQuery(text);
    pick(text.trim() ? accountsFor(d, now, service, text)[0]?.id : undefined);
  }
  function run(a: Account) {
    const [op] = primary(a, d);
    if (c.busy(a)) return;
    if (op === "unavailable") c.detail(a);
    else c.act(a, op);
  }
  function keyboard(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows.length) return;
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const next =
        index < 0
          ? delta > 0
            ? 0
            : rows.length - 1
          : (index + delta + rows.length) % rows.length;
      pick(rows[next].id);
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      if (e.repeat) return;
      if (e.shiftKey) c.detail(current);
      else run(current);
    }
  }
  return (
    <Modal title={t("快速切号")} close={c.close}>
      <div className="quick">
        <div className="quickSearch">
          <Search size={17} />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls="quickOptions"
            aria-activedescendant={current ? "pick-" + current.id : undefined}
            ref={input}
            aria-label={t("查找切换账号")}
            placeholder={
              d.settings.privacy
                ? t("搜索平台或账号编号")
                : t("搜索平台、别名或邮箱")
            }
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => update(e.target.value)}
            onKeyDown={keyboard}
          />
          {query && (
            <button
              aria-label={t("清空搜索")}
              onClick={() => {
                update("");
                input.current?.focus();
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
        <div className="segment" role="group" aria-label={t("按服务筛选账号")}>
          {([undefined, ...services] as const).map((s) => (
            <button
              key={s ?? "all"}
              aria-pressed={s === service}
              onClick={() => {
                select(s);
                setQuery("");
                pick(undefined);
                input.current?.focus();
              }}
            >
              {s ? names[s] : t("全部")}
            </button>
          ))}
        </div>
        <div
          className="quickList"
          ref={ref}
          id="quickOptions"
          role="listbox"
          aria-label={t("切换账号")}
        >
          {rows.map((a) => {
            const [op, title] = primary(a, d);
            const name = identity(a, d);
            const pending = c.busy(a),
              group = a.pools[poolIndex(a)];
            const dirty = status(a, d, now) === "stale";
            const action = pending
              ? t("处理中")
              : op === "unavailable"
                ? t("查看详情")
                : title;
            const ActionIcon =
              op === "restart"
                ? RotateCcw
                : op === "login"
                  ? LogIn
                  : ArrowUpRight;
            return (
              <button
                role="option"
                tabIndex={-1}
                className={"quickRow " + a.service}
                id={"pick-" + a.id}
                key={a.id}
                aria-selected={a.id === target}
                disabled={pending}
                onClick={() => run(a)}
                onMouseDown={(e) => e.preventDefault()}
              >
                <Mark s={a.service} size={34} />
                <span className="text">
                  <span className="name">
                    <b className="cut">{name}</b>
                    {a.favorite && (
                      <Star
                        className="gold"
                        size={12}
                        fill="currentColor"
                        aria-label={t("星标")}
                      />
                    )}
                    {a.active && (
                      <span className="flag">
                        <Check size={10} />
                        {t("已选")}
                      </span>
                    )}
                  </span>
                  <small className="cut">
                    {origin(a, d)}
                    {!d.settings.privacy && a.email ? " · " + a.email : ""}
                  </small>
                </span>
                <span className="quickLimits">
                  {dirty ? (
                    <small>{a.error ? t("需检查") : t("待更新")}</small>
                  ) : (
                    <>
                      <small className="cut">
                        {group.name}
                        {a.plan ? " · " + a.plan : ""}
                      </small>
                      <span className="cut">
                        {ordered(group)
                          .slice(0, 2)
                          .map((l, i) => (
                            <span key={i}>
                              {i ? " · " : ""}
                              {label(l.label)}{" "}
                              <b
                                className={
                                  lowLimit(l, d.settings.threshold)
                                    ? "depleted"
                                    : ""
                                }
                              >
                                {value(l)}
                              </b>
                            </span>
                          ))}
                      </span>
                    </>
                  )}
                </span>
                <span className="quickAction">
                  {!pending && <ActionIcon size={13} />}
                  {action}
                </span>
              </button>
            );
          })}
        </div>
        {!rows.length && (
          <div className="empty" role="status">
            <Search size={24} />
            <b>{query.trim() ? t("没有匹配的账号") : t("还没有账号")}</b>
            {query.trim() && (
              <button
                className="link"
                onClick={() => {
                  update("");
                  input.current?.focus();
                }}
              >
                {t("清空搜索")}
              </button>
            )}
          </div>
        )}
        <div className="quickBottom">
          <small>
            {current &&
            primary(current, d)[0] === "restart" &&
            d.settings.quickRestart
              ? t("回车将立即重启，请先保存工作")
              : t("↑ ↓ 选择　↵ 执行　⇧ ↵ 详情")}
          </small>
          <button className="link" onClick={() => c.add(service || "gemini")}>
            <Plus size={15} />
            {t("添加账号")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
