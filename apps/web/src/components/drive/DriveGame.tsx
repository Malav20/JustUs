"use client";

import { Flag, Maximize, Menu as MenuIcon, MousePointer2, RotateCcw, Video } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Line } from "@/call/call";
import { callVolume as loadCallVolume, callerId, setCallVolume as saveCallVolume, startCall, useMyCall } from "@/call/my-call";
import { TabWire } from "@/call/wire";
import { CallWindow } from "@/components/call/CallWindow";
import { lastParty, playAs, rememberParty, whoAmI } from "@/components/cats/saved";
import { TurnPhone } from "@/components/cats/TurnPhone";
import { startDrive, type CarChoice, type Drive } from "@/drive/engine";
import { toPlace, type PlaceId } from "@/drive/rules/starts";
import { mayTilt } from "@/drive/input";
import { findCar } from "@/drive/rules/cars";
import { needsFreshPage } from "@/components/fresh-page";
import { askExtension, loadSettings, saveSettings, withEmoji, type PartySettings } from "@/lib/party";
import { Dashboard } from "./Dashboard";
import { Asking, EventsPanel, Results } from "./EventsPanel";
import { useFullScreen } from "./fullscreen";
import { Garage } from "./Garage";
import { Keys, Menu } from "./Menu";
import { RaceInfo, Shifter } from "./RaceInfo";
import { loadBests, loadCar, loadDriving, loadMouseLook, loadPlace, saveBests, saveCar, saveDriving, saveMouseLook, savePlace, type MySettings } from "./saved";
import { TouchControls } from "./TouchControls";
import { TrackMap } from "./TrackMap";

const isDevelopment = process.env.NODE_ENV === "development";

interface Running { drive: Drive; id: string; party: PartySettings; choice: CarChoice; place: PlaceId; settings: MySettings }

/**
 * The car game.
 *
 * In development, the address takes options: ?pair=1 shows two players side by side, ?touch the
 * controls of a phone or tablet, ?car=bmw a car, ?place=coast where (see rules/starts.ts), ?in=1 drives at once.
 */
export default function DriveGame() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [options, setOptions] = useState<URLSearchParams | null>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [isTouch, setIsTouch] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const isPair = Boolean(options?.has("pair"));

  useEffect(() => setOptions(new URLSearchParams(isDevelopment ? window.location.search : "")), []);

  useEffect(() => {
    if (!options || isPair) return;
    if (needsFreshPage("drive")) return window.location.reload();
    let isGone = false, stop = () => {};
    (async () => {
      playAs(options.get("as") || "");
      const touch = options.has("touch") || window.matchMedia("(pointer: coarse)").matches;
      setIsTouch(touch);
      // On a computer, the party can be known to the extension only
      const saved = loadSettings();
      const known = saved.partyId ? saved : (await askExtension()) ?? saved;
      const found = known.partyId ? known : { ...lastParty(), ...(known.name && { name: known.name }) };
      const party = options.has("as") ? { ...found, name: options.get("as")! } : found;
      await new Promise((done) => setTimeout(done, 60));
      if (isGone || !canvas.current) return;
      rememberParty(party);
      const id = options.has("as") ? Math.random().toString(36).slice(2, 12) : callerId();
      const mine = loadCar(party.name), choice = options.has("car") ? { ...mine, car: findCar(options.get("car")!).id } : mine;
      const settings = loadDriving(touch), place: PlaceId = options.has("place") ? toPlace(options.get("place")) : loadPlace();
      try {
        const drive = await startDrive(canvas.current, {
          id, choice, place, settings, volume: settings.volume, bests: loadBests(), onBests: saveBests, isTouch: touch, isMouseLook: loadMouseLook(),
          isPhone: touch && Math.min(window.innerWidth, window.innerHeight) < 500,
          onProgress: (share) => { if (!isGone) setProgress(share); },
        });
        if (isGone) return drive.dispose();
        stop = () => { setRunning(null); drive.dispose(); };
        setRunning({ drive, id, party, choice, place, settings });
      } catch (error) {
        console.error("The game could not start:", error);
        if (!isGone) setHasFailed(true);
      }
    })();
    return () => { isGone = true; stop(); };
  }, [options, isPair]);

  if (isPair) {
    const rest = new URLSearchParams(options!);
    rest.delete("pair");
    return (
      <div className="fixed inset-0 grid grid-cols-2 gap-1 bg-black">
        {["Strawberry", "Lion"].map((name) => <iframe key={name} title={name} src={`/drive?local=1&as=${name}&${rest}`} className="h-full w-full border-0" />)}
      </div>
    );
  }
  return (
    <div className="fixed inset-0 select-none overflow-hidden overscroll-none bg-[#0b0d12]">
      <canvas ref={canvas} className="h-full w-full touch-none" />
      {!running && (
        <div role="status" className="absolute inset-0 grid place-items-center bg-[#0b0d12] p-6 text-center text-white">
          {hasFailed ? <p className="max-w-md text-lg font-semibold">This device can&apos;t show the game. Try another browser, or close some apps and reload.</p> : (
            <div className="w-64">
              <p className="mb-3 text-lg font-semibold">Opening the garage…</p>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full origin-left bg-white transition-transform duration-300" style={{ transform: `scaleX(${progress})` }} /></div>
            </div>
          )}
        </div>
      )}
      {running && <Screens running={running} isTouch={isTouch} options={options!} />}
      {isTouch && <TurnPhone icon="🏁" game="Drive" />}
    </div>
  );
}

