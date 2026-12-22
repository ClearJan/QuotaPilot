(() => {
  if (
    window.top !== window ||
    location.origin !== "https://antigravity.google.com"
  )
    return;
  const settings =
    /^(?:(?:open )?settings|(?:打开)?设置)(?:\s*(?:⌘|ctrl\s*\+?)?\s*,)?$/i;
  const usage =
    /^(?:usage|models(?:\s*(?:&|and)\s*usage)?|用量|使用情况|模型(?:和用量|与用量|与使用情况)?)$/i;
  const account = /^(?:account|账号|帐户|账户)$/i;
  const mail = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;
  const windows =
    /(?:\b5[\s–-]*(?:h|hours?|hrs?)\b|5\s*小时|weekly|\bweek\b|7[\s-]*days?|每周|周(?:限额|配额|用量|期)|本周)/gi;
  const model =
    /^(?:gemini|claude|gpt|openai|third[- ]party|google models|other models|第三方|其他模型|antigravity|flash\b|pro\b)/i;
  const used = /\b(?:used|consumed|spent)\b|已用|已使用|已消耗/i;
  const left = /\b(?:remaining|left|available)\b|剩余|可用/i;
  function reset(text) {
    const match = text.match(
      /(?:resets?|refresh(?:es)?|refills?)\s+in\s+([^%\n]+)|([\d.天周小时分钟秒后\s]+)后(?:重置|刷新)/i,
    );
    if (!match) return null;
    let seconds = 0;
    for (const [, n, u] of (match[1] || match[2]).matchAll(
      /(\d+)\s*(days?|hours?|hrs?|minutes?|mins?|seconds?|[dhms]|天|小时|分钟|秒)/gi,
    )) {
      const scale = /^d|天/i.test(u)
        ? 86400
        : /^h|小时/i.test(u)
          ? 3600
          : /^m|分钟/i.test(u)
            ? 60
            : 1;
      seconds += Number(n) * scale;
    }
    return seconds > 0 && seconds <= 31 * 86400
      ? Math.floor(Date.now() / 1000) + seconds
      : null;
  }
  function parse(text) {
    if (!text || text.length > 32000) return [];
    const groups = new Map();
    let name = "Antigravity",
      label = null,
      parts = [];
    function flush() {
      if (!label) return;
      const chunk = parts.join(" ");
      const values = [
        ...chunk.matchAll(/(?:^|[^\d.+-])(\d{1,3}(?:\.\d+)?)\s*[%％]/g),
      ];
      if (values.length !== 1) return;
      const n = Number(values[0][1]);
      // A bare percent is ambiguous. Never infer its direction from the bar width.
      if (n > 100 || used.test(chunk) === left.test(chunk)) return;
      if (!groups.has(name)) groups.set(name, new Map());
      const row = groups.get(name);
      row.set(
        label,
        row.has(label)
          ? null
          : {
              label,
              remaining: used.test(chunk) ? 100 - n : n,
              unit: "%",
              reset: reset(chunk),
            },
      );
    }
    for (const line of text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      if (
        model.test(line) &&
        line.length <= 64 &&
        !/[%％@]/.test(line) &&
        !line.match(windows)
      ) {
        flush();
        name = line;
        label = null;
        parts = [];
        continue;
      }
      if (
        /(?:overage|extra usage|billing|credit|discount|extra spend|context window|余额|账单|积分|超额|上下文|折扣)/i.test(
          line,
        )
      ) {
        flush();
        label = null;
        parts = [];
        continue;
      }
      const found = [...line.matchAll(windows)];
      if (found.length > 1) {
        flush();
        label = null;
        parts = [];
        continue;
      }
      if (
        found.length &&
        !/^(?:resets?|refresh|refill)|后(?:重置|刷新)/i.test(line)
      ) {
        flush();
        label = found[0][0].startsWith("5") ? "5h" : "周";
        parts = [line];
      } else if (label && parts.length < 7) parts.push(line);
    }
    flush();
    return [...groups]
      .map(([name, row]) => ({
        name,
        limits: [...row.values()].filter(Boolean),
      }))
      .filter((p) => p.limits.length);
  }
  const all = (root, sel) =>
    [...root.querySelectorAll(sel)].filter(
      (el) =>
        el.getClientRects().length &&
        !el.closest(
          'article,[role="log"],[contenteditable="true"],[data-message-id],pre,code',
        ),
    );
  const caption = (el) =>
    (
      el.getAttribute("aria-label") ||
      el.getAttribute("title") ||
      el.innerText ||
      ""
    ).trim();
  const buttons = (root) =>
    all(
      root,
      'button,[role="button"],[role="tab"],[role="menuitem"],nav a,aside a,[role="navigation"] a',
    );
  const selected = (el) =>
    el &&
    (el.getAttribute("aria-selected") === "true" ||
      el.getAttribute("aria-current") === "page" ||
      el.getAttribute("data-state") === "active");
  let remembered = null,
    last = "",
    attempts = 0;
  function navigate(btn, step) {
    if (!btn || last === step || ++attempts > 5 || selected(btn)) return;
    last = step;
    btn.click();
  }
  function read(allowNavigation) {
    const controls = buttons(document);
    const control = (regex) => controls.find((e) => regex.test(caption(e)));
    const accountTab = control(account);
    const usageTab = control(usage);
    const visible = all(
      document,
      '[role="dialog"],[role="tabpanel"],dialog[open],section[aria-label],main,[role="main"],[data-testid*="settings" i],[class*="settings" i]',
    );
    const panel = visible.reverse().find((el) => {
      const title = all(el, 'h1,h2,h3,[role="heading"]').some(
        (e) =>
          settings.test(caption(e)) ||
          usage.test(caption(e)) ||
          account.test(caption(e)),
      );
      const scoped =
        el.matches(
          '[role="dialog"],[role="tabpanel"],dialog,[data-testid*="settings" i],[class*="settings" i]',
        ) || /\/settings(?:\/|$)/.test(location.pathname);
      return (
        (scoped || (accountTab && usageTab)) &&
        (title || selected(usageTab) || selected(accountTab)) &&
        !el.querySelector(
          '[role="log"],[data-message-id],[contenteditable="true"]',
        ) &&
        /@|[%％]/.test(el.innerText || "")
      );
    });
    const ids = new Set();
    for (const el of all(
      document,
      '[aria-label*="Google Account" i],[aria-label*="Google 账号"],[aria-label*="Google 帐号"],[data-testid*="account-menu"],[aria-label*="@"],[title*="@"],nav button,aside button,header button,[role="navigation"] button',
    )) {
      if (
        !el.closest('aside,header,nav,[role="navigation"],[role="banner"]') &&
        !/Google Account|Google 账号|Google 帐号/i.test(caption(el))
      )
        continue;
      const hint = caption(el);
      if (hint.length < 260)
        for (const addr of hint.match(mail) || []) ids.add(addr.toLowerCase());
    }
    const panelText = panel?.innerText || "";
    if (
      panel &&
      (selected(accountTab) ||
        panelText.split("\n").some((l) => account.test(l.trim())))
    ) {
      for (const addr of panelText.match(mail) || [])
        ids.add(addr.toLowerCase());
    }
    if (
      ids.size > 1 ||
      (allowNavigation && remembered && ids.size === 1 && !ids.has(remembered))
    ) {
      remembered = null;
      return { email: null, pools: [], ambiguous: true };
    }
    const current = [...ids][0] || null;
    // Cache only while navigating between sections of the same settings page.
    if (allowNavigation && current) remembered = current;
    const email = current || (allowNavigation ? remembered : null);
    const onUsage =
      selected(usageTab) ||
      panelText.split("\n").some((l) => usage.test(l.trim()));
    const pools = allowNavigation && panel && onUsage ? parse(panelText) : [];
    if (allowNavigation && (!email || !pools.length)) {
      if (!usageTab && !accountTab) navigate(control(settings), "settings");
      else if (!email && accountTab) navigate(accountTab, "account");
      else if (email && usageTab) navigate(usageTab, "usage");
    }
    return { email, pools };
  }
  Object.defineProperty(window, "__quotaPilotAG", {
    value: read,
    configurable: true,
  });
})();
