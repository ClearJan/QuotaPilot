import {
  t,
  isEnglish,
  message,
  currentPreference,
  setLanguage,
  preference,
} from "./i18n";
import { useState, type ReactNode } from "react";
import {
  Bell,
  Languages,
  Star,
  RotateCcw,
  Clock,
  EyeOff,
  Laptop,
  Monitor,
  Palette,
  RefreshCw,
  Trash2,
  LogIn,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";
import { native, isMac } from "./bridge";
import {
  names,
  identity,
  origin,
  shared,
  addMode,
  primary,
  type AddMode,
  services,
  label,
  reset,
  stale,
  time,
  tips,
  ordered,
  type Account,
  type Settings,
  type Service,
  type Action,
} from "./domain";
import { QuickSwitch } from "./QuickSwitch";
import { SchedulePanel } from "./SchedulePanel";
import { Mark, Meter, Toggle, RunButton, Modal, type UI } from "./visuals";
export type Panel =
  | { type: "add"; s: Service }
  | { type: "switcher" | "schedule"; s?: Service }
  | { type: "detail" | "remove" | "restart"; id: string };
export interface Controller extends UI {
  close: () => void;
  open: (p: Panel) => void;
  saving: boolean;
  submit: (cmd: string, args: Record<string, unknown>, success: string) => void;
  save: (key: Partial<Settings>) => void;
  favorite: (a: Account) => void;
  restart: (a: Account) => void;
}
function Field({
  title,
  note,
  icon,
  children,
}: {
  title: string;
  note?: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field">
      {icon}
      <div>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </div>
      {children}
    </div>
  );
}
export function Preferences({ c }: { c: Controller }) {
  const { d, save } = c,
    p = d.settings;
  return (
    <div className="prefs">
      <h3>{t("显示")}</h3>
      <section className="surface">
        <Field
          title={t("语言") + (isEnglish() ? " · 中文" : " · English")}
          icon={<Languages />}
        >
          <select
            aria-label={t("语言")}
            value={currentPreference()}
            onChange={(e) => setLanguage(preference(e.target.value))}
          >
            <option value="system">{t("跟随系统")}</option>
            <option value="zh">简体中文</option>
            <option value="en">English</option>
          </select>
        </Field>
        <Field title={t("外观")} icon={<Palette />}>
          <div className="segment">
            {(["system", "light", "dark"] as const).map((v, i) => (
              <button
                key={v}
                aria-pressed={p.theme === v}
                onClick={() => save({ theme: v })}
              >
                {[t("自动"), t("浅色"), t("深色")][i]}
              </button>
            ))}
          </div>
        </Field>
        <Field
          title={t("隐私模式")}
          note={t("隐藏 QuotaPilot 中的账号别名和邮箱")}
          icon={<EyeOff />}
        >
          <Toggle
            checked={p.privacy}
            title={t("隐私模式")}
            onChange={(privacy) => save({ privacy })}
          />
        </Field>
        {isMac && (
          <Field
            title={t("菜单栏显示剩余比例")}
            note={t("取已选账号所选额度组的最低百分比，隐私模式下隐藏")}
            icon={<Monitor />}
          >
            <Toggle
              checked={p.tray}
              title={t("菜单栏显示剩余比例")}
              onChange={(tray) => save({ tray })}
            />
          </Field>
        )}
      </section>
      <h3>{t("同步与提醒")}</h3>
      <section className="surface">
        <Field
          title={t("自动刷新")}
          note={t("仅刷新启用监测的账号，服务限频时自动延后")}
          icon={<Clock />}
        >
          <select
            aria-label={t("自动刷新")}
            value={p.interval}
            onChange={(e) => save({ interval: +e.target.value })}
          >
            {[3, 5, 10, 15, 30, 60].map((n) => (
              <option value={n} key={n}>
                {isEnglish() ? "Every " + n + " min" : "每 " + n + " 分钟"}
              </option>
            ))}
          </select>
        </Field>
        <Field
          title={t("额度提醒")}
          note={t("跌至阈值或从 0% 恢复时发送系统通知")}
          icon={<Bell />}
        >
          <Toggle
            checked={p.alerts}
            title={t("额度提醒")}
            onChange={(alerts) => save({ alerts })}
          />
        </Field>
        {p.alerts && (
          <Field title={t("低额度阈值")}>
            <select
              aria-label={t("提醒阈值")}
              value={p.threshold}
              onChange={(e) => save({ threshold: +e.target.value })}
            >
              {[5, 10, 15, 20, 25, 30, 40, 50].map((v) => (
                <option value={v} key={v}>
                  {v}%
                </option>
              ))}
            </select>
          </Field>
        )}
      </section>
      <h3>{t("服务连接")}</h3>
      <section className="surface">
        {services.map((s) => (
          <Field
            title={names[s]}
            key={s}
            icon={<Mark s={s} />}
            note={
              s === "gemini"
                ? t("使用独立的 Google 网页会话")
                : (d.desktop[s]
                    ? t("已检测到桌面应用")
                    : t("未检测到桌面应用")) +
                  (d.installed[s] ? t(" · 已检测到 ") : t(" · 未检测到 ")) +
                  (s === "codex" ? "Codex CLI" : "agy")
            }
          >
            <button className="link" onClick={() => c.add(s)}>
              {t("添加账号")}
            </button>
          </Field>
        ))}
      </section>
      <h3>{t("桌面切号 · 实验功能")}</h3>
      <section className="surface">
        <Field
          title={t("Codex 桌面切号")}
          icon={<Monitor />}
          note={t(
            "开启后，切号将退出并重启原桌面应用。关闭后改用 CLI，新开终端。",
          )}
        >
          <Toggle
            title={t("Codex 桌面切号")}
            checked={p.codexDesktop}
            onChange={(codexDesktop) => save({ codexDesktop })}
          />
        </Field>
        <Field
          title={t("一键重启，跳过保存确认")}
          icon={<RotateCcw />}
          note={t(
            "适用于 Antigravity 和 Codex，包含托盘操作。开启后点击重启切号将立即中断运行中的任务，请提前保存。",
          )}
        >
          <Toggle
            title={t("一键重启，跳过保存确认")}
            checked={p.quickRestart}
            onChange={(quickRestart) => save({ quickRestart })}
          />
        </Field>
      </section>
      <p className="caption">
        <ShieldCheck size={15} /> QuotaPilot 2.4.0-beta.1 ·{" "}
        {t("账号记录保存在本机")}
      </p>
    </div>
  );
}
function Add({ c, initial }: { c: Controller; initial: Service }) {
  const [s, select] = useState(initial),
    [alias, rename] = useState(""),
    [mode, manage] = useState<AddMode>("managed"),
    [reuse, link] = useState("");
  const { d } = c;
  const existing = d.accounts.find(
    (a) => a.source === "system" && a.service === s,
  );
  const { web, managed, desktopProfile } = addMode(s, mode);
  const system = !web && mode === "system";
  const installed = web || d.installed[s];
  const useCli = s === "codex" && !d.settings.codexDesktop;
  const missingDesktop = !web && !useCli && s !== "gemini" && !d.desktop[s];
  const choices = d.accounts.filter(
    (a) => a.service === "gemini" && a.email && !shared(a, d),
  );
  const google =
    s === "antigravity" && web
      ? choices.find((a) => a.id === reuse)
      : undefined;
  const info =
    s === "gemini"
      ? t("登录 Google 后自动读取 Gemini 用量。每个账号都有独立的网页会话。")
      : web
        ? google
          ? t("此网页账号与 Gemini 共用 Google 登录，在一处退出会影响另一处。")
          : t(
              "仅在 Antigravity 网页间切换。若未识别额度，请依次打开设置中的账号和用量页。",
            )
        : system
          ? t("连接本机默认配置，读取当前登录的额度。") +
            (useCli ? "" : t("之后可用「重启切号」切回这份默认配置。"))
          : s === "antigravity"
            ? t(
                "首次由官方 agy 在浏览器授权。新账号使用本地文件登录，登录文件存放在独立目录，请勿共享。配置与历史按账号隔离。",
              )
            : t(
                "首次登录由官方 Codex CLI 在浏览器授权。每个账号使用独立的登录配置和历史，登录后自动读取订阅额度。",
              );
  const blocked = !installed || (missingDesktop && !system);
  const submit = () => {
    if (blocked || c.saving) return;
    if (existing && system) {
      c.detail(existing);
      return;
    }
    c.submit(
      "add_account",
      {
        service: s,
        alias: alias.trim() || google?.alias || "",
        managed,
        desktopProfile,
        reuse: google?.id ?? null,
      },
      web
        ? google
          ? t("正在打开已关联的 Google 会话")
          : t("请在独立窗口完成 Google 登录")
        : managed
          ? native
            ? t("请完成官方授权，登录后自动刷新额度")
            : t("已添加演示账号")
          : t("已连接，正在读取额度"),
    );
  };
  return (
    <Modal title={t("添加账号")} close={c.close}>
      <div className="services">
        {services.map((v) => (
          <button
            key={v}
            aria-pressed={s === v}
            onClick={() => {
              select(v);
              manage("managed");
              link("");
            }}
          >
            <Mark s={v} size={36} />
            {names[v]}
          </button>
        ))}
      </div>
      {s !== "gemini" && (
        <div className="segment wide">
          <button
            aria-pressed={mode === "managed"}
            onClick={() => manage("managed")}
          >
            {useCli ? t("独立 CLI") : t("桌面账号")}
          </button>
          <button aria-pressed={system} onClick={() => manage("system")}>
            {t("本机默认")}
          </button>
          {s === "antigravity" && (
            <button aria-pressed={web} onClick={() => manage("web")}>
              {t("独立网页")}
            </button>
          )}
        </div>
      )}
      {s === "antigravity" && web && choices.length > 0 && (
        <label>
          {t("Google 登录")}
          <select
            className="googleSource"
            value={google?.id ?? ""}
            onChange={(e) => link(e.target.value)}
          >
            <option value="">{t("登录新账号")}</option>
            {choices.map((a) => (
              <option key={a.id} value={a.id}>
                {t("关联 Gemini")} · {identity(a, d)}
                {d.settings.privacy ? "" : " · " + a.email}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>{info}</p>
      {missingDesktop ? (
        <div className="warnBox">{tips(s, d)}</div>
      ) : (
        !web &&
        !useCli &&
        installed && (
          <div className="box loginNote">
            {t(
              "桌面切号为实验功能。重启前请保存工作，重启后请核对桌面端邮箱。部分版本可能仍要求重新登录。",
            )}
          </div>
        )
      )}
      {!installed ? (
        <p className="warnBox">
          {isEnglish()
            ? "Install the official " +
              (s === "codex" ? "Codex CLI" : "agy CLI") +
              ", add it to PATH, and restart QuotaPilot."
            : "未检测到 " +
              (s === "codex" ? "Codex CLI" : "agy") +
              "。请安装官方 CLI 并将它加入 PATH，然后重启 QuotaPilot。"}
        </p>
      ) : existing && system ? (
        <div className="box">
          <Laptop size={17} /> {t("已连接")} {identity(existing, d)}
        </div>
      ) : (
        <label>
          {t("账号别名")}
          <input
            autoFocus
            placeholder={
              google ? t("默认沿用 Gemini 别名") : t("例如 工作主号（选填）")
            }
            maxLength={32}
            value={alias}
            onChange={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.key === "Enter") submit();
            }}
          />
        </label>
      )}
      <button
        className="primary wide"
        disabled={blocked || c.saving}
        onClick={submit}
      >
        {c.saving
          ? t("正在连接…")
          : existing && system
            ? t("查看本机账号")
            : web
              ? google
                ? t("关联并读取额度")
                : t("登录 Google")
              : managed
                ? missingDesktop
                  ? t("桌面应用不可用")
                  : t("登录并读取额度")
                : t("连接本机账号")}{" "}
        <ArrowUpRight size={16} />
      </button>
    </Modal>
  );
}
function Detail({ a, c }: { a: Account; c: Controller }) {
  const [alias, rename] = useState(a.sampleName ? message(a.alias) : a.alias),
    [monitor, setMonitor] = useState(a.monitor);
  const { d, now } = c;
  const dirty = stale(a, now, d.settings.interval);
  const perform = (op: Action) => c.act(a, op);
  const [mainAction] = primary(a, d);
  return (
    <Modal title={t("账号详情")} close={c.close}>
      <div className={"detail " + a.service}>
        <section className="identity">
          <Mark s={a.service} size={33} />
          <div>
            <b>
              {names[a.service]} · {origin(a, d)}
            </b>
            <small>{(!d.settings.privacy && a.email) || identity(a, d)}</small>
          </div>
          {a.plan && <span className="plan cut">{a.plan}</span>}
          <button
            className="icon favorite"
            aria-pressed={!!a.favorite}
            aria-label={a.favorite ? t("取消星标") : t("设为星标")}
            title={a.favorite ? t("取消星标") : t("设为星标，默认排在前面")}
            onClick={() => c.favorite(a)}
          >
            <Star size={18} fill={a.favorite ? "currentColor" : "none"} />
          </button>
        </section>
        {a.error && (
          <div className="warnBox">
            {message(a.error)}
            {a.retryAfter > now &&
              a.error.includes("429") &&
              (isEnglish()
                ? " · Retry after " + time(a.retryAfter)
                : " · " + time(a.retryAfter) + " 后可重试")}
          </div>
        )}
        <div className="paired">
          <span className="caption">
            {dirty && a.pools.length ? t("上次记录 · ") : ""}
            {time(a.synced)}
          </span>
          <button
            className="link"
            disabled={c.busy(a)}
            onClick={() => perform("refresh")}
          >
            <RefreshCw className={c.busy(a) ? "spin" : ""} size={13} />
            {t("刷新")}
          </button>
        </div>
        <div className="pools">
          {a.pools.map((p, i) => (
            <section key={i}>
              <button
                className="paired"
                title={t("设为总览显示组")}
                onClick={() => c.choose(a, i)}
              >
                <b className="cut">{p.name}</b>
                {a.pools.length > 1 && (
                  <small>
                    {i === c.pool(a) ? t("总览显示") : t("总览显示此组")}
                  </small>
                )}
              </button>
              {ordered(p).map((l, j) => (
                <div className="limit" key={j}>
                  <div>
                    <span>
                      {label(l.label)}
                      {isEnglish() ? " remaining" : "剩余"}
                    </span>
                    <Meter l={l} t={d.settings.threshold} />
                  </div>
                  <small>
                    {reset(l, now)}
                    {l.reset ? " · " + time(l.reset) : ""}
                  </small>
                </div>
              ))}
            </section>
          ))}
        </div>
        <p>
          {tips(a.service, d, a)}
          {shared(a, d) && t(" 此账号与另一平台共用 Google 登录。")}
          {a.service === "antigravity" &&
            a.source === "managed" &&
            t(" 登录文件保存在此账号的本机目录。")}
        </p>
        <div
          className={
            mainAction === "login" && a.source !== "web"
              ? "singleLogin"
              : "pair"
          }
        >
          <RunButton a={a} u={c} />
          {mainAction === "login" && a.source !== "web" ? null : (
            <button
              className="secondary"
              disabled={c.busy(a) && a.source !== "web"}
              onClick={() => perform("login")}
            >
              <LogIn size={14} />
              {a.source === "web" ? t("打开用量页") : t("重新登录")}
            </button>
          )}
        </div>
        {!d.settings.privacy && (
          <label>
            {t("账号别名")}
            <input
              maxLength={32}
              value={alias}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
        )}
        <Field title={t("自动监测")} note={t("关闭后仍可手动刷新")}>
          <Toggle
            title={t("自动监测")}
            checked={monitor}
            onChange={setMonitor}
          />
        </Field>
        <div className="paired">
          <button
            className="dangerText"
            disabled={c.busy(a)}
            onClick={() => c.open({ type: "remove", id: a.id })}
          >
            <Trash2 size={14} />
            {t("移除账号")}
          </button>
          <button
            className="primary"
            disabled={!alias.trim() || c.saving}
            onClick={() =>
              c.submit(
                "edit_account",
                { id: a.id, alias: alias.trim(), monitor },
                t("账号设置已保存"),
              )
            }
          >
            {t("完成")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
export function Panels({ panel: p, c }: { panel: Panel; c: Controller }) {
  if (p.type === "add") return <Add initial={p.s} c={c} />;
  if (p.type === "switcher")
    return (
      <QuickSwitch key={String(c.d.settings.privacy)} c={c} initial={p.s} />
    );
  if (p.type === "schedule") return <SchedulePanel c={c} initial={p.s} />;
  const a = "id" in p ? c.d.accounts.find((v) => v.id === p.id) : null;
  if (!a) return null;
  if (p.type === "restart") {
    const [op] = primary(a, c.d);
    return (
      <Modal
        title={
          isEnglish()
            ? "Restart " + names[a.service] + "?"
            : "重启 " + names[a.service] + "？"
        }
        close={c.close}
      >
        <section className="identity restartTarget">
          <Mark s={a.service} size={40} />
          <div className="text">
            <b className="cut">{identity(a, c.d)}</b>
            <small className="cut">
              {origin(a, c.d)}
              {!c.d.settings.privacy && a.email ? " · " + a.email : ""}
            </small>
          </div>
        </section>
        <div className="warnBox">
          {t(
            "请先保存所有工作。将正常退出并重启原客户端，运行中的任务会中断。",
          )}
        </div>
        <p>
          {t(
            "实验功能。配置与历史按账号隔离，可切回本机默认。CLI 只能核对登录配置，重启后请在桌面端核实邮箱。",
          )}
        </p>
        {op !== "restart" && (
          <p role="alert">{t("账号状态已变化，请取消后重新检查。")}</p>
        )}
        <div className="pair restartActions">
          <button className="secondary" onClick={c.close}>
            {t("取消")}
          </button>
          <button
            className="primary"
            disabled={op !== "restart" || c.busy(a)}
            onClick={() => c.restart(a)}
          >
            {t("已保存，重启切号")}
          </button>
        </div>
      </Modal>
    );
  }
  if (p.type === "remove")
    return (
      <Modal title={t("移除账号？")} close={c.close}>
        <p>
          {isEnglish()
            ? "Remove “" + identity(a, c.d) + "”? "
            : "即将移除「" + identity(a, c.d) + "」。"}
          {a.source === "web"
            ? shared(a, c.d)
              ? t("只关闭此平台的窗口，共用的 Google 登录会保留。")
              : t("这会关闭该账号的网页窗口并清除独立网页会话。")
            : a.source === "managed"
              ? a.service === "antigravity"
                ? t(
                    "如需注销，请先在对应客户端退出登录。这里只删除列表记录，保留本机登录文件、配置和历史。",
                  )
                : t(
                    "请先关闭该客户端。这会注销此独立 Codex CLI 登录，保留本地会话和配置目录。",
                  )
              : t("只清除 QuotaPilot 中的记录，不会注销外部客户端。")}
        </p>
        <div className="pair">
          <button className="secondary" onClick={() => c.detail(a)}>
            {t("取消")}
          </button>
          <button
            className="danger"
            disabled={c.saving}
            onClick={() =>
              c.submit("action", { id: a.id, op: "remove" }, t("账号已移除"))
            }
          >
            {t("确认移除")}
          </button>
        </div>
      </Modal>
    );
  return <Detail key={a.id} a={a} c={c} />;
}
