import { t, isEnglish } from "./i18n.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import {
  sample,
  seconds,
  type Data,
  type Service,
  type Account,
} from "./domain";
export const native = isTauri();
export const isTray = new URLSearchParams(location.search).has("tray");
export const isMac = navigator.platform.toLowerCase().includes("mac");
let demo: Data;
type Args = Record<string, unknown>;
async function preview(op: string, args: Args) {
  if (!demo) {
    demo = sample();
    if (new URLSearchParams(location.search).has("empty")) demo.accounts = [];
  }
  const { accounts } = demo;
  const row = accounts.find((v) => v.id === args.id);
  switch (op) {
    case "state":
      return structuredClone(demo);
    case "action":
      if (!row) throw Error(t("未找到账号"));
      if (
        args.op === "restart" &&
        !args.confirmed &&
        !demo.settings.quickRestart
      )
        throw Error(t("请先保存工作并确认重启"));
      if (args.op === "switch" || args.op === "restart")
        accounts.forEach((v) => {
          if (v.service === row.service) v.active = v === row;
        });
      if (args.op === "remove")
        demo.accounts = accounts.filter((v) => v !== row);
      else {
        row.error = null;
        row.synced = seconds();
      }
      return isEnglish()
        ? ({
            switch: "Demo account switched",
            restart: "Demo selection changed. No app restarted.",
            refresh: "Demo quotas updated",
            login: "Demo sign-in complete",
            remove: "Demo account removed",
          }[String(args.op)] ?? "Done")
        : "已在演示中" +
            ({
              switch: t("切换账号"),
              restart: "模拟选择目标账号，未重启任何客户端",
              refresh: "更新额度",
              login: "模拟登录",
              remove: t("移除账号"),
            }[String(args.op)] ?? "完成操作");
    case "set_favorite":
      if (!row) throw Error(t("账号已移除"));
      row.favorite = Boolean(args.favorite);
      break;
    case "select_group":
      if (row) row.displayPool = String(args.name);
      break;
    case "edit_account":
      if (row)
        Object.assign(row, {
          alias: args.alias,
          monitor: args.monitor,
          sampleName: false,
        });
      break;
    case "settings":
      demo.settings = args.value as Data["settings"];
      break;
    case "add_account": {
      const service = args.service as Service;
      const proto = sample().accounts.find((v) => v.service === service)!;
      const from = accounts.find(
        (v) => v.id === args.reuse && v.service === "gemini",
      );
      const a: Account = {
        ...proto,
        sampleName: false,
        id: crypto.randomUUID(),
        profile: from?.profile ?? crypto.randomUUID(),
        email: from?.email ?? proto.email,
        alias: String(args.alias || t("演示账号")),
        active: !accounts.some((v) => v.service === service && v.active),
        source:
          service === "gemini" ||
          (service === "antigravity" && args.managed && !args.desktopProfile)
            ? "web"
            : args.managed
              ? "managed"
              : "system",
        synced: seconds(),
      };
      accounts.push(a);
      return a.id;
    }
    case "window_action":
      if (args.op === "show") location.search = "";
      else throw Error(t("请在桌面版操作"));
  }
}
export function usePilot() {
  const [data, setData] = useState<Data | null>(null),
    [now, setNow] = useState(seconds);
  const [toast, setToast] = useState(""),
    [error, setError] = useState("");
  const sequence = useRef(0),
    timer = useRef<number>(undefined);
  function notice(value: string) {
    setToast(value);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 3800);
  }
  async function load() {
    const n = ++sequence.current;
    try {
      const info = native
        ? await invoke<Data>("state")
        : ((await preview("state", {})) as Data);
      if (n === sequence.current) {
        setData(info);
        setError("");
        setNow(seconds());
      }
    } catch (e) {
      if (n === sequence.current) setError(String(e));
    }
  }
  async function call<T>(command: string, args: Args = {}) {
    try {
      return (
        native ? await invoke(command, args) : await preview(command, args)
      ) as T;
    } finally {
      await load();
    }
  }
  useEffect(() => {
    void load();
    const unsub = native ? listen("pilot-update", () => void load()) : null;
    const update = window.setInterval(() => setNow(seconds()), 15000);
    const fallback = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    window.addEventListener("focus", load);
    return () => {
      void unsub?.then((fn) => fn());
      clearInterval(update);
      clearInterval(fallback);
      clearTimeout(timer.current);
      window.removeEventListener("focus", load);
    };
  }, []);
  return { data, now, load, toast, notice, call, error };
}
