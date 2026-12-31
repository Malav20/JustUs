"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Line } from "@/call/call";
import { callVolume as loadCallVolume, callerId, setCallVolume as saveCallVolume, startCall, useMyCall } from "@/call/my-call";
import { TabWire } from "@/call/wire";
import { CallWindow } from "@/components/call/CallWindow";
import { needsFreshPage } from "@/components/fresh-page";
import { findCoat } from "@/game/animal/coats";
import { loadRealAnimals } from "@/game/animal/real/model";
import { startGame, type Game } from "@/game/engine";
import { startGallery } from "@/game/gallery";
import { Mailbox } from "@/game/net/mailbox";
import { ownedOutfits } from "@/game/rules/outfits";
import type { Marks } from "@/game/rules/progress";
import { askExtension, loadSettings, saveSettings, withEmoji, type PartySettings } from "@/lib/party";
import { AnimalPicker } from "./AnimalPicker";
import { CookPanel } from "./CookPanel";
import { DanceBar } from "./DanceBar";
import { Dock, type Tool } from "./Dock";
import { StarMap } from "./StarMap";
import { EnterScreen } from "./EnterScreen";
import { Dream, EffectBadge, Fireside } from "./Fireside";
import { HomePanel } from "./HomePanel";
import { useKeyboardRoom } from "./keyboard";
import { Hearts, Hud } from "./Hud";
import { Journal, putOn, type JournalPage } from "./Journal";
import { MovesMenu } from "./MovesMenu";
import { NoteWriter } from "./NoteWriter";
import { Popups } from "./Popups";
import { loadLook, lastParty, loadMouseLook, loadProgress, loadVolume, playAs, rememberParty, saveLook, saveMarks, saveMouseLook, saveRecords, saveVolume, whoAmI, type MyLook } from "./saved";
import { FlightBar } from "./FlightBar";
import { TouchControls } from "./TouchControls";
import { TurnPhone } from "./TurnPhone";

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
 * With ?old it is the island as it was before it was made from photos: lighter, and drawn by code.
 * For a local visual check, ?local&fresh&tour starts at the beach. F8 cycles through the other views.
 * In development, the address takes more options: ?pair=1 shows two players side by side,
 * ?time=0.9 fixes the time of day, ?day=2027-02-14 the date, ?fresh=1 forgets what was done.
 */
