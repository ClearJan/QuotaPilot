import { t, isEnglish, message } from "./i18n.ts";
export const services = ["gemini", "antigravity", "codex"] as const;
export type Service = (typeof services)[number];
export const names = {
  gemini: "Gemini",
  antigravity: "Antigravity",
  codex: "Codex",
};
export type Source = "web" | "system" | "managed";
export interface Limit {
  label: string;
  remaining: number;
  unit: "%" | "次";
  reset: number | null;
}
export interface Pool {
  name: string;
  limits: Limit[];
}
export interface Account {
  id: string;
  service: Service;
  source: Source;
  profile?: string;
  alias: string;
  sampleName?: boolean;
  email: string | null;
  plan: string | null;
  active: boolean;
  monitor: boolean;
  favorite?: boolean;
  pools: Pool[];
  synced: number | null;
  error: string | null;
  retryAfter: number;
  displayPool?: string | null;
}
export interface Settings {
  interval: number;
  privacy: boolean;
  theme: "system" | "light" | "dark";
  alerts: boolean;
  threshold: number;
  tray: boolean;
  codexDesktop: boolean;
  quickRestart: boolean;
}
export interface Data {
  selfCheck?: boolean;
  accounts: Account[];
  busy: string[];
  settings: Settings;
  installed: Record<Service, boolean>;
  desktop: { codex: boolean; antigravity: boolean };
}
export type Page = Service | "overview" | "all" | "settings";
export const seconds = () => Math.floor(Date.now() / 1000);
export function label(v: string) {
  if (isEnglish())
    return v === "5h" ? v : message(v).replace(/^(\d+)分$/, "$1m");
  return { "5h": "5 小时", 周: "本周", 日: "每日", 可用: "模型" }[v] ?? v;
}
export function unitText(l: Limit) {
  return l.unit === "次" && isEnglish()
    ? l.remaining === 1
      ? " use"
      : " uses"
    : l.unit;
}
export function value(l: Limit) {
  return numberText(l) + unitText(l);
}
export function numberText(l: Limit) {
  const x = l.remaining;
  return x > 0 && x < 1
    ? "<1"
    : x > 99 && x < 100 && l.unit === "%"
      ? ">99"
      : String(Math.round(x));
}
export function duration(seconds: number) {
  const min = Math.ceil(seconds / 60);
  if (min <= 0) return t("即将");
  const day = Math.floor(min / 1440),
    hr = Math.floor(min / 60) % 24;
  if (isEnglish()) {
    if (day) return day + "d" + (hr ? " " + hr + "h" : "");
    return [hr ? hr + "h" : "", min % 60 ? (min % 60) + "m" : ""]
      .filter(Boolean)
      .join(" ");
  }
  if (day) return day + " 天" + (hr ? " " + hr + " 小时" : "");
  return (
    (hr ? hr + " 小时" : "") +
    (min % 60 ? (hr ? " " : "") + (min % 60) + " 分钟" : "")
  );
}
export function reset(l: Limit, now: number) {
  if (!l.reset) return t("重置时间未知");
  if (l.reset <= now) return t("已到重置时间");
  return isEnglish()
    ? "In " + duration(l.reset - now)
    : duration(l.reset - now) + "后重置";
}
export function time(timestamp: number | null) {
  return timestamp
    ? new Date(timestamp * 1000).toLocaleString(
        isEnglish() ? "en-US" : "zh-CN",
        {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        },
      )
    : t("尚未同步");
}
export function age(timestamp: number, now: number) {
  const elapsed = now - timestamp;
  return elapsed < 60
    ? t("刚刚")
    : elapsed < 3600
      ? Math.floor(elapsed / 60) + (isEnglish() ? "m ago" : " 分钟前")
      : elapsed < 86400
        ? Math.floor(elapsed / 3600) + (isEnglish() ? "h ago" : " 小时前")
        : time(timestamp);
}
export function stale(a: Account, now: number, interval: number) {
  return (
    !!a.error ||
    !a.synced ||
    now - a.synced > Math.max(900, interval * 180) ||
    a.pools.some((p) =>
      p.limits.some(
        (l) => l.reset != null && l.reset <= now && l.reset > a.synced!,
      ),
    )
  );
}
export function identity(a: Account, d: Data) {
  if (!d.settings.privacy) return a.sampleName ? message(a.alias) : a.alias;
  const n =
    d.accounts
      .filter((v) => v.service === a.service)
      .findIndex((v) => v.id === a.id) + 1;
  return names[a.service] + " · " + String(n).padStart(2, "0");
}
export function shared(a: Account, d: Data) {
  return (
    a.source === "web" &&
    !!a.profile &&
    d.accounts.some(
      (other) =>
        other.id !== a.id &&
        other.source === "web" &&
        other.profile === a.profile,
    )
  );
}
export type AddMode = "managed" | "system" | "web";
export function addMode(service: Service, mode: AddMode) {
  const web =
    service === "gemini" || (service === "antigravity" && mode === "web");
  return {
    web,
    managed: service !== "gemini" && mode !== "system",
    desktopProfile: service === "antigravity" && mode === "managed",
  };
}
export function desktop(d: Data, s: Service) {
  if (s === "codex") return d.settings.codexDesktop && d.desktop.codex;
  return s === "antigravity" && d.desktop.antigravity;
}
export function origin(a: Account, d: Data) {
  if (a.source === "web") return shared(a, d) ? t("关联网页") : t("独立网页");
  const cli = a.service === "codex" && !d.settings.codexDesktop;
  if (cli) return a.source === "managed" ? t("独立 CLI") : t("本机 CLI");
  return a.source === "managed" ? t("独立配置") : t("本机默认");
}
export type Action =
  | "restart"
  | "switch"
  | "refresh"
  | "login"
  | "remove"
  | "detail"
  | "unavailable";
