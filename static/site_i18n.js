"use strict";
(function () {
  const STORAGE_KEY = "evogym_site_lang";
  const PAGE_TITLES = {
    pvp: {
      zh: "清华大学 · 具身智能 · EvoGym Sumo PvP 天梯竞技场（试点）",
      en: "Tsinghua · Embodied Intelligence · EvoGym Sumo PvP Arena (Pilot)",
    },
    spring2026: {
      zh: "清华大学 · 具身智能 · 2026 春 Walker-v0 榜单（上学年）",
      en: "Tsinghua · Embodied Intelligence · Spring 2026 Walker-v0 Leaderboard",
    },
  };

  const listeners = [];

  function normalizeLang(raw) {
    if (!raw) return null;
    const v = String(raw).trim().toLowerCase();
    if (v === "en" || v.indexOf("en-") === 0 || v.indexOf("en_") === 0) return "en";
    if (v === "zh" || v.indexOf("zh-") === 0 || v.indexOf("zh_") === 0) return "zh";
    return null;
  }

  function safeGetStorage() {
    try {
      return normalizeLang(window.localStorage.getItem(STORAGE_KEY));
    } catch (_) {
      return null;
    }
  }

  function safeSetStorage(lang) {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch (_) {
      // Ignore storage errors in restricted contexts
    }
  }

  function detectInitialLang() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      const fromUrl = normalizeLang(params.get("lang"));
      if (fromUrl) {
        safeSetStorage(fromUrl);
        return fromUrl;
      }
    } catch (_) {
      // Ignore URL parse errors
    }
    const stored = safeGetStorage();
    return stored || "zh";
  }

  let currentLang = detectInitialLang();

  function applyHtmlLang(lang) {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  }

  function applyPageTitle(lang) {
    const meta = document.querySelector('meta[name="i18n-page"]');
    const pageKey = meta ? meta.getAttribute("content") : null;
    if (pageKey && PAGE_TITLES[pageKey]) {
      document.title = PAGE_TITLES[pageKey][lang] || PAGE_TITLES[pageKey].zh;
    }
  }

  function syncUrl(lang) {
    try {
      const url = new URL(window.location.href);
      if (lang === "en") {
        url.searchParams.set("lang", "en");
      } else {
        url.searchParams.delete("lang");
      }
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch (_) {
      // Ignore history API errors
    }
  }

  function syncNavLinks(lang) {
    const links = document.querySelectorAll("a[data-base-href]");
    links.forEach(function (a) {
      const base = a.getAttribute("data-base-href");
      if (!base) return;
      a.setAttribute("href", lang === "en" ? (base + "?lang=en") : base);
    });
  }

  function syncAriaAndToggle(lang) {
    const ariaNodes = document.querySelectorAll("[data-aria-zh][data-aria-en]");
    ariaNodes.forEach(function (node) {
      node.setAttribute("aria-label", lang === "en" ? node.getAttribute("data-aria-en") : node.getAttribute("data-aria-zh"));
    });
    const toggle = document.getElementById("site-lang-toggle");
    if (toggle) {
      toggle.setAttribute("aria-label", lang === "en" ? "Switch to Chinese" : "切换为英文");
      toggle.setAttribute("title", lang === "en" ? "Switch to Chinese (中文)" : "Switch to English (EN)");
      const opts = toggle.querySelectorAll("[data-lang-opt]");
      opts.forEach(function (opt) {
        opt.classList.toggle("active", opt.getAttribute("data-lang-opt") === lang);
      });
    }
  }

  function setLang(nextLang, opts) {
    const norm = normalizeLang(nextLang) || "zh";
    const o = opts || {};
    currentLang = norm;
    safeSetStorage(norm);
    applyHtmlLang(norm);
    applyPageTitle(norm);
    if (o.syncUrl !== false) syncUrl(norm);
    syncNavLinks(norm);
    syncAriaAndToggle(norm);
    for (let i = 0; i < listeners.length; i++) {
      try {
        listeners[i](norm);
      } catch (_) {
        // Isolate subscriber errors
      }
    }
  }

  function toggleLang() {
    setLang(currentLang === "en" ? "zh" : "en", { syncUrl: true });
  }

  // Apply synchronously in <head> before body renders to eliminate FOUC
  applyHtmlLang(currentLang);

  document.addEventListener("DOMContentLoaded", function () {
    applyHtmlLang(currentLang);
    applyPageTitle(currentLang);
    syncNavLinks(currentLang);
    syncAriaAndToggle(currentLang);

    const toggle = document.getElementById("site-lang-toggle");
    if (toggle) {
      toggle.addEventListener("click", toggleLang);
    }
  });

  window.SiteI18n = {
    getLang: function () {
      return currentLang;
    },
    isEn: function () {
      return currentLang === "en";
    },
    pick: function (zh, en) {
      return currentLang === "en" ? en : zh;
    },
    setLang: setLang,
    toggleLang: toggleLang,
    onChange: function (fn) {
      if (typeof fn === "function") listeners.push(fn);
    },
  };
})();
