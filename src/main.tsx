import {
  t,
  isEnglish,
  message,
  subscribeLanguage,
  languageSnapshot,
  locale,
  setSelfCheck,
} from "./i18n";
import {
  useSyncExternalStore,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Pin,
  Star,
  ArrowLeftRight,
  PinOff,
  LayoutGrid,
  Users,
  Settings2,
  Eye,
  EyeOff,
  RefreshCw,
  Plus,
  Search,
  Power,
  ArrowUpRight,
  X,
  Clock3,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { isTray, isMac, native, usePilot } from "./bridge";
import {
  services,
  names,
  needsConfirmation,
  identity,
  age,
  ordered,
  label,
  value,
  primary,
  stale,
  tips,
  type Account,
  type Data,
  type Page,
  type Service,
  type Settings,
  type Action,
} from "./domain";
import { Panels, Preferences, type Controller, type Panel } from "./panels";
import { IconBtn, Mark, Row, ServiceCard } from "./visuals";
import { accountsFor, poolIndex, type Sort, type ViewFilter } from "./accounts";
import { AccountFilters, NextReset } from "./OverviewTools";
import "./style.css";
import "./refinements.css";

function Brand() {
  return (
    <div className="brand" data-tauri-drag-region="">
      <img src="/pilot.svg" alt="" />
      QuotaPilot
    </div>
  );
}
function Tray({
  c,
  show,
  quit,
  refresh,
  sync,
  pin,
}: {
  pin: (value: boolean) => void;
  c: Controller;
  show: () => void;
  quit: () => void;
  refresh: () => void;
  sync: boolean;
}) {
  const { d, now } = c;
  const [pinned, setPin] = useState(false);
  const [filter, select] = useState<Service | null>(null);
  const trayRows = accountsFor(d, now, filter ?? undefined);
  return (
    <div className="tray">
      <header data-tauri-drag-region="">
        <Brand />
        <IconBtn
          label={pinned ? t("取消置顶") : t("固定在桌面")}
          kind={pinned ? "on" : ""}
          onClick={() => {
            pin(!pinned);
            setPin(!pinned);
          }}
        >
          {pinned ? <PinOff size={16} /> : <Pin size={16} />}
        </IconBtn>
        <IconBtn label={t("刷新额度")} disabled={sync} onClick={refresh}>
          <RefreshCw size={16} className={sync ? "spin" : ""} />
        </IconBtn>
        <IconBtn label={t("退出")} onClick={quit}>
          <Power size={16} />
        </IconBtn>
      </header>
      <div className="segment">
        {([null, ...services] as const).map((s) => (
          <button
            key={s || "all"}
            aria-pressed={filter === s}
            onClick={() => select(s)}
          >
            {s ? names[s] : t("全部")}
          </button>
        ))}
      </div>
      <div className="trayRows">
        {trayRows.map((a) => {
          const [op, title] = primary(a, d);
          const dirty = stale(a, now, d.settings.interval);
          return (
            <div className={"trayRow " + a.service} key={a.id}>
              <Mark s={a.service} size={22} />
              <div className="text">
                <b className="cut">
                  {a.favorite && (
                    <Star
                      className="gold"
                      size={12}
                      fill="currentColor"
                      aria-label={t("星标")}
                    />
                  )}{" "}
                  {identity(a, d)}
                  {a.active && " ✓"}
                </b>
                <small className="cut">
                  {dirty
                    ? message(a.error) || t("等待更新")
                    : ordered(a.pools[c.pool(a)])
                        .map((l) => label(l.label) + " " + value(l))
                        .join(" · ")}
                </small>
              </div>
              <button
                className="link"
                disabled={c.busy(a) || op === "unavailable"}
                title={tips(a.service, d, a)}
                onClick={() => c.act(a, op)}
              >
                {c.busy(a)
                  ? op === "login"
                    ? t("登录中")
                    : t("处理中")
                  : title}
              </button>
            </div>
          );
        })}
        {!trayRows.length && <p>{t("打开主窗口添加账号")}</p>}
      </div>
      <button className="wide primary" onClick={show}>
        {t("打开主窗口")} <ArrowUpRight size={15} />
      </button>
    </div>
  );
}
function Main({
  data: d,
  pilot,
}: {
  data: Data;
  pilot: ReturnType<typeof usePilot>;
}) {
  const { call, notice, now, toast, error } = pilot;
  const [page, setPage] = useState<Page>("overview"),
    [panel, open] = useState<Panel | null>(null);
  const [query, search] = useState(""),
    [sort, order] = useState<Sort>("default"),
    [filter, setFilter] = useState<ViewFilter>("all");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [saving, setSaving] = useState(false),
    [batch, setBatch] = useState(false),
    [pending, wait] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const main = useRef<HTMLElement>(null);
  // The tray hides on blur. Keep restart results until dismissed, including
  // when the desktop client takes focus before it finishes starting.
  const [restartStatus, setRestartStatus] = useState<{
    message: string;
    pending: boolean;
    failed?: boolean;
  } | null>(null);
  const restarting = useRef(false);
  useEffect(() => {
    if (
      panel?.type === "restart" &&
      !d.accounts.some((a) => a.id === panel.id)
    ) {
      open(null);
      notice(t("目标账号已移除，未重启客户端"));
    }
  }, [d.accounts, panel]);
  const titles = {
    ...names,
    overview: t("额度总览"),
    all: t("全部账号"),
    settings: t("设置"),
  };
  const p = d.settings;
  const [night, setNight] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const q = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setNight(q.matches);
    q.addEventListener("change", apply);
    return () => q.removeEventListener("change", apply);
  }, []);
  useEffect(() => {
    if (p.privacy) search("");
  }, [p.privacy]);
  function go(next: Page) {
    setPage(next);
    search("");
    order("default");
    setFilter("all");
    main.current?.scrollTo(0, 0);
  }
  const active = services.find((s) => s === page);
  const close = () => {
    if (!saving) {
      open(null);
      setProblem("");
      notice("");
    }
  };
  const busy = (a: Account) => pending.includes(a.id) || d.busy.includes(a.id);
  function report(e: unknown) {
    notice(String(e));
  }
  async function submit(
    cmd: string,
    args: Record<string, unknown>,
    success: string,
  ) {
    if (saving) return;
    setSaving(true);
    setProblem("");
    try {
      await call(cmd, args);
      open(null);
      notice(success);
      if (cmd === "add_account") {
        setFilter("all");
        const s = args.service as Service;
        if (page === "settings" || (active && s !== active)) go(s);
        search("");
      }
    } catch (e) {
      setProblem(String(e));
    } finally {
      setSaving(false);
    }
  }
  const detail = (a: Account) => open({ type: "detail", id: a.id });
  async function act(a: Account, op: Action, confirmed = false) {
    if (op === "detail") return detail(a);
    if (op === "remove") return open({ type: "remove", id: a.id });
    if (op === "unavailable") return;
    if (busy(a) && !(a.source === "web" && op === "login")) return;
    if (op === "restart") {
      if (restarting.current) return;
      if (primary(a, d)[0] !== "restart") return;
      if (needsConfirmation(op, d) && !confirmed) {
        notice("");
        return open({ type: "restart", id: a.id });
      }
      restarting.current = true;
      setRestartStatus({
        pending: true,
        message: isEnglish()
          ? "Checking the profile and restarting " + names[a.service] + "…"
          : "正在检查目标配置并重启 " + names[a.service] + "…",
      });
    }
    if (op === "switch" || op === "login" || op === "restart") close();
    wait((old) => [...old, a.id]);
    try {
      const msg = await call<string>("action", {
        op,
        id: a.id,
        confirmed: op === "restart" && confirmed,
      });
      if (op === "restart") setRestartStatus({ message: msg, pending: false });
      else notice(msg);
    } catch (e) {
      if (op === "restart")
        setRestartStatus({ message: String(e), pending: false, failed: true });
      else if (op === "refresh" && panel) setProblem(String(e));
      else report(e);
    } finally {
      if (op === "restart") restarting.current = false;
      wait((old) => old.filter((id) => id !== a.id));
    }
  }
  function save(part: Partial<Settings>) {
    if (part.privacy) search("");
    void call("settings", { value: { ...p, ...part } }).catch(report);
  }
  const add = (s: Service) => open({ type: "add", s });
  const pool = poolIndex;
  function choose(a: Account, i: number) {
    const name = a.pools[i]?.name;
    if (name) void call("select_group", { id: a.id, name }).catch(report);
  }
  useEffect(() => {
    setProblem("");
  }, [panel]);
  const c: Controller = {
    d,
    now,
    act,
    restart: (a) => void act(a, "restart", true),
    open,
    close,
    submit,
    save,
    saving,
    busy,
    detail,
    add,
    favorite: (a) => {
      void call("set_favorite", { id: a.id, favorite: !a.favorite }).catch(
        report,
      );
    },
    switcher: (s) => open({ type: "switcher", s }),
    pool,
    choose,
  };
  const list = d.accounts.filter((a) => !active || a.service === active);
  const rows = accountsFor(d, now, active, query, filter, sort);
  const filtered = filter !== "all" || !!query.trim();
  const refreshSet = filtered ? rows : list;
  const sync = batch || list.some(busy);
  const latest = Math.max(0, ...list.map((a) => a.synced || 0));
  async function refresh() {
    if (batch) return;
    const queue = refreshSet.filter((a) => !busy(a));
    if (!queue.length) {
      notice(t("没有可刷新的账号"));
      return;
    }
    let ok = 0;
    setProgress({ done: 0, total: queue.length });
    setBatch(true);
    try {
      // Serial per provider to avoid simultaneous embedded logins and repeated backend requests.
      await Promise.all(
        services.map(async (s) => {
          for (const a of queue.filter((v) => v.service === s)) {
            try {
              await call("action", { id: a.id, op: "refresh" });
              ok++;
            } catch {
              /* each account retains the provider error */
            } finally {
              setProgress((last) => ({ ...last, done: last.done + 1 }));
            }
          }
        }),
      );
      notice(
        isEnglish()
          ? "Updated " +
              ok +
              " of " +
              queue.length +
              " accounts" +
              (ok < queue.length ? ". Check account details." : "")
          : "已更新 " +
              ok +
              " / " +
              queue.length +
              " 个账号" +
              (ok < queue.length ? "，请查看账号详情" : ""),
      );
    } finally {
      setBatch(false);
    }
  }
  function windowAction(op: string) {
    void call("window_action", { op }).catch(report);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (panel || isTray || e.isComposing || !(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!e.repeat) open({ type: "switcher", s: active });
      }
      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        void refresh();
      }
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        add(active || "gemini");
      }
      if (e.key === ",") {
        e.preventDefault();
        go("settings");
      }
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (page === "settings") go("all");
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>(".search input")?.focus(),
        );
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function nav(n: Page) {
    const s = services.find((v) => v === n),
      count = s
        ? d.accounts.filter((a) => a.service === s).length
        : n === "all"
          ? d.accounts.length
          : null;
    return (
      <button
        key={n}
        className={"nav " + (n === page ? "selected" : "")}
        onClick={() => go(n)}
        aria-current={n === page ? "page" : undefined}
      >
        {s ? (
          <Mark s={s} size={25} />
        ) : n === "overview" ? (
          <LayoutGrid size={19} />
        ) : n === "all" ? (
          <Users size={19} />
        ) : (
          <Settings2 size={19} />
        )}
        <span>{titles[n]}</span>
        {count != null && <small>{count}</small>}
      </button>
    );
  }
  return (
    <div
      className={
        "app " +
        (night ? "night " : "") +
        (isTray ? "popup" : isMac && native ? "mac" : "")
      }
      data-theme={p.theme}
    >
      {isTray ? (
        <Tray
          c={c}
          pin={(v) => {
            if (native) windowAction(v ? "pin" : "unpin");
          }}
          show={() => windowAction("show")}
          quit={() => windowAction("quit")}
          refresh={refresh}
          sync={sync}
        />
      ) : (
        <>
          <aside data-tauri-drag-region="">
            <Brand />
            <nav>
              {nav("overview")}
              {nav("all")}
            </nav>
            <div className="navTitle">{t("服务")}</div>
            <nav>{services.map(nav)}</nav>
            <div className="space" data-tauri-drag-region="" />
            <div className="endNav">
              <div className="syncState">
                <i
                  className={
                    "dot" + (!d.accounts.some((a) => a.monitor) ? " gray" : "")
                  }
                />
                <div>
                  <b>
                    {d.accounts.some((a) => a.monitor)
                      ? t("自动同步")
                      : t("暂无监测")}
                  </b>
                  <small>
                    {d.accounts.some((a) => a.monitor)
                      ? isEnglish()
                        ? "Every " + p.interval + " min"
                        : "每 " + p.interval + " 分钟刷新"
                      : t("可在账号详情中开启")}
                  </small>
                </div>
              </div>
              {nav("settings")}
            </div>
          </aside>
          <main ref={main}>
            <div className="drag" data-tauri-drag-region="" />
            <div className="content" key={page}>
              <header className="toolbar" data-tauri-drag-region="">
                <div>
                  <h1>
                    {titles[page]}
                    {!native && <span className="demo">{t("演示数据")}</span>}
                  </h1>
                  {page !== "settings" && (
                    <div className="updated">
                      {sync ? (
                        <>
                          <RefreshCw size={13} className="spin" />
                          {t("正在同步额度")}{" "}
                          {batch && (
                            <span>
                              {progress.done} / {progress.total}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <Clock3 size={13} />
                          {latest
                            ? (isEnglish() ? "Updated " : "最近更新于 ") +
                              age(latest, now)
                            : t("等待首次同步")}
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div className="actions">
                  <button
                    className="quickLaunch"
                    aria-label={t("快速切号")}
                    title={t("快速切号") + (isMac ? " (⌘K)" : " (Ctrl+K)")}
                    aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
                    onClick={() => open({ type: "switcher", s: active })}
                  >
                    <ArrowLeftRight size={16} />
                    <span>{t("快速切号")}</span>
                    <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd>
                  </button>
                  <IconBtn
                    label={p.privacy ? t("关闭隐私模式") : t("开启隐私模式")}
                    kind={"round" + (p.privacy ? " on" : "")}
                    onClick={() => save({ privacy: !p.privacy })}
                  >
                    {p.privacy ? <EyeOff size={18} /> : <Eye size={18} />}
                  </IconBtn>
                  {page !== "settings" && (
                    <>
                      <IconBtn
                        label={filtered ? t("刷新筛选结果") : t("刷新额度")}
                        kind="round"
                        disabled={batch || !refreshSet.length}
                        onClick={refresh}
                      >
                        <RefreshCw size={17} className={sync ? "spin" : ""} />
                      </IconBtn>
                      <button
                        className="primary"
                        onClick={() => add(active || "gemini")}
                      >
                        <Plus size={18} strokeWidth={2.4} />
                        {t("添加账号")}
                      </button>
                    </>
                  )}
                </div>
              </header>
              {page === "settings" ? (
                <Preferences c={c} />
              ) : (
                <>
                  {page === "overview" && (
                    <div className="cards">
                      {services.map((s) => (
                        <ServiceCard key={s} s={s} u={c} />
                      ))}
                    </div>
                  )}
                  {active && (
                    <section className="current">
                      <ServiceCard s={active} u={c} />
                      <div className={"explain surface " + active}>
                        <Mark s={active} size={34} />
                        <h3>
                          {active === "gemini"
                            ? t("独立 Google 会话")
                            : active === "codex"
                              ? p.codexDesktop
                                ? t("重启切换桌面账号")
                                : t("使用 Codex CLI")
                              : t("重启切换桌面账号")}
                        </h3>
                        <p>{tips(active, d)}</p>
                        <button className="link" onClick={() => add(active)}>
                          {isEnglish()
                            ? "Add " + names[active] + " account"
                            : "添加 " + names[active] + " 账号"}
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </section>
                  )}
                  {!!list.length && <NextReset c={c} service={active} />}
                  <div className="listHeading">
                    <h2>
                      {t("账号列表")} <span>{rows.length}</span>
                    </h2>
                    <AccountFilters
                      c={c}
                      list={list}
                      filter={filter}
                      change={setFilter}
                    />
                    <div className="filters">
                      <div className="search">
                        <Search size={15} />
                        <input
                          placeholder={t("搜索账号")}
                          aria-label={t("搜索账号")}
                          value={query}
                          onChange={(e) => search(e.target.value)}
                        />
                        {query && (
                          <button
                            aria-label={t("清空")}
                            onClick={() => search("")}
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                      <div className="picker order">
                        <span>
                          {
                            {
                              default: t("默认排序"),
                              current: t("已选优先"),
                              remaining: t("剩余最多"),
                              reset: t("最早重置"),
                            }[sort]
                          }
                        </span>
                        <ChevronDown size={13} />
                        <select
                          aria-label={t("账号排序")}
                          value={sort}
                          onChange={(e) => order(e.target.value as Sort)}
                        >
                          <option value="default">{t("默认排序")}</option>
                          <option value="current">{t("已选优先")}</option>
                          <option value="remaining">{t("剩余最多")}</option>
                          <option value="reset">{t("最早重置")}</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <section className="surface table">
                    {rows.map((a) => (
                      <Row key={a.id} a={a} u={c} />
                    ))}
                    {!rows.length && (
                      <div className="empty">
                        <Users size={28} />
                        <b>
                          {filtered ? t("没有匹配的账号") : t("还没有账号")}
                        </b>
                        <button
                          className="link"
                          onClick={() => {
                            if (!filtered) return add(active || "gemini");
                            search("");
                            setFilter("all");
                          }}
                        >
                          {filtered ? t("清除筛选") : t("添加第一个账号")}
                        </button>
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          </main>
        </>
      )}
      {panel && <Panels c={c} panel={panel} />}
      {restartStatus && !panel && !(toast || error) && (
        <div
          role={restartStatus.failed ? "alert" : "status"}
          className={
            "toast restartResult" + (restartStatus.failed ? " failed" : "")
          }
        >
          {restartStatus.pending && <RefreshCw size={15} className="spin" />}
          <span>{message(restartStatus.message)}</span>
          {!restartStatus.pending && (
            <IconBtn
              label={t("关闭重启提示")}
              onClick={() => setRestartStatus(null)}
            >
              <X size={15} />
            </IconBtn>
          )}
        </div>
      )}
      {(toast || error) && !panel && (
        <div role="status" className="toast">
          {message(error || toast)}
        </div>
      )}
      {panel && (
        <Feedback message={message(problem || toast)} problem={!!problem} />
      )}
    </div>
  );
}
function Feedback({ message, problem }: { message: string; problem: boolean }) {
  useEffect(() => {
    const host = document.querySelector("dialog .sheet");
    if (!host || !message) return;
    const el = document.createElement("div");
    el.className = problem ? "feedback warnBox" : "feedback box";
    el.role = "status";
    el.textContent = message;
    host.append(el);
    return () => el.remove();
  }, [message, problem]);
  return null;
}
function App() {
  const pilot = usePilot();
  const localeState = useSyncExternalStore(subscribeLanguage, languageSnapshot);
  useLayoutEffect(() => {
    setSelfCheck(!!pilot.data?.selfCheck);
  }, [pilot.data?.selfCheck]);
  useLayoutEffect(() => {
    document.documentElement.lang = locale();
  }, [localeState]);
  return pilot.data ? (
    <Main data={pilot.data} pilot={pilot} />
  ) : (
    <div className="splash">
      <Brand />
      {pilot.error ? (
        <>
          <p>{message(pilot.error)}</p>
          <button onClick={pilot.load}>{t("重试")}</button>
        </>
      ) : (
        <RefreshCw size={18} className="spin" />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
