"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { findCoat } from "@/game/animal/coats";
import { startGame, type Game } from "@/game/engine";
import { startGallery } from "@/game/gallery";
import { Call } from "@/game/net/call";
import { TabWire } from "@/game/net/wire";
import { ownedOutfits } from "@/game/rules/outfits";
import { askExtension, loadSettings, saveSettings, withEmoji, type PartySettings } from "@/lib/party";
import { CallWindow } from "./CallWindow";
import { EnterScreen } from "./EnterScreen";
import { HomePanel } from "./HomePanel";
import { Hearts, Hud } from "./Hud";
import { Journal, putOn, type JournalPage } from "./Journal";
import { MovesMenu } from "./MovesMenu";
import { NoteWriter } from "./NoteWriter";
import { Popups } from "./Popups";
import { loadCallVolume, loadLook, loadMarks, loadRecords, loadVolume, playAs, saveCallVolume, saveLook, saveMarks, saveRecords, saveVolume, tabId, whoAmI, type MyLook } from "./saved";
import { TouchControls } from "./TouchControls";

const isDevelopment = process.env.NODE_ENV === "development";

interface Running {
  game: Game;
  look: MyLook;
  settings: PartySettings;
  id: string;
  today: () => Date;
}

/**
 * Starts the island on a canvas, and shows its screens once it runs.
 *
 * In development, the address takes options: ?pair=1 shows two players side by side,
 * ?time=0.9 fixes the time of day, ?day=2027-02-14 the date, ?fresh=1 forgets what was done.
 */
export default function CatGame() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [options, setOptions] = useState<URLSearchParams | null>(null);
  const [isTouch, setIsTouch] = useState(false);
  const [problem, setProblem] = useState(false);
  const isPair = Boolean(options?.has("pair"));

  useEffect(() => setOptions(new URLSearchParams(isDevelopment ? window.location.search : "")), []);

  useEffect(() => {
    if (!options || isPair) return;
    let isGone = false;
    let stop = () => {};
    (async () => {
      playAs(options.get("as") || "");
      const touch = options.has("touch") || window.matchMedia("(pointer: coarse)").matches;
      setIsTouch(touch);
      // On a computer, the party can be known to the extension only
      const saved = loadSettings();
      const found = saved.partyId ? saved : (await askExtension()) ?? saved;
      const settings = options.has("as") ? { ...found, name: options.get("as")! } : found;
      // Building the island takes a moment: let the page show that first
      await new Promise((resolve) => setTimeout(resolve, 60));
      if (isGone || !canvas.current) return;
      if (options.has("gallery")) {
        stop = startGallery(canvas.current, options);
        return;
      }
      const { partyId, name } = settings;
      const isFresh = options.has("fresh");
      const marks = isFresh ? new Set<string>() : loadMarks(partyId);
      const own = loadLook(name);
      const owned = ownedOutfits(marks);
      const look: MyLook = { ...own, outfits: own.outfits.filter((id) => owned.has(id)), ...(options.has("coat") && { coat: findCoat(options.get("coat")!).id }) };
      const friend = options.get("bot");
      const day = options.get("day");
      const today = () => {
        const now = new Date();
        if (!day) return now;
        const [y, m, d] = day.split("-").map(Number);
        return new Date(y, m - 1, d, now.getHours(), now.getMinutes());
      };
      // Frames of one page share their session, so for tests each gets an ID of its own
      const id = options.has("as") ? Math.random().toString(36).slice(2, 12) : tabId();
      try {
        const game = startGame(canvas.current, {
          look, id, today, marks,
          name: withEmoji(name) || "Your friend",
          person: whoAmI(),
          friend: friend ? { coat: friend, eyes: null, collar: "#3a7bd5" } : null,
          isTouch: touch,
          time: options.has("time") ? Number(options.get("time")) : null,
          onSave: (all) => { if (!isFresh) saveMarks(partyId, all); },
          records: isFresh ? new Map() : loadRecords(partyId),
          onSaveRecords: (all) => { if (!isFresh) saveRecords(partyId, all); },
          volume: loadVolume(),
        });
        stop = () => { setRunning(null); game.dispose(); };
        setRunning({ game, look, settings, id, today });
      } catch (error) {
        console.error("The island could not start:", error);
        setProblem(true);
      }
    })();
    return () => { isGone = true; stop(); };
  }, [options, isPair]);

  if (isPair) {
    const rest = new URLSearchParams(options!);
    rest.delete("pair");
    return (
      <div className="fixed inset-0 grid grid-cols-2 gap-1 bg-black">
        {["Strawberry", "Lion"].map((name) => <iframe key={name} title={name} src={`/cats?local=1&as=${name}&${rest}`} className="h-full w-full border-0" />)}
      </div>
    );
  }
  return (
    <div className="fixed inset-0 select-none overflow-hidden overscroll-none bg-[#9fd3ee]">
      <canvas ref={canvas} className="h-full w-full touch-none" />
      {!running && !options?.has("gallery") && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-xl font-bold text-white drop-shadow">
          {problem ? "This device can't show the island. Try another browser, or close some apps and reload." : "Waking up the island…"}
        </p>
      )}
      {running && <Screens running={running} isTouch={isTouch} options={options!} />}
    </div>
  );
}

