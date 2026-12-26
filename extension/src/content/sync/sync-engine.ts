import { createClient, RealtimeChannel } from "@supabase/supabase-js";
import { IPlayerAdapter, PlayerEventType } from "../adapters/base-adapter";
import { CONFIG } from "../../shared/constants";
import { ChatMessage, SyncPayload } from "../../shared/types";
import {
  SYNC,
  clampLatencySeconds,
  expectedRemoteTime,
  computeHeartbeatCorrection,
  computeHeartbeatPositionCorrection,
  playTargetTime,
  shouldSeek,
} from "../../shared/sync-core";
import { buildPartyNavigateUrl, isSameVideo, isVideoPageUrl } from "../../shared/room-utils";
import { setScreenWakeLock } from "./sync-wakelock";

function getSupabaseClient() {
  const url = CONFIG.SUPABASE_URL || "https://placeholder.supabase.co";
  const key = CONFIG.SUPABASE_ANON_KEY || "placeholder-anon-key";
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export class SyncEngine {
  private supabase = getSupabaseClient();
  private channel: RealtimeChannel | null = null;
  private adapter: IPlayerAdapter;
  private roomId: string;
  private userName: string;
  private isHost: boolean;

  // Handshake & Feedback loop prevention locks
  private isSyncActionInProgress = false;
  private syncLockId = 0;
  private isInitialSyncCompleted = false;
  private lastUserActionTime = 0;
  private lastHeartbeatAt = 0;
  private savedVideoUrl = ""; // last page URL written to the room by the host
  private rateNudged = false; // playing slightly fast or slow to catch up
  private stopped = false;
  private heartbeatTimer: any = null;
  private stateRequestRetryTimer: any = null;
  private presenceLeaveTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();

  // Screen Wake Lock Sentinel
  private wakeLockRef: { current: WakeLockSentinel | null } = { current: null };

  // Callbacks
  private onDriftUpdate?: (driftMs: number) => void;
  private onChatReceived?: (message: ChatMessage) => void;
  private onParticipantJoined?: (userName: string, color?: string) => void;
  private onParticipantLeft?: (userName: string) => void;
  private onParticipantCountChange?: (count: number) => void;
  private onPlaybackAction?: (action: "play" | "pause" | "seek", time: number, sender: string) => void;
  private onConnectionStateChange?: (status: "connected" | "disconnected" | "error") => void;

  private async applyScreenWakeLock(enable: boolean) {
    await setScreenWakeLock(enable, this.wakeLockRef);
  }

  constructor(
    adapter: IPlayerAdapter,
    roomId: string,
    userName: string,
    isHost = false
  ) {
    this.adapter = adapter;
    this.roomId = roomId;
    this.userName = userName;
    this.isHost = isHost;

    if (this.isHost) {
      this.isInitialSyncCompleted = true;
    }
  }

  public setCallbacks(callbacks: {
    onDriftUpdate?: (driftMs: number) => void;
    onChatReceived?: (message: ChatMessage) => void;
    onParticipantJoined?: (userName: string, color?: string) => void;
    onParticipantLeft?: (userName: string) => void;
    onParticipantCountChange?: (count: number) => void;
    onPlaybackAction?: (action: "play" | "pause" | "seek", time: number, sender: string) => void;
    onConnectionStateChange?: (status: "connected" | "disconnected" | "error") => void;
  }) {
    this.onDriftUpdate = callbacks.onDriftUpdate;
    this.onChatReceived = callbacks.onChatReceived;
    this.onParticipantJoined = callbacks.onParticipantJoined;
    this.onParticipantLeft = callbacks.onParticipantLeft;
    this.onParticipantCountChange = callbacks.onParticipantCountChange;
    this.onPlaybackAction = callbacks.onPlaybackAction;
    this.onConnectionStateChange = callbacks.onConnectionStateChange;
  }

  public async start() {
    console.log(`[JustUs SyncEngine] Initializing room: ${this.roomId} as ${this.userName} (isHost: ${this.isHost})`);

    // If joining an existing party, immediately freeze/pause local player to prevent unwanted autoplay
    if (!this.isHost) {
      await this.adapter.pause();
    }

    // 1. Initial State from Database Fallback
    try {
      const { data: roomData } = await this.supabase
        .from("rooms")
        .select("playback_time, is_playing, video_url")
        .eq("id", this.roomId)
        .single();

      if (roomData && !this.isHost) {
        console.log("[JustUs SyncEngine] Fetched room state from DB:", roomData);
        if (this.followHostTo(roomData.video_url)) return;
        if (this.isPlayerReady()) {
          await this.withSyncLock(() =>
            this.movePlayer(roomData.playback_time > 1.0 ? roomData.playback_time : null, !!roomData.is_playing)
          );
        }
      }
    } catch (err) {
      console.warn("[JustUs SyncEngine] DB state fallback check:", err);
    }

    if (this.stopped) return; // left while the room was loading

    // 2. Remove all existing channels from Supabase client registry to prevent callback collision
    try {
      const existing = this.supabase.getChannels();
      for (const ch of existing) {
        if (ch.topic.includes(this.roomId) || ch.topic.startsWith("realtime:party:") || ch.topic.startsWith("party:")) {
          this.supabase.removeChannel(ch);
        }
      }
    } catch (e) {}
    this.channel = null;

    this.channel = this.supabase.channel(`party:${this.roomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: this.userName },
      },
    });

    this.channel
      .on("broadcast", { event: "PLAY" }, ({ payload }) => this.handleRemotePlay(payload))
      .on("broadcast", { event: "PAUSE" }, ({ payload }) => this.handleRemotePause(payload))
      .on("broadcast", { event: "SEEK" }, ({ payload }) => this.handleRemoteSeek(payload))
      .on("broadcast", { event: "SYNC_HEARTBEAT" }, ({ payload }) => this.handleRemoteHeartbeat(payload))
      .on("broadcast", { event: "REQUEST_STATE" }, ({ payload }) => this.handleRequestState(payload))
      .on("broadcast", { event: "STATE_RESPONSE" }, ({ payload }) => this.handleStateResponse(payload))
      .on("broadcast", { event: "USER_JOINED" }, ({ payload }) => {
        if (payload.userName && payload.userName !== this.userName) {
          console.log(`[JustUs SyncEngine] User joined broadcast: ${payload.userName}`);
          if (this.onParticipantJoined) this.onParticipantJoined(payload.userName, payload.color);
        }
      })
      .on("broadcast", { event: "CHAT" }, ({ payload }) => {
        if (this.onChatReceived) this.onChatReceived(payload);
      })
      .on("broadcast", { event: "VIDEO_CHANGED" }, ({ payload }) => {
        this.handleVideoChanged(payload);
      })
      .on("presence", { event: "sync" }, () => {
        const state = this.channel?.presenceState() || {};
        const count = Math.max(1, Object.keys(state).length);
        console.log(`[JustUs SyncEngine] Presence count sync: ${count} users`);
        if (this.onParticipantCountChange) this.onParticipantCountChange(count);
      })
      .on("presence", { event: "join" }, ({ key, newPresences }) => {
        newPresences.forEach((p: any) => {
          if (p.userName && p.userName !== this.userName) {
            const pending = this.presenceLeaveTimers.get(p.userName);
            if (pending) {
              clearTimeout(pending);
              this.presenceLeaveTimers.delete(p.userName);
            }
            if (this.onParticipantJoined) this.onParticipantJoined(p.userName, p.color);
          }
        });
      })
      .on("presence", { event: "leave" }, ({ key, leftPresences }) => {
        leftPresences.forEach((p: any) => {
          if (!p.userName || p.userName === this.userName) return;
          const name = p.userName;
          const existing = this.presenceLeaveTimers.get(name);
          if (existing) clearTimeout(existing);
          this.presenceLeaveTimers.set(
            name,
            setTimeout(() => {
              this.presenceLeaveTimers.delete(name);
              if (this.onParticipantLeft) this.onParticipantLeft(name);
            }, 5000)
          );
        });
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          console.log("[JustUs SyncEngine] Subscribed to Supabase Realtime channel!");
          if (this.onConnectionStateChange) this.onConnectionStateChange("connected");
          
          // Track presence
          this.channel?.track({
            userName: this.userName,
            isHost: this.isHost,
            joinedAt: Date.now(),
          });

          // Broadcast Join event to room peers
          this.channel?.send({
            type: "broadcast",
            event: "USER_JOINED",
            payload: { userName: this.userName, isHost: this.isHost, sentAt: Date.now() },
          });

          this.startHeartbeatLoop();

          // If joining, request live state from Host / Active peers
          if (!this.isHost) {
            this.requestLiveStateFromPeers();
          }
        } else if (status === "CHANNEL_ERROR") {
          if (this.onConnectionStateChange) this.onConnectionStateChange("error");
        }
      });

    // Listen to local player events to broadcast to peers
    this.adapter.onStateChange((event: PlayerEventType, time: number) => {
      this.handleLocalEvent(event, time);
    });

    // Load historical chat messages directly from Supabase
    this.supabase
      .from("chat_messages")
      .select("sender, message, created_at")
      .eq("room_id", this.roomId)
      .order("created_at", { ascending: true })
      .limit(100)
      .then(({ data, error }) => {
        if (data && !error && Array.isArray(data) && data.length > 0) {
          data.forEach((m: any) => {
            const timeStr = m.created_at
              ? new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
              : "";
            if (this.onChatReceived) {
              this.onChatReceived({
                sender: m.sender,
                text: m.message,
                time: timeStr,
              });
            }
          });
        } else {
          // Fallback to Next.js API endpoint
          fetch(`${CONFIG.WEB_API_URL}/api/chat?roomId=${encodeURIComponent(this.roomId)}`)
            .then((res) => res.json())
            .then((resData) => {
              if (resData && resData.messages && Array.isArray(resData.messages)) {
                resData.messages.forEach((msg: ChatMessage) => {
                  if (this.onChatReceived) this.onChatReceived(msg);
                });
              }
            })
            .catch(() => {});
        }
      })
      .then(() => {}, () => {});
  }

  /** Guests open the host's title if they are not on it yet. Returns true when navigating away. */
  private followHostTo(videoUrl: string | undefined): boolean {
    if (!videoUrl || this.isHost || !isVideoPageUrl(videoUrl)) return false;
    if (isSameVideo(window.location.href, videoUrl)) return false;
    if (this.justFollowed(videoUrl)) return false;
    console.log(`[JustUs SyncEngine] Host is on ${videoUrl} -> Redirecting`);
    window.location.href = buildPartyNavigateUrl(videoUrl, this.roomId, this.userName);
    return true;
  }

  /** Prime can answer one title's address with another's; don't reload forever over that. */
  private justFollowed(videoUrl: string): boolean {
    const KEY = "justus_followed";
    try {
      const last = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (last?.url === videoUrl && Date.now() - last.at < 60_000) return true;
      sessionStorage.setItem(KEY, JSON.stringify({ url: videoUrl, at: Date.now() }));
    } catch {}
    return false;
  }

  private isPlayerReady(): boolean {
    return this.adapter.isReady?.() ?? true;
  }

  /** Moves the player to a position (null to stay where it is) and leaves it playing or paused. */
  private async movePlayer(time: number | null, playing: boolean): Promise<void> {
    if (this.adapter.moveTo) return this.adapter.moveTo(time, playing);
    if (!playing) await this.adapter.pause();
    if (time !== null) await this.adapter.seek(time);
    if (playing) await this.adapter.play();
  }

  private requestLiveStateFromPeers() {
    if (!this.channel || this.isInitialSyncCompleted) return;
    if (this.stateRequestRetryTimer) clearTimeout(this.stateRequestRetryTimer);

    console.log("[JustUs SyncEngine] Requesting live room state from peers...");
    this.channel.send({
      type: "broadcast",
      event: "REQUEST_STATE",
      payload: { sender: this.userName, sentAt: Date.now() },
    });

    // Retry once after 1.5s if no peer responded yet
    this.stateRequestRetryTimer = setTimeout(() => {
      if (!this.isInitialSyncCompleted && this.channel) {
        console.log("[JustUs SyncEngine] Retrying REQUEST_STATE...");
        this.channel.send({
          type: "broadcast",
          event: "REQUEST_STATE",
          payload: { sender: this.userName, sentAt: Date.now() },
        });
      }
    }, 1500);
  }

  private handleRequestState(payload: { sender: string; sentAt: number }) {
    // A peer that has not synced yet would answer with the wrong position
    if (!this.channel || !this.isInitialSyncCompleted) return;
    if (!this.isHost && !this.isPlayerReady()) return;

    console.log(`[JustUs SyncEngine] Sending current playback state to new peer ${payload.sender}`);
    this.channel.send({
      type: "broadcast",
      event: "STATE_RESPONSE",
      payload: {
        time: this.adapter.getCurrentTime(),
        isPlaying: this.adapter.isPlaying(),
        videoUrl: window.location.href,
        sentAt: Date.now(),
        sender: this.userName,
        isHost: this.isHost,
      },
    });
  }

  private handleStateResponse(payload: SyncPayload) {
    if (this.isInitialSyncCompleted) return;
    console.log(`[JustUs SyncEngine] Initial state handshake received from ${payload.sender}:`, payload);
    
    if (this.followHostTo(payload.videoUrl)) return;
    if (!this.isPlayerReady()) return; // syncs once the guest opens the movie

    this.isInitialSyncCompleted = true;
    if (this.stateRequestRetryTimer) clearTimeout(this.stateRequestRetryTimer);

    this.withSyncLock(() => {
      const latency = (Date.now() - payload.sentAt) / 1000;
      const targetTime = payload.time + (payload.isPlaying && latency > 0 && latency < 2 ? latency : 0);
      return this.movePlayer(targetTime > 1.0 ? targetTime : null, !!payload.isPlaying);
    });
  }

  private handleLocalEvent(event: PlayerEventType, time: number) {
    // A guest who opens the movie late joins at the party's position, rather than
    // pulling everyone to wherever the site resumes for them
    if (event === "loadstart") {
      if (!this.isHost) this.isInitialSyncCompleted = false;
      return;
    }

    // Prevent sending outbound events until initial sync with the room is complete
    if (!this.isInitialSyncCompleted) {
      if (event === "play" && !this.isSyncActionInProgress) this.requestLiveStateFromPeers();
      return;
    }

    if (this.isSyncActionInProgress || !this.channel) return;

    const payload: SyncPayload = {
      time,
      isPlaying: this.adapter.isPlaying(),
      sentAt: Date.now(),
      sender: this.userName,
      isHost: this.isHost,
    };

    if (event === "play") {
      console.log(`[JustUS] Local PLAY at ${time.toFixed(2)}s -> Outbound broadcast`);
      this.lastUserActionTime = Date.now();
      this.applyScreenWakeLock(true);
      this.broadcast("PLAY", payload);
      this.persistRoomState(time, true);
      if (this.onPlaybackAction) this.onPlaybackAction("play", time, this.userName);
    } else if (event === "pause") {
      console.log(`[JustUS] Local PAUSE at ${time.toFixed(2)}s -> Outbound broadcast`);
      this.lastUserActionTime = Date.now();
      this.applyScreenWakeLock(false);
      this.broadcast("PAUSE", payload);
      this.persistRoomState(time, false);
      if (this.onPlaybackAction) this.onPlaybackAction("pause", time, this.userName);
    } else if (event === "seeked") {
      if (time <= 1.0) return; // Suppress stream startup seek to 00:00
      console.log(`[JustUS] Local SEEK to ${time.toFixed(2)}s -> Outbound broadcast`);
      this.lastUserActionTime = Date.now();
      this.broadcast("SEEK", payload);
      this.persistRoomState(time, this.adapter.isPlaying());
      if (this.onPlaybackAction) this.onPlaybackAction("seek", time, this.userName);
    }
  }

  private broadcast(event: string, payload: any) {
    if (this.channel && (this.channel as any).state === "joined") {
      try {
        this.channel.send({ type: "broadcast", event, payload });
      } catch (e) {}
    }
  }

  private persistRoomState(playbackTime: number, isPlaying: boolean) {
    if (!this.isHost) return;
    // Guests open this URL when they join, so it must follow the host
    const url = window.location.href.split("#")[0];
    this.savedVideoUrl = url;
    this.supabase
      .from("rooms")
      .update({
        playback_time: playbackTime,
        is_playing: isPlaying,
        ...(isVideoPageUrl(url) ? { video_url: url } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", this.roomId)
      .then(() => {})
      .then(() => {}, () => {});
  }

  private handleRemotePlay(payload: SyncPayload) {
    const senderName = payload.sender || "Friend";
    console.log(`[JustUs] Remote PLAY received from ${senderName} at ${payload.time.toFixed(2)}s`);
    this.isInitialSyncCompleted = true;
    this.lastUserActionTime = Date.now();
    this.applyScreenWakeLock(true);
    if (this.onPlaybackAction) this.onPlaybackAction("play", payload.time, senderName);
    if (!this.isPlayerReady()) return;
    this.withSyncLock(() => {
      const targetTime = playTargetTime(payload.time, payload.sentAt, Date.now());
      const isOff = shouldSeek(this.adapter.getCurrentTime(), targetTime);
      return this.movePlayer(isOff ? targetTime : null, true);
    });
  }

  private handleRemotePause(payload: SyncPayload) {
    const senderName = payload.sender || "Friend";
    console.log(`[JustUs] Remote PAUSE received from ${senderName} at ${payload.time.toFixed(2)}s`);
    this.isInitialSyncCompleted = true;
    this.lastUserActionTime = Date.now();
    this.applyScreenWakeLock(false);
    if (this.onPlaybackAction) this.onPlaybackAction("pause", payload.time, senderName);
    if (!this.isPlayerReady()) return;
    this.withSyncLock(() => {
      const isOff = payload.time > 1.0 && Math.abs(this.adapter.getCurrentTime() - payload.time) > 0.25;
      return this.movePlayer(isOff ? payload.time : null, false);
    });
  }

  private handleRemoteSeek(payload: SyncPayload) {
    if (!payload || payload.time <= 1.0) return;
    const current = this.adapter.getCurrentTime();
    if (Math.abs(current - payload.time) < 0.35) return;

    const senderName = payload.sender || "Friend";
    console.log(`[JustUs] Remote SEEK received from ${senderName} to ${payload.time.toFixed(2)}s`);
    this.isInitialSyncCompleted = true;
    this.lastUserActionTime = Date.now();
    if (this.onPlaybackAction) this.onPlaybackAction("seek", payload.time, senderName);
    if (!this.isPlayerReady()) return;
    this.withSyncLock(async () => {
      await this.adapter.seek(payload.time);
    });
  }

  // Handlers do not filter on sender name: the channel never echoes our own events
  // (self: false), and two people may have picked the same name.
  private handleRemoteHeartbeat(payload: SyncPayload) {
    this.lastHeartbeatAt = Date.now();
    if (this.isSyncActionInProgress) return;

    // Grace window: If an explicit play/pause/seek occurred in the last 3.5s,
    // ignore passive heartbeat state to allow peers/local stream startup & buffering
    if (Date.now() - this.lastUserActionTime < SYNC.USER_ACTION_GRACE_MS) {
      return;
    }

    if (this.followHostTo(payload.videoUrl)) return;
    if (!this.isPlayerReady()) return;

    const now = Date.now();
    const latency = clampLatencySeconds(payload.sentAt, now, SYNC.HEARTBEAT_MAX_LATENCY_S);
    const expectedTime = expectedRemoteTime(payload.time, !!payload.isPlaying, latency);
    const drift = Math.abs(expectedTime - this.adapter.getCurrentTime());

    if (this.onDriftUpdate) {
      this.onDriftUpdate(Math.round(drift * 1000));
    }

    // If we haven't completed initial sync, the first heartbeat will set our state safely
    if (!this.isInitialSyncCompleted) {
      this.isInitialSyncCompleted = true;
      console.log(`[JustUS] Initial room state established: ${expectedTime.toFixed(2)}s (isPlaying: ${payload.isPlaying})`);
      this.withSyncLock(() =>
        this.movePlayer(expectedTime > SYNC.MIN_MEANINGFUL_TIME_S ? expectedTime : null, !!payload.isPlaying)
      );
      return;
    }

    // Position drift only — play/pause is driven by explicit PLAY/PAUSE events.
    const correction = computeHeartbeatPositionCorrection(
      {
        currentTime: this.adapter.getCurrentTime(),
        payloadTime: payload.time,
        isPlaying: !!payload.isPlaying,
        sentAt: payload.sentAt,
        now,
      },
      this.adapter.isPlaying()
    );

    if (correction.seekTo !== undefined) {
      const target = correction.seekTo;
      const rate = correction.playbackRate;
      this.withSyncLock(async () => {
        await this.adapter.seek(target);
        if (rate !== undefined) this.setRate(rate);
      });
    } else if (correction.playbackRate !== undefined) {
      this.setRate(correction.playbackRate);
    }
  }

  private setRate(rate: number) {
    this.adapter.setPlaybackRate(rate);
    this.rateNudged = rate !== 1.0;
  }

  private startHeartbeatLoop() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

    this.heartbeatTimer = setInterval(() => {
      // Nobody left to sync with: don't stay on the catch-up speed
      if (this.rateNudged && Date.now() - this.lastHeartbeatAt > SYNC.HEARTBEAT_INTERVAL_MS * 4) this.setRate(1.0);
      if (this.isHost && window.location.href.split("#")[0] !== this.savedVideoUrl) {
        this.persistRoomState(this.adapter.getCurrentTime(), this.adapter.isPlaying());
      }

      if (!this.channel || this.isSyncActionInProgress || !this.isInitialSyncCompleted) return;
      // With no movie open, "paused at 0" would pause everyone else
      if (this.adapter.getCurrentTime() < SYNC.MIN_MEANINGFUL_TIME_S && !this.adapter.isPlaying()) return;

      this.channel.send({
        type: "broadcast",
        event: "SYNC_HEARTBEAT",
        payload: {
          time: this.adapter.getCurrentTime(),
          isPlaying: this.adapter.isPlaying(),
          videoUrl: window.location.href,
          sentAt: Date.now(),
          sender: this.userName,
          isHost: this.isHost,
        },
      });
    }, SYNC.HEARTBEAT_INTERVAL_MS);
  }

  public sendChatMessage(text: string) {
    if (!this.channel || !text.trim()) return;

    const message: ChatMessage = {
      sender: this.userName,
      text: text.trim(),
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    this.channel.send({
      type: "broadcast",
      event: "CHAT",
      payload: message,
    });

    if (this.onChatReceived) {
      this.onChatReceived(message);
    }

    this.saveChatMessage(text.trim());
  }

  /** Saves each message once: the API is only a fallback for the direct insert. */
  private async saveChatMessage(message: string) {
    try {
      const { error } = await this.supabase.from("chat_messages").insert({
        room_id: this.roomId,
        sender: this.userName,
        message,
        created_at: new Date().toISOString(),
      });
      if (!error) return;
    } catch {}
    fetch(`${CONFIG.WEB_API_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: this.roomId, sender: this.userName, text: message }),
    }).catch(() => {});
  }

  private handleVideoChanged(payload: { videoUrl?: string; title?: string; sender?: string }) {
    this.followHostTo(payload?.videoUrl);
  }

  private async withSyncLock(action: () => Promise<void>) {
    this.isSyncActionInProgress = true;
    const lockId = ++this.syncLockId;
    try {
      await action();
    } finally {
      setTimeout(() => {
        // A newer action holds the lock until it is done too
        if (lockId === this.syncLockId) this.isSyncActionInProgress = false;
      }, SYNC.SYNC_ACTION_COOLDOWN_MS);
    }
  }

  public stop() {
    this.stopped = true;
    if (this.rateNudged) this.setRate(1.0);
    this.applyScreenWakeLock(false);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.stateRequestRetryTimer) clearTimeout(this.stateRequestRetryTimer);
    if (this.channel) {
      this.supabase.removeChannel(this.channel);
      this.channel = null;
    }
    if (this.onConnectionStateChange) this.onConnectionStateChange("disconnected");
  }
}