export function primary(a: Account, d: Data): [Action, string] {
  const web = a.source === "web";
  const cli = a.service === "codex" && !d.settings.codexDesktop;
  if (!web && !cli && !desktop(d, a.service))
    return ["unavailable", t("未检测到")];
  if (!web && !d.installed[a.service]) return ["unavailable", t("缺少 CLI")];
  if (
    a.error?.includes("登录") ||
    a.error?.includes("验证") ||
    (!a.synced &&
      !a.pools.length &&
      !a.email &&
      (a.source === "managed" || web))
  )
    return [
      "login",
      web && a.service === "antigravity" ? t("网页登录") : t("去登录"),
    ];
  if (web)
    return [
      "switch",
      a.active
        ? t("打开网页")
        : a.service === "antigravity"
          ? t("切换网页")
          : t("切换"),
    ];
  if (cli) return ["switch", t("新开 CLI")];
  return ["restart", t("重启切号")];
}
export function needsConfirmation(op: Action, d: Data) {
  return op === "restart" && !d.settings.quickRestart;
}
export function tips(s: Service, d: Data, a?: Account) {
  if (s === "gemini")
    return t(
      "在 QuotaPilot 独立窗口打开 Google 账号，系统浏览器的默认账号保持不变。",
    );
  if (a?.source === "web")
    return t(
      "此账号仅切换 Antigravity 网页。如需切换桌面应用，请添加桌面账号。",
    );
  if (s === "codex" && !d.settings.codexDesktop)
    return t(
      "当前选择了 CLI 模式，切换时会打开新终端。若要重启原桌面应用，请在设置中开启 Codex 桌面切号。",
    );
  if (!desktop(d, s))
    return isEnglish()
      ? "Install the " +
          names[s] +
          " desktop app and reopen QuotaPilot to enable switching." +
          (s === "codex" ? " You can also select CLI mode in Settings." : "")
      : "未检测到 " +
          names[s] +
          " 桌面应用，重启切号不可用。安装后请重新打开 QuotaPilot。" +
          (s === "codex" ? t("也可以在设置中选择 CLI 模式。") : "");
  if (!d.installed[s])
    return isEnglish()
      ? "Install the official " +
          (s === "codex" ? "Codex CLI" : "agy CLI") +
          " and reopen QuotaPilot."
      : "请安装官方 " +
          (s === "codex" ? "Codex CLI" : "agy") +
          " 后重启 QuotaPilot。";
  return t(
    "桌面切号为实验功能。请先保存工作，重启会中断任务。配置与历史按账号隔离，可切回本机默认。CLI 仅核对登录配置，重启后请核实桌面邮箱。",
  );
}
export function selection(d: Data, s: Service) {
  const rows = d.accounts.filter((a) => a.service === s);
  return rows.find((a) => a.active) ?? rows[0];
}
export function ordered(p?: Pool) {
  return [...(p?.limits ?? [])].sort(
    (a, b) => Number(b.label === "5h") - Number(a.label === "5h"),
  );
}
export function sample(): Data {
  const now = seconds();
  function acct(
    id: string,
    service: Service,
    source: Source,
    alias: string,
    email: string,
    plan: string,
    active: boolean,
    pct: number,
    week: number,
    mins: number,
    days: number,
  ): Account {
    return {
      id,
      profile: id,
      service,
      source,
      alias,
      sampleName: true,
      email: email + "@example.com",
      plan,
      active,
      monitor: true,
      error: null,
      synced: now - 18,
      retryAfter: 0,
      pools: [
        {
          name: service === "antigravity" ? "Gemini Pro" : names[service],
          limits: [
            { label: "5h", remaining: pct, unit: "%", reset: now + mins * 60 },
            {
              label: "周",
              remaining: week,
              unit: "%",
              reset: now + days * 86400 + 21600,
            },
          ],
        },
      ],
    };
  }
  const rows = [
    acct(
      "1",
      "gemini",
      "web",
      "工作主号",
      "alex.work",
      "AI Pro",
      true,
      82,
      64,
      138,
      4,
    ),
    acct(
      "2",
      "antigravity",
      "system",
      "开发账号",
      "alex.dev",
      "Ultra",
      true,
      56,
      78,
      74,
      2,
    ),
    acct(
      "3",
      "codex",
      "system",
      "个人账号",
      "alex",
      "Plus",
      true,
      91,
      85,
      252,
      5,
    ),
    acct(
      "4",
      "gemini",
      "web",
      "个人备用",
      "alex.home",
      "AI Pro",
      false,
      36,
      12,
      46,
      1,
    ),
    acct(
      "5",
      "codex",
      "managed",
      "工作账号",
      "studio",
      "Pro",
      false,
      68,
      52,
      187,
      3,
    ),
    acct(
      "6",
      "antigravity",
      "managed",
      "项目账号",
      "project",
      "AI Pro",
      false,
      76,
      95,
      204,
      5,
    ),
  ];
  rows[1].pools.push({
    name: "Claude / GPT",
    limits: [{ label: "5h", remaining: 47, reset: now + 1320, unit: "%" }],
  });
  return {
    settings: {
      interval: 5,
      privacy: false,
      threshold: 15,
      alerts: false,
      theme: "system",
      tray: true,
      codexDesktop: true,
      quickRestart: false,
    },
    accounts: rows,
    busy: [],
    installed: { gemini: true, antigravity: true, codex: true },
    desktop: { codex: true, antigravity: true },
  };
}