type Menu = "moves" | "journal" | "note" | null;

function Screens({ running, isTouch, options }: { running: Running; isTouch: boolean; options: URLSearchParams }) {
  const { game, settings, id, today } = running;
  const { quests, input, sound } = game;
  const state = useSyncExternalStore(quests.subscribe, quests.read);
  const screen = useSyncExternalStore(game.screen.subscribe, game.screen.read);
  const [look, setLook] = useState(running.look);
  const [name, setName] = useState(settings.name);
  const [hasEntered, setHasEntered] = useState(false);
  const [wants, setWants] = useState({ isMicOn: true, isCamOn: true });
  const [call, setCall] = useState<Call | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [page, setPage] = useState<JournalPage>("today");
  const [volume, setVolume] = useState(loadVolume);
  const [callVolume, setCallVolume] = useState(loadCallVolume);
  const [hasHelp, setHasHelp] = useState(true);
  const [isFlash, setIsFlash] = useState(false);
  const close = useCallback(() => setMenu(null), []);
  const myName = withEmoji(name) || "Your friend";

  // ── going in ──────────────────────────────────────────────────────────────
  const isIn = useRef(false); // React may run effects twice
  const enter = useCallback((withCall: boolean) => {
    if (isIn.current) return;
    if (name !== settings.name && !options.has("as")) {
      // The island was started with the old name, and notes are signed with it
      saveSettings({ partyId: settings.partyId, name: name.trim() });
      window.location.reload();
      return;
    }
    isIn.current = true;
    setHasEntered(true);
    if (options.has("local")) {
      const wire = new TabWire("paw-island", id);
      game.enter(wire);
      wire.start();
      window.addEventListener("pagehide", () => wire.close());
      return;
    }
    if (!withCall || !settings.partyId) return game.enter(null);
    const line = new Call(settings.partyId, id, name.trim());
    line.setVolume(callVolume);
    game.enter(line);
    line.join(wants);
    setCall(line);
  }, [name, settings, options, game, id, wants, callVolume]);
  useEffect(() => { if (options.has("local") || options.has("in")) enter(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => call?.leave(), [call]);

  // ── keys and menus ────────────────────────────────────────────────────────
  useEffect(() => { if (hasEntered) input.isPaused = menu === "journal" || menu === "note"; }, [input, menu, hasEntered]);
  useEffect(() => {
    if (!hasEntered) return;
    const timer = setTimeout(() => setHasHelp(false), 25000);
    return () => clearTimeout(timer);
  }, [hasEntered]);
  useEffect(() => {
    if (!hasEntered) return;
    const onKey = (e: KeyboardEvent) => {
      const isTyping = e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
      if (e.repeat || isTyping || e.ctrlKey || e.metaKey || quests.read().popup) return;
      const toggle = (what: Menu) => { e.preventDefault(); setMenu((open) => (open === what ? null : what)); };
      if (e.code === "KeyQ") toggle("moves");
      if (e.code === "KeyJ") toggle("journal");
      if (e.code === "KeyN") toggle("note");
      if (e.code === "KeyP") game.takePhoto();
      if (e.code === "KeyR") game.home.turn();
      if (e.code === "Escape") setMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quests, game, hasEntered]);

  // The flash of the camera
  useEffect(() => {
    if (!screen.flashes) return;
    setIsFlash(true);
    const timer = setTimeout(() => setIsFlash(false), 180);
    return () => clearTimeout(timer);
  }, [screen.flashes]);

  const changeLook = (next: MyLook) => {
    setLook(next);
    saveLook(next);
    game.setLook(next);
  };
  const openJournal = (at: JournalPage) => {
    setPage(at);
    setMenu("journal");
  };
  const round = "grid h-12 min-w-[48px] place-items-center rounded-full bg-slate-900/60 text-xl text-white shadow-lg backdrop-blur-md hover:bg-slate-900/75";

  if (!hasEntered) {
    return (
      <EnterScreen
        name={name} onName={setName} hasParty={Boolean(settings.partyId)}
        isMicOn={wants.isMicOn} isCamOn={wants.isCamOn}
        onMic={(isMicOn) => setWants({ ...wants, isMicOn })} onCam={(isCamOn) => setWants({ ...wants, isCamOn })}
        onEnter={enter}
      />
    );
  }
  return (
    <>
      <Hud state={state} screen={screen} compass={quests.compass} friendCompass={game.friendCompass} isTouch={isTouch} onJournal={() => openJournal("story")} onAnswer={(isYes) => game.together.answer(isYes)} />
      <div className="absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] flex gap-2">
        <button type="button" aria-label="Take a photo" onClick={(e) => { e.currentTarget.blur(); game.takePhoto(); }} className={round}>📸</button>
        <button
          type="button"
          onClick={(e) => { e.currentTarget.blur(); openJournal("today"); }}
          className="flex h-12 items-center gap-3 rounded-full bg-slate-900/60 px-4 text-[15px] font-bold text-white shadow-lg backdrop-blur-md hover:bg-slate-900/75"
        >
          <Hearts state={state} />
          <span aria-hidden="true" className="text-xl">📖</span>
          <span className="sr-only">Open the journal</span>
        </button>
      </div>
      {call && <CallWindow call={call} />}
      {screen.isHome && !state.popup && <HomePanel home={game.home} screen={screen} marks={state.marks} isTouch={isTouch} />}

      {isTouch && !state.popup && !screen.cover && <TouchControls input={input} action={state.action} onMoves={() => setMenu("moves")} />}
      {!isTouch && hasHelp && !state.popup && (
        <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-sm font-semibold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
          WASD to walk · Shift to run · Space to jump · E to use · Q for moves · J for the journal · N for a note · P for a photo · drag to look
        </p>
      )}
      {menu === "moves" && (
        <MovesMenu
          input={input} species={findCoat(look.coat).species} showKeys={!isTouch} hasFriend={screen.partners.length > 0}
          onAsk={(kind) => game.together.ask(kind)} onNote={() => setMenu("note")} onPhoto={() => game.takePhoto()} onClose={close}
        />
      )}
      {menu === "note" && <NoteWriter onClose={close} onLeave={(kind, text) => { game.notes.leave(kind, text); close(); }} />}
      {menu === "journal" && (
        <Journal
          page={page} onPage={setPage} state={state} screen={screen} shared={game.shared} myName={myName} today={today()} look={look} onLook={changeLook}
          volume={volume} onVolume={(next) => { setVolume(next); saveVolume(next); sound.setVolume(next); }}
          callVolume={call ? callVolume : null} onCallVolume={(next) => { setCallVolume(next); saveCallVolume(next); call?.setVolume(next); }}
          onClose={close}
        />
      )}
      {state.popup && (
        <Popups
          key={popupKey(state.popup)} popup={state.popup} onClose={() => quests.closePopup()} onTakeDown={(note) => game.notes.takeDown(note)}
          onWear={(outfit) => changeLook({ ...look, outfits: putOn(look.outfits, outfit) })} onLine={() => sound.play("talk", 0.9 + Math.random() * 0.4)}
        />
      )}
      {isFlash && <div className="pointer-events-none absolute inset-0 bg-white/80" />}
    </>
  );
}

function popupKey(popup: NonNullable<ReturnType<Game["quests"]["read"]>["popup"]>): string {
  if (popup.kind === "talk") return `talk ${popup.lines[0]}`;
  if (popup.kind === "letter") return `letter ${popup.chapter.id}`;
  return popup.kind === "note" ? `note ${popup.id}` : `reward ${popup.outfit}`;
}