export default function CatGame() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [options, setOptions] = useState<URLSearchParams | null>(null);
  const [isTouch, setIsTouch] = useState(false);
  const [problem, setProblem] = useState(false);
  const isPair = Boolean(options?.has("pair"));

  useEffect(() => {
    const all = new URLSearchParams(window.location.search);
    setOptions(isDevelopment ? all : new URLSearchParams(all.has("old") ? "old=1" : ""));
  }, []);

  useEffect(() => {
    if (!options || isPair) return;
    if (needsFreshPage("cats")) return window.location.reload();
    let isGone = false;
    let stop = () => {};
    (async () => {
      playAs(options.get("as") || "");
      const touch = options.has("touch") || window.matchMedia("(pointer: coarse)").matches;
      setIsTouch(touch);
      // On a computer, the party can be known to the extension only
      const saved = loadSettings();
      const known = saved.partyId ? saved : (await askExtension()) ?? saved;
      const found = known.partyId ? known : { ...lastParty(), ...(known.name && { name: known.name }) };
      const settings = options.has("as") ? { ...found, name: options.get("as")! } : found;
      // Building the island takes a moment: let the page show that first
      await new Promise((resolve) => setTimeout(resolve, 60));
      if (isGone || !canvas.current) return;
      const isReal = !options.has("old");
      if (options.has("gallery")) {
        if (isReal) await loadRealAnimals();
        if (isGone) return;
        stop = startGallery(canvas.current, options);
        return;
      }
      const { partyId, name } = settings;
      const isFresh = options.has("fresh");
      const { marks, records } = isFresh ? { marks: new Set<string>(), records: new Map() } : loadProgress(partyId);
      if (!isFresh) rememberParty(settings);
      const look: MyLook = { ...lookFor(name, marks), ...(options.has("coat") && { coat: findCoat(options.get("coat")!).id }) };
      if (isFresh && options.has("tour") && (look.coat === "lion" || look.coat === "cheetah")) look.collar = null;
      const friend = options.get("bot");
      const day = options.get("day");
      const today = () => {
        const now = new Date();
        if (!day) return now;
        const [y, m, d] = day.split("-").map(Number);
        return new Date(y, m - 1, d, now.getHours(), now.getMinutes());
      };
      // Frames of one page share their session, so for tests each gets an ID of its own
      const id = options.has("as") ? Math.random().toString(36).slice(2, 12) : callerId();
      let mailbox: Mailbox | null = null;
      try {
        const game = await startGame(canvas.current, {
          look, id, today, marks,
          name: withEmoji(name) || "Your friend",
          person: whoAmI(),
          friend: friend ? { coat: friend, eyes: null, collar: "#3a7bd5" } : null,
          isTouch: touch,
          isPhone: touch && Math.min(window.innerWidth, window.innerHeight) < 500,
          isReal,
          isMouseLook: loadMouseLook(),
          time: options.has("time") ? Number(options.get("time")) : null,
          onSave: (all) => {
            if (!isFresh) saveMarks(partyId, all);
            mailbox?.keep();
          },
          records,
          onSaveRecords: (all) => {
            if (!isFresh) saveRecords(partyId, all);
            mailbox?.keep();
          },
          volume: loadVolume(),
        });
        if (isGone) return game.dispose();
        // What was done elsewhere and left for you, now and whenever you come back to this page
        if (partyId && !isFresh) mailbox = new Mailbox({
          partyId, person: whoAmI(), records: () => game.shared.all, marks: () => game.quests.read().marks,
          onNews: (news, done) => { game.quests.catchUp(done); game.shared.join(news); },
          onTrouble: () => game.notes.tellOfTrouble(),
        });
        const lookForNotes = () => { if (document.hidden) mailbox?.hurry(); else mailbox?.look(); };
        const hurry = () => { mailbox?.hurry(); };
        lookForNotes();
        document.addEventListener("visibilitychange", lookForNotes);
        window.addEventListener("online", lookForNotes);
        window.addEventListener("pagehide", hurry);
        stop = () => {
          document.removeEventListener("visibilitychange", lookForNotes);
          window.removeEventListener("online", lookForNotes);
          window.removeEventListener("pagehide", hurry);
          mailbox?.close();
          setRunning(null);
          game.dispose();
        };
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
      {isTouch && <TurnPhone />}
    </div>
  );
}

/** How somebody looked last, or suits their name. Only in things that are theirs by now. */
function lookFor(name: string, marks: Marks): MyLook {
  const look = loadLook(name), owned = ownedOutfits(marks);
  return { ...look, outfits: look.outfits.filter((id) => owned.has(id)) };
}

type Menu = "animal" | "moves" | "journal" | "note" | "furniture" | null;

function Screens({ running, isTouch, options }: { running: Running; isTouch: boolean; options: URLSearchParams }) {
  const { game, settings, id, today } = running;
  const { quests, input, sound } = game;
  const state = useSyncExternalStore(quests.subscribe, quests.read);
  const screen = useSyncExternalStore(game.screen.subscribe, game.screen.read);
  const mouse = useSyncExternalStore(game.mouse.state.subscribe, game.mouse.state.read);
  const [look, setLook] = useState(running.look);
  const [name, setName] = useState(settings.name);
  const [hasEntered, setHasEntered] = useState(false);
  const [wants, setWants] = useState({ isMicOn: true, isCamOn: true });
  const { call, state: talk, isOn: isCalling } = useMyCall();
  const [line, setLine] = useState<Line | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [page, setPage] = useState<JournalPage>("today");
  const [volume, setVolume] = useState(loadVolume);
  const [callVolume, setCallVolume] = useState(loadCallVolume);
  const [hasHelp, setHasHelp] = useState(true);
  const [isFlash, setIsFlash] = useState(false);
  const close = useCallback(() => setMenu(null), []);
  useKeyboardRoom();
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
      if (process.env.NODE_ENV === "development" && options.has("tour") && options.has("fresh")) return game.enter(null);
      const wire = new TabWire("paw-island", id);
      game.enter(wire);
      wire.start();
      window.addEventListener("pagehide", () => wire.close());
      return;
    }
    if (!withCall || !settings.partyId) return game.enter(null);
    const wire = startCall({ partyId: settings.partyId, name }, wants).line("paw");
    game.enter(wire);
    wire.start();
    setLine(wire);
  }, [name, settings, options, game, id, wants]);
  useEffect(() => { if (options.has("local") || options.has("in")) enter(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => line?.close(), [line]); // the call itself goes on
  useEffect(() => sound.setCalling(isCalling), [sound, isCalling]);
  const callWindow = call && talk.status !== "off" && <CallWindow call={call} />;

  // ── keys and menus ────────────────────────────────────────────────────────
  useEffect(() => { if (hasEntered) input.isPaused = menu !== null && menu !== "moves"; }, [input, menu, hasEntered]);
  // Whatever there is to click on gets the pointer
  const cook = useCallback(() => game.screen.show({ isCooking: true }), [game]);
  const needsPointer = menu !== null || state.popup !== null || screen.isCooking || screen.gazing !== null;
  useEffect(() => game.mouse.setMenu(needsPointer), [game, needsPointer]);
  const isDressing = menu === "journal" && page === "wardrobe";
  // Your animal stays in view beside or above whatever is open
  const popup = state.popup?.kind;
  useEffect(() => {
    if (popup) game.makeRoom({ place: popup === "talk" ? "above" : "beside", isFacing: popup === "reward" });
    else if (!hasEntered || menu || screen.isCooking) game.makeRoom({ place: menu === "animal" ? "above" : "beside", isFacing: menu !== "furniture" && !screen.isCooking });
    else game.makeRoom(null);
  }, [game, hasEntered, menu, popup, screen.isCooking]);
  // A click next to a panel closes it. Dragging there turns the camera
  useEffect(() => {
    if (!menu) return;
    let from: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { from = e.target instanceof HTMLCanvasElement ? { x: e.clientX, y: e.clientY } : null; };
    const onUp = (e: PointerEvent) => {
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) setMenu(null);
      from = null;
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
    };
  }, [menu]);
  const toggleMouse = useCallback(() => saveMouseLook(game.mouse.toggle()), [game]);
  useEffect(() => {
    if (!hasEntered) return;
    const timer = setTimeout(() => setHasHelp(false), 12000);
    return () => clearTimeout(timer);
  }, [hasEntered]);
  const flip = (what: Menu) => setMenu(menu === what ? null : what);
  const openJournal = (at: JournalPage) => {
    setPage(at);
    setMenu("journal");
  };
  const tools: Tool[] = [
    ...(mouse.canLook ? [{ name: "Mouse", key: "M", isOn: mouse.isLooking, use: toggleMouse }] : []),
    { name: "Animal", key: "C", isOn: menu === "animal", use: () => flip("animal") },
    { name: "Wardrobe", key: "T", isOn: isDressing, use: () => (isDressing ? close() : openJournal("wardrobe")) },
    { name: "Journal", key: "J", isOn: menu === "journal" && !isDressing, use: () => (menu === "journal" ? close() : openJournal(page === "wardrobe" ? "today" : page)) },
    { name: "Moves", key: "Q", isOn: menu === "moves", use: () => flip("moves") },
    { name: "Note", key: "N", isOn: menu === "note", use: () => flip("note") },
    { name: "Photo", key: "P", isOn: false, use: () => game.takePhoto() },
    { name: "Keys", key: "H", isOn: hasHelp, use: () => setHasHelp(!hasHelp) },
  ];
  const latestTools = useRef(tools);
  latestTools.current = tools;
  useEffect(() => {
    if (!hasEntered) return;
    const onKey = (e: KeyboardEvent) => {
      const isTyping = e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
      if (e.repeat || isTyping || e.ctrlKey || e.metaKey || quests.read().popup) return;
      const tool = latestTools.current.find(({ key }) => e.code === `Key${key}`);
      if (tool) {
        e.preventDefault(); // or the letter lands in the note
        return tool.use();
      }
      if (e.code === "KeyR") game.home.turn();
      const { isHome, placing, invite, fireside, isCooking } = game.screen.read();
      if (e.code === "KeyG" && fireside) game.screen.show({ isCooking: !isCooking });
      if (e.code === "KeyB" && isHome && !placing) setMenu((open) => (open === "furniture" ? null : "furniture"));
      if (e.code === "KeyX") {
        if (invite) game.together.answer(false);
        else if (placing) game.home.putAway();
      }
      if (e.code === "Escape") {
        setMenu(null);
        if (isCooking && !game.screen.read().cooking) game.screen.show({ isCooking: false });
      }
      // The moves let you walk on: then you want to see where you go
      if (/^(Key[WASD]|Arrow\w+|Space)$/.test(e.code)) setMenu((open) => (open === "moves" ? null : open));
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
    if (!(process.env.NODE_ENV === "development" && options.has("local") && options.has("fresh") && options.has("tour"))) saveLook(next);
    game.setLook(next);
  };
  const round = "grid h-12 min-w-[48px] place-items-center rounded-full bg-slate-900/60 text-xl text-white shadow-lg backdrop-blur-md hover:bg-slate-900/75";

  if (!hasEntered) {
    return (
      <>
      {callWindow}
      <EnterScreen
        name={name} onName={(next) => {
          setName(next);
          const suits = lookFor(next, state.marks);
          if (suits.coat === look.coat && suits.collar === look.collar) return;
          setLook(suits);
          game.setLook(suits);
        }}
        coat={look.coat} onCoat={(coat) => changeLook({ ...look, coat })} hasParty={Boolean(settings.partyId)}
        isMicOn={(isCalling ? talk : wants).isMicOn} isCamOn={(isCalling ? talk : wants).isCamOn}
        onMic={(isMicOn) => (isCalling ? call?.toggleMic() : setWants({ ...wants, isMicOn }))}
        onCam={(isCamOn) => (isCalling ? call?.toggleCamera() : setWants({ ...wants, isCamOn }))}
        onEnter={enter}
      />
      </>
    );
  }
  return (
    <>
      {/* Nothing in front of the stars: the goal is the first thing in there */}
      <div className={`contents ${screen.gazing ? "[&>*:first-child]:hidden" : ""}`}>
      <Hud state={state} screen={screen} compass={quests.compass} friendCompass={game.friendCompass} pathCompass={game.pathCompass} noteCompass={game.noteCompass} isTouch={isTouch} isAside={needsPointer} onJournal={() => openJournal("story")} onPaths={() => openJournal("us")} onAnswer={(isYes) => game.together.answer(isYes)} />
      </div>
      <div className="absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] flex gap-2 phone:top-[max(0.5rem,env(safe-area-inset-top))] phone:[zoom:0.8]">
        {isTouch && <button type="button" aria-label="Take a photo" onClick={(e) => { e.currentTarget.blur(); game.takePhoto(); }} className={round}>📸</button>}
        {isTouch && <button type="button" aria-label="Choose your animal" onClick={(e) => { e.currentTarget.blur(); setMenu(menu === "animal" ? null : "animal"); }} className={`${round} hidden sm:grid phone:hidden`}>🐾</button>}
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
      {callWindow}
      {screen.isHome && !state.popup && <HomePanel home={game.home} screen={screen} marks={state.marks} isTouch={isTouch} isOpen={menu === "furniture"} onOpen={(isOpen) => setMenu(isOpen ? "furniture" : null)} />}

      {isTouch && !needsPointer && !screen.cover && <TouchControls input={input} action={state.action} flying={screen.flying} onMoves={() => setMenu("moves")} />}
      {screen.flying && !screen.clock && !screen.cover && !state.popup && !needsPointer && <FlightBar flying={screen.flying} isTouch={isTouch} />}
      {!isTouch && !state.popup && !screen.cover && (!screen.gazing || menu) && <Dock tools={tools} />}
      {!isTouch && hasHelp && !screen.flying && !screen.fireside && !screen.dance && screen.dream === null && !needsPointer && !screen.cover && !screen.isHome && (
        <p className="pointer-events-none absolute inset-x-0 bottom-[5.6rem] text-center text-sm font-semibold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
          WASD to walk · Shift to run · Space to jump · E to use · F to speak · 1 to 6 for poses · mouse wheel to zoom{(!mouse.isWanted || mouse.isRefused) && " · drag to look"}
        </p>
      )}
      {hasHelp && mouse.canLook && mouse.isWanted && !mouse.isLooking && !mouse.isRefused && !needsPointer && !screen.fireside && !screen.dance && screen.dream === null && !screen.cover && !screen.invite && !screen.asked && (
        <p className="pointer-events-none absolute bottom-[7.2rem] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-black/45 px-3 py-1 text-sm font-medium text-white shadow-lg backdrop-blur-md">
          Click to look around
        </p>
      )}
      {menu === "moves" && (
        <MovesMenu
          input={input} species={findCoat(look.coat).species} showKeys={!isTouch} hasFriend={screen.partners.length > 0}
          onAsk={(kind) => game.together.ask(kind)} onNote={() => setMenu("note")} onPhoto={() => game.takePhoto()} onClose={close}
        />
      )}
      {menu === "animal" && (
        <div role="dialog" aria-label="Your animal" className={`absolute left-1/2 ${isTouch ? "bottom-[max(1rem,env(safe-area-inset-bottom))]" : "bottom-24"} w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 space-y-3 rounded-3xl bg-slate-900/85 p-4 text-white shadow-2xl backdrop-blur-md`}>
          <h2 className="text-lg font-bold">Who do you want to be?</h2>
          <AnimalPicker coat={look.coat} onCoat={(coat) => changeLook({ ...look, coat })} />
          <div className="flex gap-2">
            <button type="button" onClick={() => openJournal("wardrobe")} className="min-h-[48px] flex-1 rounded-full bg-white/15 text-base font-semibold hover:bg-white/25">🧣 Collars and hats</button>
            <button type="button" onClick={close} className="min-h-[48px] flex-1 rounded-full bg-amber-400 text-base font-bold text-slate-900 hover:bg-amber-300">Done</button>
          </div>
        </div>
      )}
      {menu === "note" && <NoteWriter isTouch={isTouch} onClose={close} onLeave={(kind, text) => { game.notes.leave(kind, text); close(); }} />}
      {menu === "journal" && (
        <Journal
          page={page} onPage={setPage} state={state} screen={screen} shared={game.shared} myName={myName} today={today()} look={look} onLook={changeLook} onTry={game.tryOn}
          volume={volume} onVolume={(next) => { setVolume(next); saveVolume(next); sound.setVolume(next); }}
          callVolume={isCalling ? callVolume : null} onCallVolume={(next) => { setCallVolume(next); saveCallVolume(next); }}
          isTouch={isTouch} onClose={close}
        />
      )}
      {screen.isCooking && <CookPanel meals={game.meals} screen={screen} marks={state.marks} isTouch={isTouch} onClose={() => game.screen.show({ isCooking: false })} />}
      <Dream words={screen.dream} isTouch={isTouch} />
      {screen.effect && !needsPointer && !screen.cover && screen.dream === null && <EffectBadge effect={screen.effect} isTouch={isTouch} />}
      {screen.fireside && !screen.isCooking && !needsPointer && !screen.cover && <Fireside fireside={screen.fireside} isTouch={isTouch} onCook={cook} onNext={() => game.fire.askAnother()} />}
      {screen.gazing && !menu && !state.popup && <StarMap stars={game.stars} screen={screen} isTouch={isTouch} />}
      {screen.dance && !menu && !state.popup && <DanceBar together={game.together} screen={screen} isTouch={isTouch} />}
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
