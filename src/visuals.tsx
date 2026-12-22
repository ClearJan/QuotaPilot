import { t, isEnglish, message } from "./i18n.ts";
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Ellipsis,
  LogIn,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  X,
} from "lucide-react";
import { lowLimit, nextLimit } from "./accounts";
import {
  names,
  duration,
  numberText,
  unitText,
  identity,
  origin,
  primary,
  ordered,
  stale,
  selection,
  label,
  reset,
  time,
  value,
  tips,
  type Service,
  type Limit,
  type Data,
  type Account,
  type Action,
} from "./domain";

const marks = {
  gemini: "/marks/gemini.svg",
  antigravity: "/marks/antigravity.svg",
  codex: "/marks/codex.svg",
};
export function Mark({ s, size = 30 }: { s: Service; size?: number }) {
  return (
    <span
      role="img"
      className="mark"
      aria-label={names[s]}
      style={{ width: size, height: size }}
    >
      <img src={marks[s]} alt="" draggable={false} />
    </span>
  );
}
export function IconBtn({
  label,
  children,
  onClick,
  disabled = false,
  kind = "",
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  kind?: string;
}) {
  return (
    <button
      className={"icon " + kind}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Toggle({
  checked,
  onChange,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
}) {
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-label={title}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <div className="sheet">
        <header>
          <h2>{title}</h2>
          <IconBtn label={t("关闭")} onClick={close}>
            <X size={17} />
          </IconBtn>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Meter({ l, t }: { l: Limit; t: number }) {
  return (
    <div
      className={"meter" + (lowLimit(l, t) ? " low" : "")}
      title={label(l.label) + " " + value(l)}
    >
      {l.unit === "%" && (
        <span>
          <i style={{ width: l.remaining + "%" }} />
        </span>
      )}
      <b>{value(l)}</b>
    </div>
  );
}
function Dial({ l, threshold }: { l?: Limit; threshold: number }) {
  const id = useId().replace(/:/g, "");
  const pct = l?.unit === "%" ? Math.max(0, Math.min(100, l.remaining)) : 0;
  return (
    <div className={"dial" + (l && lowLimit(l, threshold) ? " low" : "")}>
      <svg viewBox="0 0 116 116" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="1" y1=".1" x2=".12" y2=".9">
            <stop stopColor="var(--start)" />
            <stop offset="1" stopColor="var(--end)" />
          </linearGradient>
        </defs>
        <circle
          cx="58"
          cy="58"
          r="51"
          fill="none"
          stroke="var(--track)"
          strokeWidth="10"
        />
        {pct > 0 && (
          <circle
            cx="58"
            cy="58"
            r="51"
            strokeWidth="10"
            stroke={"url(#" + id + ")"}
            strokeLinecap="round"
            fill="none"
            pathLength="100"
            strokeDasharray="100 100"
            strokeDashoffset={100 - pct}
            transform="rotate(-90 58 58)"
          />
        )}
      </svg>
      <div>
        {l ? (
          <>
            <strong>
              {numberText(l)}
              <em>{unitText(l)}</em>
            </strong>
            <small>
              {label(l.label)}
              {isEnglish() ? " quota" : "剩余"}
            </small>
          </>
        ) : (
          <strong>–</strong>
        )}
      </div>
    </div>
  );
}
export interface UI {
  d: Data;
  now: number;
  act: (a: Account, op: Action) => void;
  add: (s: Service) => void;
  switcher: (s: Service) => void;
  detail: (a: Account) => void;
  busy: (a: Account) => boolean;
  pool: (a: Account) => number;
  choose: (a: Account, i: number) => void;
}
export function PoolPicker({ a, u }: { a: Account; u: UI }) {
  const p = a.pools[u.pool(a)];
  if (!p) return null;
  return a.pools.length > 1 ? (
    <div className="picker">
      <span className="cut">{p.name}</span>
      <ChevronDown size={13} />
      <select
        aria-label={t("切换额度组")}
        title={t("切换额度组")}
        value={u.pool(a)}
        onChange={(e) => u.choose(a, +e.target.value)}
      >
        {a.pools.map((p, i) => (
          <option key={i} value={i}>
            {p.name}
          </option>
        ))}
      </select>
    </div>
  ) : (
    <span className="plan cut">
      {p.name !== names[a.service] ? p.name : a.plan || origin(a, u.d)}
    </span>
  );
}
export function ServiceCard({ s, u }: { s: Service; u: UI }) {
  const { d, now } = u;
  const a = selection(d, s);
  const [first, second] = ordered(a?.pools[u.pool(a)]);
  const dirty = !!a && stale(a, now, d.settings.interval);
  const pending = !!a && u.busy(a);
  const [op, btn] = a ? primary(a, d) : ["detail" as const, t("添加账号")];
  const count = d.accounts.filter((v) => v.service === s).length;
  return (
    <section className={"card surface " + s}>
      <div className="cardTop">
        <button onClick={() => (a ? u.detail(a) : u.add(s))}>
          <Mark s={s} />
          <h3>{names[s]}</h3>
        </button>
        {a && first ? <PoolPicker a={a} u={u} /> : null}
      </div>
      {first ? (
        <button
          className={"cardBody" + (dirty ? " outdated" : "")}
          onClick={() => u.detail(a)}
          title={t("查看额度详情")}
        >
          <Dial
            key={a.id + ":" + first.label + ":" + u.pool(a)}
            l={first}
            threshold={d.settings.threshold}
          />
          <div className="stats">
            <div className="caption">
              <Clock3 size={13} />{" "}
              {first.reset && first.reset <= now
                ? t("等待同步")
                : t("距离重置")}
            </div>
            <strong title={time(first.reset)}>
              {first.reset && first.reset > now
                ? duration(first.reset - now).replace(" 分钟", " 分")
                : "—"}
            </strong>
            {second ? (
              <>
                <div className="caption">
                  {label(second.label)}
                  {isEnglish() ? " quota" : "剩余"}
                </div>
                <Meter l={second} t={d.settings.threshold} />
              </>
            ) : (
              <div className="caption single cut">
                {a.plan || origin(a, u.d)}
              </div>
            )}
          </div>
        </button>
      ) : (
        <div className="pending">
          <Dial threshold={0} />
          <div>
            <strong>
              {pending
                ? t("正在读取")
                : !a
                  ? t("尚未添加")
                  : a.error
                    ? t("需要检查")
                    : t("等待同步")}
            </strong>
            <small title={message(a?.error) || ""}>
              {message(a?.error) ||
                (!a
                  ? {
                      gemini: t("登录 Google 后查看"),
                      codex: t("登录 Codex 查看"),
                      antigravity: t("添加反重力账号"),
                    }[s]
                  : origin(a, d))}
            </small>
            <button
              disabled={pending}
              className="link"
              onClick={() =>
                a
                  ? u.act(
                      a,
                      op === "switch" ||
                        op === "restart" ||
                        op === "unavailable"
                        ? "refresh"
                        : op,
                    )
                  : u.add(s)
              }
            >
              {pending
                ? t("读取中")
                : !a
                  ? t("添加账号")
                  : op === "switch" || op === "restart" || op === "unavailable"
                    ? t("刷新额度")
                    : btn}
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}
      <div className="cardFoot" key={a?.id}>
        {a ? (
          <>
            <button
              className="who"
              onClick={() => u.detail(a)}
              title={dirty ? message(a.error) || t("上次记录") : t("账号详情")}
            >
              {pending ? (
                <RefreshCw size={14} className="spin" />
              ) : (
                <i
                  className={
                    "dot" + (dirty ? " amber" : a.active ? "" : " gray")
                  }
                />
              )}
              <span className="cut">{identity(a, d)}</span>
              {dirty && first && <small>{t("上次记录")}</small>}
            </button>
            <button
              className="link change"
              onClick={() => (count > 1 ? u.switcher(s) : u.add(s))}
            >
              {count > 1 ? (
                <>
                  <ArrowLeftRight size={13} />
                  {t("切号")}
                </>
              ) : (
                <>
                  <Plus size={14} />
                  {t("添加")}
                </>
              )}
            </button>
          </>
        ) : (
          <button className="link" onClick={() => u.add(s)}>
            <Plus size={15} />
            {t("连接")} {names[s]}
          </button>
        )}
      </div>
    </section>
  );
}
export function RunButton({ a, u }: { a: Account; u: UI }) {
  const [op, txt] = primary(a, u.d);
  const switching = op === "switch" && !a.active && a.source === "web";
  const Icon =
    op === "restart"
      ? RotateCcw
      : op === "login"
        ? LogIn
        : switching
          ? ArrowLeftRight
          : ArrowUpRight;
  return (
    <button
      className={
        "run " + (switching || (op === "restart" && !a.active) ? "go" : "")
      }
      disabled={
        op === "unavailable" ||
        (u.busy(a) && !(op === "login" && a.source === "web"))
      }
      title={
        op === "switch" || op === "restart" || op === "unavailable"
          ? tips(a.service, u.d, a)
          : txt
      }
      onClick={() => u.act(a, op)}
    >
      {u.busy(a) && !(op === "login" && a.source === "web") ? (
        <>
          <RefreshCw className="spin" size={14} />
          {op === "login" ? t("登录中") : t("处理中")}
        </>
      ) : (
        <>
          <Icon size={14} />
          {txt}
        </>
      )}
    </button>
  );
}
export function Row({ a, u }: { a: Account; u: UI }) {
  const { d, now } = u,
    limits = ordered(a.pools[u.pool(a)]);
  const dirty = stale(a, now, d.settings.interval);
  const next = nextLimit(a, now) ?? limits[0];
  return (
    <div className={"row " + a.service}>
      <button className="id" onClick={() => u.detail(a)}>
        <span className="tile">
          <Mark s={a.service} size={40} />
        </span>
        <span className="text">
          <span className="name">
            {a.favorite && (
              <Star
                className="gold"
                size={13}
                fill="currentColor"
                aria-label={t("星标")}
              />
            )}
            <b className="cut">{identity(a, d)}</b>
            {a.active && (
              <span title={t("QuotaPilot 中已选用的账号")} className="flag">
                <Check size={10} strokeWidth={3} />
                {t("已选")}
              </span>
            )}
          </span>
          <small className="cut">
            {origin(a, d)}
            {!d.settings.privacy && a.email ? " · " + a.email : ""}
          </small>
        </span>
      </button>
      {limits.length ? (
        <button
          onClick={() => u.detail(a)}
          className={"quotaCols" + (dirty ? " outdated" : "")}
        >
          {limits.slice(0, 2).map((l, i) => (
            <div className="mini" key={i} title={reset(l, now)}>
              <div>
                <span className="cut">
                  {l.label === "可用"
                    ? a.pools[u.pool(a)].name
                    : label(l.label)}
                  {isEnglish() ? " quota" : "剩余"}
                </span>
              </div>
              <Meter l={l} t={d.settings.threshold} />
            </div>
          ))}
        </button>
      ) : (
        <button className="muted cut hint" onClick={() => u.detail(a)}>
          {message(a.error) || (u.busy(a) ? t("读取中…") : t("等待同步"))}
        </button>
      )}
      <button
        onClick={() => u.detail(a)}
        className={"when cut" + (a.error ? " warning" : "")}
        title={
          message(a.error) ||
          (next ? label(next.label) + " · " + time(next.reset) : t("等待更新"))
        }
      >
        {a.error
          ? t("需检查")
          : !a.monitor
            ? t("已暂停")
            : dirty
              ? t("待更新")
              : next
                ? reset(next, now).replace(" 分钟", " 分")
                : "—"}
      </button>
      <RunButton a={a} u={u} />
      <IconBtn
        label={t("管理") + " " + identity(a, d)}
        kind="more"
        onClick={() => u.detail(a)}
      >
        <Ellipsis size={18} />
      </IconBtn>
    </div>
  );
}
