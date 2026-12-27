  // ─── Look of the floating button, the messages and the window's controls ────
  const ICON = (paths, size = 20) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    mic: ICON('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>'),
    micOff: ICON('<path d="m2 2 20 20"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><path d="M12 19v3"/>'),
    cam: ICON('<path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2"/>'),
    camOff: ICON('<path d="m2 2 20 20"/><path d="M10.7 6H14a2 2 0 0 1 2 2v2.5l1 1L22 8v8"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/>'),
    flip: ICON('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>'),
    chat: ICON('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>'),
    end: ICON('<path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 1.72 1.84 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><path d="m22 2-20 20"/>'),
    home: ICON('<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22v-9h6v9"/>', 18),
    back: ICON('<path d="m15 18-6-6 6-6"/>', 18),
  };

  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const BASE_CSS = `
    * { box-sizing: border-box; font-family: ${FONT}; }
    [hidden] { display: none !important; }
    button { margin: 0; border: 0; padding: 0; color: inherit; background: none; font-size: 13px; font-weight: 600; cursor: pointer; touch-action: manipulation; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    button:focus-visible, input:focus-visible { outline: 2px solid #A5B4FC; outline-offset: 2px; }
    .badge { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #DC2626; color: #fff; font-size: 11px; line-height: 18px; text-align: center; font-weight: 700; }
  `;

  const FLOATING_CSS = `${BASE_CSS}
    :host { display: block; color: #F1F5F9; }
    .pill { position: absolute; right: max(16px, env(safe-area-inset-right)); bottom: calc(96px + env(safe-area-inset-bottom)); display: flex; align-items: stretch; height: 44px; border-radius: 22px; background: #12141F; border: 1px solid rgba(255,255,255,0.22); box-shadow: 0 8px 24px rgba(0,0,0,0.55); overflow: hidden; pointer-events: auto; transition: opacity 0.4s; }
    .pill.quiet { opacity: 0.3; }
    .pill button { display: flex; align-items: center; gap: 8px; padding: 0 16px; max-width: 260px; }
    .pill span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pill #pill-home { padding: 0 12px 0 14px; border-right: 1px solid rgba(255,255,255,0.16); }
    .pill.live { background: #4338CA; }
    .notice { position: absolute; top: calc(24px + env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); max-width: min(420px, 86vw); padding: 10px 16px; border-radius: 12px; background: rgba(18,20,31,0.94); border: 1px solid rgba(255,255,255,0.16); font-size: 14px; line-height: 1.4; text-align: center; overflow-wrap: anywhere; opacity: 0; transition: opacity 0.25s; }
    .notice.on { opacity: 1; }
    @media (prefers-reduced-motion: reduce) { .pill, .notice { transition: none; } }
  `;

  const CONTROLS_CSS = `${BASE_CSS}
    :host { display: block; color: #F1F5F9; }
    #main, #chat-page { padding: 10px 12px 12px; }
    .bar { display: flex; justify-content: center; gap: 8px; margin-bottom: 6px; }
    .round { position: relative; flex: none; width: 40px; height: 40px; border-radius: 20px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.14); }
    .round.off { background: rgba(255,255,255,0.05); color: #94A3B8; }
    .round.red { background: #B91C1C; }
    .round .badge { position: absolute; top: -4px; right: -4px; }
    .wide { display: block; width: 100%; height: 40px; border-radius: 10px; background: #4F46E5; margin-bottom: 8px; }
    .row { display: grid; grid-template-columns: 44px 1fr 38px; align-items: center; gap: 8px; height: 36px; font-size: 13px; }
    .row output { text-align: right; color: #CBD5E1; font-size: 12px; font-variant-numeric: tabular-nums; }
    input[type="range"] { width: 100%; height: 36px; margin: 0; accent-color: #818CF8; touch-action: pan-y; }
    input:disabled { opacity: 0.35; }
    .hint { margin: 0 0 6px; font-size: 12px; line-height: 1.4; color: #A3B0C2; }
    .foot { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 6px; }
    .foot button { height: 36px; border-radius: 10px; background: rgba(255,255,255,0.08); }
    .foot #leave { color: #FCA5A5; }
    .head { display: flex; align-items: center; height: 32px; }
    .head button { display: flex; align-items: center; gap: 2px; height: 32px; padding-right: 10px; margin-left: -4px; }
    #messages { height: 144px; overflow-y: auto; overscroll-behavior: contain; margin: 4px 0 8px; font-size: 14px; line-height: 1.4; -webkit-user-select: text; user-select: text; }
    #messages p { margin: 0 0 6px; overflow-wrap: anywhere; }
    #messages b { color: #A5B4FC; font-weight: 600; margin-right: 6px; }
    #messages .mine b { color: #CBD5E1; }
    #messages .empty { color: #A3B0C2; }
    .reactions { display: grid; grid-template-columns: repeat(5, 1fr); justify-items: center; margin-bottom: 8px; }
    .reactions button { width: 36px; height: 36px; font-size: 20px; line-height: 36px; border-radius: 10px; }
    form { display: flex; gap: 8px; margin: 0; }
    form input { flex: 1; min-width: 0; height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.2); background: #090A14; color: #F1F5F9; font-size: 16px; } /* 16px: iOS zooms in on anything smaller */
    form button { flex: none; height: 40px; padding: 0 14px; border-radius: 10px; background: #4F46E5; }
    @media (hover: hover) { button:hover { filter: brightness(1.2); } }
  `;