function Screens({ running, isTouch, options }: { running: Running; isTouch: boolean; options: URLSearchParams }) {
  const { drive, id, party } = running;
  const screen = useSyncExternalStore(drive.screen.subscribe, drive.screen.read);
  const play = useSyncExternalStore(drive.events.screen.subscribe, drive.events.screen.read);
  const mouse = useSyncExternalStore(drive.mouse.state.subscribe, drive.mouse.state.read);
  const full = useFullScreen(isTouch);
  const [name, setName] = useState(party.name);
  const [choice, setChoice] = useState(running.choice);
  const [place, setPlace] = useState(running.place);
  const [settings, setSettings] = useState(running.settings);
  const [wants, setWants] = useState({ isMicOn: true, isCamOn: true });
  const { call, state: talk, isOn: isCalling } = useMyCall();
  const [line, setLine] = useState<Line | null>(null);
  const [callVolume, setCallVolume] = useState(loadCallVolume);
  const [hasEntered, setHasEntered] = useState(false);
  const [isMenu, setIsMenu] = useState(false);
  const [isEvents, setIsEvents] = useState(false);
  const [isLargeMap, setIsLargeMap] = useState(false);
  const [hasHelp, setHasHelp] = useState(true);

  const choose = (next: CarChoice) => {
    setChoice(next);
    saveCar(next);
    drive.choose(next);
  };
  const goTo = (next: PlaceId) => {
    setPlace(next);
    savePlace(next);
    drive.goTo(next);
  };
  const change = useCallback(async (next: MySettings) => {
    // Asking has to come first: an iPad allows it only right after the tap
    const steering = next.steering === "tilt" && !drive.input.isTilting && !(await mayTilt()) ? "thumb" : next.steering;
    const settled = { ...next, steering };
    drive.input.isTilting = steering === "tilt" && isTouch;
    setSettings(settled);
    saveDriving(settled);
    drive.change(settled);
    drive.setVolume(settled.volume);
  }, [drive, isTouch]);

  // ── driving off ───────────────────────────────────────────────────────────
  const isIn = useRef(false); // React may run effects twice
  const enter = useCallback((withCall: boolean) => {
    if (isIn.current) return;
    isIn.current = true;
    full.start(); // before anything else, or the tap no longer counts
    if (settings.steering === "tilt") change(settings);
    setHasEntered(true);
    const who = { name: withEmoji(name) || "Your friend", person: whoAmI() };
    if (!options.has("as") && name.trim() && name !== party.name) saveSettings({ partyId: party.partyId, name: name.trim() });
    if (options.has("local")) {
      const wire = new TabWire("drive", id);
      drive.enter(wire, who);
      wire.start();
      window.addEventListener("pagehide", () => wire.close());
      return;
    }
    if (!withCall || !party.partyId) return drive.enter(null, who);
    const wire = startCall({ partyId: party.partyId, name }, wants).line("drive");
    drive.enter(wire, who);
    wire.start();
    setLine(wire);
  }, [full, settings, change, name, options, party, id, drive, wants]);
  useEffect(() => { if (options.has("local") || options.has("in")) enter(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => line?.close(), [line]); // the call itself goes on
  const callWindow = call && talk.status !== "off" && <CallWindow call={call} icon="🏁" />;

  const openMenu = useCallback((isOpen: boolean) => {
    setIsMenu(isOpen);
    setIsEvents(false);
    if (!isOpen) drive.input.centreTilt();
  }, [drive]);
  const openEvents = useCallback((isOpen: boolean) => {
    setIsEvents(isOpen);
    setIsMenu(false);
    if (!isOpen) drive.input.centreTilt();
  }, [drive]);
  useEffect(() => { drive.input.isPaused = !hasEntered || isMenu || isEvents; }, [drive, hasEntered, isMenu, isEvents]);
  // Something to click on needs the pointer
  const needsPointer = !hasEntered || isMenu || isEvents || play.phase === "done";
  useEffect(() => {
    drive.mouse.setMenu(needsPointer);
    if (hasEntered) drive.mouse.begin();
  }, [drive, hasEntered, needsPointer]);
  const toggleMouse = useCallback(() => saveMouseLook(drive.mouse.toggle()), [drive]);
  useEffect(() => {
    drive.onPress = (press) => {
      if (press === "fullscreen") full.toggle();
      if (!hasEntered) return;
      if (press === "menu") {
        if (isEvents) openEvents(false);
        else openMenu(!isMenu);
      }
      if (press === "events") openEvents(!isEvents);
      if (press === "map") setIsLargeMap((isLarge) => !isLarge);
      if (press === "mouse") toggleMouse();
      if (press === "yes" || press === "no") drive.events.answer(press === "yes");
    };
  }, [drive, full, hasEntered, isMenu, isEvents, openMenu, openEvents, toggleMouse]);
  // The key for the next view changes it in the game first
  useEffect(() => { setSettings((old) => (old.view === screen.view ? old : { ...old, view: screen.view })); }, [screen.view]);
  useEffect(() => { drive.change(settings); }, [drive, settings]);

  useEffect(() => {
    if (!hasEntered) return;
    const timer = setTimeout(() => setHasHelp(false), 14000);
    // A phone that is only tilted would go dark
    let lock: WakeLockSentinel | null = null;
    const stayAwake = () => { if (!document.hidden) navigator.wakeLock?.request("screen").then((got) => { lock = got; }).catch(() => {}); };
    stayAwake();
    document.addEventListener("visibilitychange", stayAwake);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", stayAwake); lock?.release().catch(() => {}); };
  }, [hasEntered]);

  if (!hasEntered) {
    return <>{callWindow}<Garage drive={drive} name={name} onName={setName} choice={choice} onChoice={choose} place={place} onPlace={goTo} hasParty={Boolean(party.partyId)} needsIcon={isTouch && !full.isPossible && !full.isApp} wants={isCalling ? talk : wants} isCalling={isCalling} onEnter={enter} onWants={(next) => {
      if (!isCalling) return setWants(next);
      if (next.isMicOn !== talk.isMicOn) call?.toggleMic();
      if (next.isCamOn !== talk.isCamOn) call?.toggleCamera();
    }} /></>;
  }
  // Safari on an iPad keeps its own × in that corner
  const isPanel = isMenu || isEvents, isDrag = play.mode === "drag" && play.phase !== "done";
  const isBesideCross = isTouch && full.isOn && !/Android/.test(navigator.userAgent);
  return (
    <>
      {!isPanel && <Dashboard drive={drive} isTouch={isTouch} />}
      {isTouch && !isPanel && <TouchControls drive={drive} settings={settings} car={choice.car} isDrag={isDrag} />}
      {!isPanel && isDrag && <Shifter drive={drive} state={play} isTouch={isTouch} />}
      {!isPanel && <RaceInfo drive={drive} state={play} />}
      {!isPanel && <TrackMap key={String(isLargeMap)} drive={drive} isTouch={isTouch} isLarge={isLargeMap} onTap={() => setIsLargeMap(!isLargeMap)} />}
      <div className={`absolute top-[max(0.75rem,env(safe-area-inset-top))] flex gap-2 ${isBesideCross ? "left-20" : "left-[max(0.75rem,env(safe-area-inset-left))]"}`}>
        <Round label="Menu" onTap={() => openMenu(true)}><MenuIcon size={22} /></Round>
        <Round label="Races" onTap={() => openEvents(true)}><Flag size={20} /></Round>
        {mouse.canLook && <Round label={mouse.isLooking ? "Show the mouse pointer (L)" : "Look around with the mouse (L)"} onTap={toggleMouse}><MousePointer2 size={20} /></Round>}
        {isTouch && <Round label="Next view" onTap={() => drive.input.onPress("camera")}><Video size={21} /></Round>}
        {isTouch && <Round label="Back to the road" onTap={() => drive.reset()}><RotateCcw size={20} /></Round>}
        {isTouch && full.isPossible && !full.isOn && !full.isApp && <Round label="Full screen" onTap={full.toggle}><Maximize size={20} /></Round>}
      </div>
      <News news={play.hint && play.hint.at > (screen.news?.at ?? 0) ? play.hint : screen.news} />
      {!isPanel && <Asking drive={drive} state={play} isTouch={isTouch} />}
      {!isPanel && play.phase === "done" && play.result && <Results drive={drive} result={play.result} friends={screen.friends} />}
      {screen.needsReset && !isPanel && (
        <button type="button" onClick={() => drive.reset()} className="absolute left-1/2 top-1/3 min-h-[52px] -translate-x-1/2 rounded-xl bg-white px-6 text-lg font-bold text-slate-950 shadow-xl">Back to the road{isTouch ? "" : " (R)"}</button>
      )}
      {mouse.canLook && mouse.isWanted && !mouse.isLooking && !mouse.isRefused && !needsPointer && (
        <p className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl bg-slate-950/70 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm">Click the picture to look around with the mouse</p>
      )}
      {hasHelp && !isTouch && !isPanel && play.mode === "free" && <div className="pointer-events-none absolute bottom-[16.5rem] left-5 rounded-2xl bg-slate-950/60 p-4 text-white backdrop-blur-sm"><Keys /></div>}
      {callWindow}
      {isEvents && <EventsPanel drive={drive} state={play} friends={screen.friends} onClose={() => openEvents(false)} />}
      {isMenu && (
        <Menu
          settings={settings} onSettings={change} choice={choice} onChoice={choose} isTouch={isTouch}
          callVolume={isCalling ? callVolume : null} onCallVolume={(volume) => { setCallVolume(volume); saveCallVolume(volume); }}
          onPlace={(next) => { goTo(next); openMenu(false); }}
          onReset={() => { drive.reset(); openMenu(false); }} onClose={() => openMenu(false)}
        />
      )}
    </>
  );
}

const Round = ({ label, onTap, children }: { label: string; onTap: () => void; children: ReactNode }) => (
  <button type="button" aria-label={label} onClick={(e) => { onTap(); e.currentTarget.blur(); }} className="grid h-12 w-12 place-items-center rounded-full bg-slate-950/50 text-white backdrop-blur-sm hover:bg-slate-950/70 phone:h-11 phone:w-11">{children}</button>
);

/** Tells for a few seconds who came or left. */
function News({ news }: { news: { text: string; at: number } | null }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!news) return;
    setShown(news.text);
    const timer = setTimeout(() => setShown(null), 5000);
    return () => clearTimeout(timer);
  }, [news]);
  return <p role="status" className={`pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 whitespace-nowrap rounded-xl bg-slate-950/70 px-5 py-2.5 text-base font-semibold text-white backdrop-blur-sm transition-opacity phone:top-12 phone:text-sm ${shown ? "opacity-100" : "opacity-0"}`}>{shown}</p>;
}
