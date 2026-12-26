// JustUS party controls: the button, the call window, chat and playback sync.
// The iPad and Android apps load this from the website; the Chrome extension ships a copy.
//
// A standalone vanilla script that runs inside streaming pages, so it can't import anything.

(function () {
  // The iPad app loads this on every page it opens, including JustUS itself and sign-in pages.
  // amazon.com also hosts the shop and Prime's sign-in.
  const isStreamingPage =
    /(^|\.)(primevideo|netflix|youtube)\./.test(location.hostname) ||
    (/(^|\.)amazon\./.test(location.hostname) && location.pathname.includes("/gp/video"));
  if (!isStreamingPage) return;

  window.__JUSTUS_OVERLAY_VERSION__ = "together-v1";
  if (window.__JUSTUS_PARTY_OVERLAY_LOADED__) {
    if (typeof window.__JUSTUS_ENSURE_MOUNTED__ === "function") {
      window.__JUSTUS_ENSURE_MOUNTED__();
    }
    return;
  }
  window.__JUSTUS_PARTY_OVERLAY_LOADED__ = true;

  let SUPABASE_URL = window.__JUSTUS_CONFIG__?.supabaseUrl || "";
  let SUPABASE_ANON_KEY = window.__JUSTUS_CONFIG__?.supabaseAnonKey || "";
  const API_BASE = window.__JUSTUS_CONFIG__?.appUrl || "https://just-us-web.vercel.app";

  function readSetting(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function saveSetting(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }

  // YouTube enforces Trusted Types, which rejects plain strings for innerHTML,
  // script.src and eval. Browsers without Trusted Types take the string as is.
  const trustedPolicy = (() => {
    try {
      return window.trustedTypes?.createPolicy("justus-overlay", {
        createHTML: (s) => s,
        createScript: (s) => s,
        createScriptURL: (s) => s,
      }) || null;
    } catch { return null; }
  })();

  /** Callers must escape any user-supplied text in `html` (see escapeOverlayHtml). */
  function setHtml(el, html) {
    el.innerHTML = trustedPolicy ? trustedPolicy.createHTML(html) : html;
  }

  /** Load a library. YouTube's CSP blocks outside <script> tags but allows fetch + eval. */
  async function loadScript(url) {
    try {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.onload = resolve;
        script.onerror = reject;
        script.src = trustedPolicy ? trustedPolicy.createScriptURL(url) : url;
        (document.head || document.documentElement).appendChild(script);
      });
    } catch {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
      const code = await res.text();
      (0, eval)(trustedPolicy ? trustedPolicy.createScript(code) : code);
    }
  }

  async function ensureConfigLoaded() {
    if (SUPABASE_URL && SUPABASE_ANON_KEY) return;
    try {
      const res = await fetch(`${API_BASE}/api/config`);
      if (res.ok) {
        const config = await res.json();
        if (config.supabaseUrl) SUPABASE_URL = config.supabaseUrl;
        if (config.supabaseAnonKey) SUPABASE_ANON_KEY = config.supabaseAnonKey;
      }
    } catch (e) {
      console.warn("[JustUS] Could not load dynamic config:", e);
    }
  }

  // Kept for this tab only, so a party survives page loads but not a closed tab.
  function readSession(key) {
    try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
  }
  function saveSession(key, value) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  let supabaseClient = null;
  let isSyncActionInProgress = false; // the player is moving because of someone else
  let boundVideoEl = null;

  // Load the Supabase SDK and create one shared client. Rejects when sync is unavailable.
  let supabaseLoading = null;
  function loadSupabase() {
    supabaseLoading = supabaseLoading || (async () => {
      await ensureConfigLoaded();
      if (!window.supabase?.createClient) {
        await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.min.js");
      }
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Supabase is not configured");
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
    })();
    supabaseLoading.catch(() => { supabaseLoading = null; }); // allow another try
    return supabaseLoading;
  }

  // ── Touch / mobile helpers (iPad WKWebView + YouTube gesture competition) ──
  const IS_ANDROID = !!window.__JUSTUS_NATIVE_ANDROID__;
  const IS_IOS =
    !!window.__JUSTUS_NATIVE_IOS__ ||
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const IS_TOUCH_DEVICE = IS_IOS || IS_ANDROID || navigator.maxTouchPoints > 0;

  /** One handler per tap: touchstart for fingers, click for a mouse (some laptops have both). */
  function bindOverlayTap(el, handler) {
    if (!el || !handler) return;
    let lastTap = 0;
    const run = (e) => {
      if (e) {
        try {
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        } catch (err) {}
      }
      const now = Date.now();
      if (now - lastTap < 400) return;
      lastTap = now;
      handler(e);
    };
    if (IS_TOUCH_DEVICE) el.addEventListener("touchstart", run, { passive: false, capture: true });
    el.addEventListener("click", run);
  }

