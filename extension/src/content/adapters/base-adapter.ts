export type PlayerEventType = "play" | "pause" | "seeked" | "timeupdate" | "loadstart";

export interface IPlayerAdapter {
  init(): Promise<boolean>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(timeInSeconds: number): Promise<void>;
  /** Seek (null to stay) and play or pause as one step, for players that need care with the order. */
  moveTo?(time: number | null, playing: boolean): Promise<void>;
  /** False while the page has a player but no movie open in it. */
  isReady?(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  isPlaying(): boolean;
  onStateChange(cb: (event: PlayerEventType, time: number) => void): void;
  setPlaybackRate(rate: number): void;
  /** 0..1, and 0 while muted */
  getVolume(): number;
  setVolume(volume: number): void;
  destroy(): void;
}
