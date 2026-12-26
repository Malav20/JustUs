  // ─── Volume sliders (shown in the drawer and inside the call window) ───────
  // Each panel has its own shadow root so streaming-site CSS cannot restyle it.

  const VOLUME_PANEL_CSS = `
    :host { display: block; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .row { display: grid; grid-template-columns: 38px 1fr 36px; align-items: center; gap: 8px; height: 32px; font-size: 11px; font-weight: 600; color: #F1F5F9; }
    .row output { text-align: right; color: #CBD5E1; font-variant-numeric: tabular-nums; }
    input[type="range"] { width: 100%; height: 32px; margin: 0; accent-color: #818CF8; touch-action: pan-y; }
    input:disabled { opacity: 0.35; }
    .switch { display: flex; align-items: center; gap: 8px; min-height: 28px; font-size: 11px; color: #F1F5F9; }
    .switch input { width: 16px; height: 16px; margin: 0; flex: none; accent-color: #818CF8; }
    .hint { margin: 2px 0 0; font-size: 10px; line-height: 1.35; color: #94A3B8; }
    [hidden] { display: none !important; }
  `;

  let volumePanels = [];

  function createVolumePanel() {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    setHtml(root, `
      <style>${VOLUME_PANEL_CSS}</style>
      <label class="row"><span>Video</span><input type="range" id="video" min="0" max="100" aria-label="Video volume"><output id="video-value"></output></label>
      <label class="row"><span>Call</span><input type="range" id="call" min="0" max="100" aria-label="Call volume"><output id="call-value"></output></label>
      <p class="hint" id="locked-hint" hidden>Use the volume buttons for the video. Update the app to get this slider.</p>
      <div id="full-volume" hidden>
        <label class="switch"><input type="checkbox" id="full-volume-input"><span>Full video volume while I talk</span></label>
        <p class="hint">Turns off echo cancelling. Best with headphones.</p>
      </div>
    `);
    const get = (id) => root.getElementById(id);

    get("video").addEventListener("input", (e) => setVideoVolume(e.target.value / 100));
    get("call").addEventListener("input", (e) => setCallVolume(e.target.value / 100));
    get("full-volume-input").addEventListener("change", (e) => setFullVideoVolume(e.target.checked));

    // Keep drags and arrow keys away from the call window and the site's player.
    ["touchstart", "touchmove", "touchend", "pointerdown", "mousedown", "click", "keydown", "keyup"].forEach((type) =>
      host.addEventListener(type, (e) => e.stopPropagation())
    );

    const paint = () => {
      const video = Math.round(getVideoVolume() * 100);
      const call = Math.round(getCallVolume() * 100);
      const canSetVideo = canSetVideoVolume();
      get("video").value = video;
      get("video").disabled = !canSetVideo;
      get("video-value").textContent = canSetVideo ? `${video}%` : "–";
      get("call").value = call;
      get("call-value").textContent = `${call}%`;
      get("locked-hint").hidden = canSetVideo;
      get("full-volume").hidden = !IS_IOS;
      get("full-volume-input").checked = !wantsEchoCancelling();
    };
    volumePanels = volumePanels.filter((p) => p.host.isConnected);
    volumePanels.push({ host, paint });
    paint();
    return host;
  }

  function refreshVolumePanels() {
    volumePanels.forEach((p) => p.paint());
  }
