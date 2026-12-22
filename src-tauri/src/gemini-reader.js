(() => {
  if (window.top !== window || location.origin !== "https://gemini.google.com")
    return;
  const usage = () =>
    /^\/(?:u\/\d+\/)?(?:app\/)?usage\/?$/.test(location.pathname);
  function date(value) {
    if (typeof value === "object") value = value?.seconds;
    if (!value) return null;
    const n = Number(value);
    const stamp = Number.isFinite(n)
      ? n < 1e12
        ? n * 1000
        : n
      : Date.parse(value);
    return Number.isFinite(stamp) && stamp > 0
      ? Math.floor(stamp / 1000)
      : null;
  }
  function find(obj, key) {
    if (!obj || typeof obj !== "object") return;
    if (Object.hasOwn(obj, key)) return obj[key];
    for (const [k, v] of Object.entries(obj)) {
      if (k === "if_extra_usage_enabled") continue;
      const hit = find(v, key);
      if (hit !== undefined) return hit;
    }
  }
  let captured = {};
  function decode(text) {
    if (
      !usage() ||
      typeof text !== "string" ||
      text.length > 4000000 ||
      !text.includes("getUsageInfo")
    )
      return;
    const body = text.trim().replace(/^\)\]\}'\s*/, "");
    let chunks = [];
    try {
      chunks = [JSON.parse(body)];
    } catch {
      for (const l of body.split("\n")) {
        try {
          chunks.push(JSON.parse(l));
        } catch {}
      }
    }
    for (const root of chunks) {
      const pools = find(root, "getUsageInfo")?.pools;
      if (!Array.isArray(pools)) continue;
      for (const pool of pools) {
        const desc = JSON.stringify(pool).toUpperCase();
        const label = /FIVE_HOURLY|5_HOUR/.test(desc)
          ? "5h"
          : /WEEKLY/.test(desc)
            ? "周"
            : null;
        if (!label) continue;
        for (const key of [
          "usedFraction",
          "remainingFraction",
          "percentageUsed",
          "percentUsed",
          "percentageRemaining",
          "percentRemaining",
        ]) {
          const raw = find(pool, key);
          if (
            (typeof raw !== "number" && typeof raw !== "string") ||
            String(raw).trim() === ""
          )
            continue;
          let pct = Number(raw);
          if (key.endsWith("Fraction") || pct <= 1) pct *= 100;
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) continue;
          let reset = null;
          for (const k of [
            "windowRefreshesAt",
            "resetTime",
            "refreshesAt",
            "refillAt",
            "nextRefillTime",
          ]) {
            reset = date(find(pool, k));
            if (reset) break;
          }
          captured[label] = {
            label,
            remaining: /used/i.test(key) ? 100 - pct : pct,
            reset,
            unit: "%",
          };
          break;
        }
      }
    }
  }
  const eligible = (raw) => {
    try {
      const url = new URL(raw, location.href);
      return (
        usage() &&
        url.origin === location.origin &&
        /executeQuery|GEMINI_WEB_GRAPHQL/.test(url.pathname)
      );
    } catch {
      return false;
    }
  };
  if (usage()) {
    const fetch = window.fetch;
    window.fetch = async function (...args) {
      const res = await fetch.apply(this, args);
      try {
        if (eligible(res.url))
          res
            .clone()
            .text()
            .then(decode)
            .catch(() => {});
      } catch {}
      return res;
    };
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (...args) {
      this.addEventListener(
        "load",
        function () {
          try {
            if (eligible(this.responseURL))
              decode(
                this.responseType === "json"
                  ? JSON.stringify(this.response)
                  : this.responseText,
              );
          } catch {}
        },
        { once: true },
      );
      return send.apply(this, args);
    };
  }
  function fromText(text) {
    const lines = text
      .split(/\n/)
      .map((v) => v.trim())
      .filter(Boolean);
    const classify = (line) =>
      /5\s*(个)?(小時|小时|h(our)?s?)|当前用量|目前用量|current usage|current session/i.test(
        line,
      )
        ? "5h"
        : /每周|每週|周限|周额|weekly|7 days/i.test(line)
          ? "周"
          : null;
    const result = {};
    for (let i = 0; i < lines.length; i++) {
      const label = classify(lines[i]);
      if (!label) continue;
      for (let j = i; j < Math.min(i + 4, lines.length); j++) {
        if (j !== i && classify(lines[j])) break;
        const line = lines[j];
        if (/优惠|立省|折扣| off\b|save |upgrade/i.test(line)) break;
        const match = line.match(/(?:^|[^\d.])(\d{1,3}(?:\.\d+)?)\s*[%％]/);
        if (!match || Number(match[1]) > 100) continue;
        const context = lines.slice(i, j + 1).join(" ");
        const left = /remaining|left|可用|剩余|剩餘/i.test(context);
        const used = /已用|已使用|用掉|\bused\b|消耗/i.test(context);
        if (left === used) break;
        result[label] = {
          label,
          remaining: left ? +match[1] : 100 - Number(match[1]),
          unit: "%",
          reset: null,
        };
        break;
      }
    }
    return result;
  }
  window.__quotaPilotSummary = () => {
    let email = null;
    for (const el of document.querySelectorAll(
      'a[href*="SignOutOptions"],[aria-label*="Google"][aria-label*="@"],[data-email]',
    )) {
      const hit = [
        el.getAttribute("aria-label"),
        el.getAttribute("title"),
        el.getAttribute("data-email"),
      ]
        .join(" ")
        .match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
      if (hit) {
        email = hit[0];
        break;
      }
    }
    const limits = usage()
      ? Object.values({
          ...fromText(document.body?.innerText || ""),
          ...captured,
        })
      : [];
    const tier =
      usage() &&
      (document.body?.innerText || "").match(
        /(?:Google )?AI (Pro|Ultra|Plus)\b/i,
      );
    return {
      email,
      limits,
      usage: usage(),
      plan: tier ? "AI " + tier[1] : null,
    };
  };
})();
