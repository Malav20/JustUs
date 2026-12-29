// The sound of an iPad or iPhone. In "talk" mode, Apple plays everything else quieter, so it is only
// on while the microphone is. The app has a say in it as well: see SceneDelegate.swift.

export type SoundMode = "idle" | "listen" | "talk";

/** What the iPad app reports: the device's volume from 0 to 1, and whether it plays into somebody's ears. */
export interface AppSound {
  volume: number;
  headphones: boolean;
}

type AppWindow = Window & {
  webkit?: { messageHandlers?: Record<string, { postMessage(message: object): void } | undefined> };
  __JUSTUS_ON_AUDIO_STATE__?: (state?: Partial<AppSound>) => void;
};

export function tellApp(name: string, message: object) {
  try { (window as AppWindow).webkit?.messageHandlers?.[name]?.postMessage(message); } catch {}
}

export function listenToApp(onSound: (sound: AppSound) => void) {
  (window as AppWindow).__JUSTUS_ON_AUDIO_STATE__ = (state) => onSound({ volume: Math.max(0, Math.min(1, Number(state?.volume) || 0)), headphones: Boolean(state?.headphones) });
  tellApp("callAudio", { action: "ready" });
}

export function setPageSound(mode: SoundMode, last: SoundMode) {
  if (mode === last) return;
  if (mode === "talk") tellApp("prepareCallAudio", {});
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      session.type = mode === "talk" ? "play-and-record" : "playback";
      // "auto" keeps whatever is current, so it has to follow "playback"
      if (mode === "idle") session.type = "auto";
    }
  } catch {}
  if (last === "talk") tellApp("callAudio", { action: "release" });
}
