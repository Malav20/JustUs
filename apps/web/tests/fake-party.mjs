// The sync and ad-wait modules with a stand-in player. This device is "me"; "first" arrived
// before it and "last" after it.
import { load } from "./load.mjs";

export const M1 = "https://www.netflix.com/watch/111";
export const M2 = "https://www.netflix.com/watch/222";

export function makeParty() {
  const player = {
    time: 100, isPlaying: true, isOpen: true, isAd: false, rate: 1,
    moves: [], sent: [], notices: [], waiting: "", asked: 0,
    paused: false, readyState: 4, seeking: false, clocks: {},
    move(time, playing) {
      this.moves.push([time, playing]);
      if (time !== null) this.time = time;
      this.isPlaying = playing;
    },
    send(event, data) { this.sent.push({ event, ...data }); },
  };
  const sync = load(["party-core.js", "sync-math.js", "sync-handlers.js", "ad-wait.js"], `{
    handleRemotePlay, handleRemotePause, handleRemoteSeek, handleRemoteRate, handleRemoteHeartbeat, steer, handleRequestState, handleStateResponse,
    handleAdStart, handleAdEnd, checkAds, noteAd, resetAds,
    noteUserAction() { lastUserActionTime = Date.now(); },
    get isHeld() { return isHeld; }, get isMyAd() { return isMyAd; }, get isPartyPlaying() { return isPartyPlaying; },
    get isSynced() { return isSynced; }, set isSynced(v) { isSynced = v; },
    get members() { return members; }, set members(v) { members = v; },
    get isBlocked() { return isSyncActionInProgress; }, set isBlocked(v) { isSyncActionInProgress = v; },
  }`, {
    globals: { player },
    setup: `
      const myId = "me", IS_PRIME_SITE = false;
      let isSyncActionInProgress = false, isSynced = true, stateAskedAt = 0;
      let members = ["first", "me", "last"].map((id, since) => ({ id, since: since + 1, url: "${M1}", ready: true }));
      const isInParty = () => true, labelOf = (id) => id, movieUrl = () => "${M1}";
      const otherMembers = () => members.filter((m) => m.id !== myId), isSomeoneElseWatching = () => otherMembers().length > 0;
      const isWatching = () => player.isOpen, isVideoPlaying = () => player.isPlaying, findVideoElement = () => player;
      const getMovieTime = () => player.time, getCurrentVideoTime = () => player.time, isAdShowing = () => player.isAd;
      const followClock = () => {}, measureAd = () => {}, announce = () => {}, requestPartyState = () => { player.asked++; };
      const setPlaybackRate = (rate) => { player.rate = Math.round(rate * 1000) / 1000; }, setWakeLock = () => {};
      const readSetting = () => null, saveSetting = () => {};
      const isLeader = () => pickLeader(members)?.id === myId, clockOffsetOf = (id) => player.clocks[id] ?? null;
      const showNotice = (text) => player.notices.push(text), setSteadyNotice = (text) => { player.waiting = text; };
      const sendToParty = (event, data) => player.send(event, data), formatTime = (t) => String(t);
      const syncPlayerTo = (time, playing) => player.move(time, playing);
    `,
  });
  return { sync, player };
}

export const from = (id, time, isPlaying = true, url = M1) => ({ from: id, time, isPlaying, url, sentAt: Date.now() });
