# JustUS: watch, play and talk together

A private app for two: a video call that stays on, Prime Video, Netflix and YouTube in sync, and two 3D
games. It runs as an iPad/iPhone app, an Android app and a Chrome extension, and two or more devices can
join. The call and the games run in any browser.

## How it works for the people using it

1. **Set up once.** Tap **Show a code** on one device (under **Call Each Other** on the website, in the app, or in
   the extension's popup) and type the six digits on the others. They are then in the same private party for good.
2. **Call from the home page**, and stay on as long as you like. The call comes along into movies and games.
3. Open a movie and tap **Watch together**. Everyone else taps **Join** and is taken to the movie.
   If no call is on yet, it starts by itself there, with cameras on and mics off. Play, pause and jumps apply to
   everyone. The movie and the call have their own volume.

## How it is put together

```text
apps/web/party-overlay/modules/   the party controls: button, window, sync, call, chat
        │  npm run build:overlay
        ▼
apps/web/public/party-overlay.js ──► iPad and Android apps load it from the website
        │                            (a change is live as soon as Vercel has deployed it)
        └──────────────────────────► the Chrome extension ships a copy
                                     (a change needs a new zip)
```

- **`party-core.js`** has the rules: who picks the movie, who sets the time, who takes over.
- **`together.js`** is the party itself: who is here, joining and leaving.
- **`movie-choice.js`** makes everyone go along when somebody opens a movie or an episode. Prime has one
  address for a whole season, so the episode is read from its player.
- **`ad-wait.js`** makes everyone wait while one device has an ad. **`ads.js`** notices the ad and
  works out the time in the movie without it, because Prime counts ads in its clock.
- **Supabase Realtime** carries presence, playback events and chat. No tables are used.
- **LiveKit** carries the call. `/api/livekit/token` gives access to anyone who has the party ID.
- **The party ID** is 20 random characters, and it is the only key. Treat it like a password.
- **`/api/code`** gives a six-digit code that stands for that ID for ten minutes, to set up another
  device. The server keeps it as the metadata of an empty LiveKit room, which only it can read.
- **No tables are used in the database.** `/api/cleanup` runs daily (see `apps/web/vercel.json`) and deletes
  what versions before 2 left there. It also keeps Supabase awake, which pauses unused free projects.

## The call

There is one call, in **`apps/web/src/call/`**. The home page, both games and the party controls use it.

- **`call.ts`** is the call itself, and carries the games' messages: each game has its own line. **`my-call.ts`** is the
  website's one call. It lives outside the pages, so it goes on from the home page into a game and back.
- **Into a movie and back**, the address says how the call was, and it starts again there by itself: a call can't
  survive a change of website. The same goes for a page load. Alone, it ends after half an hour.
- **In the party controls**, the build takes the types out of these files and puts them in, so each import there has to
  stand on one line, and `call.js` only says when the call is on. This needs Node 22.13 or newer; an older one keeps the
  committed `party-overlay.js`.
- **It looks after itself.** `pictures.ts` notices within seconds when a face stands still and starts it again,
  `camera.ts` does the same for your own camera, and `call.ts` comes back with a new connection when nothing else helps.
- **Echo:** if you hear yourself, the other device's echo cancelling has failed. `echo-guard.ts` compares how loud you
  are with how loud the other side is a moment later (`echo-watch.ts`). If they match, it turns them down while you talk
  and asks their device to open its microphone anew (`microphone.ts`), which cures it.
- **To try it without LiveKit:** in development, add `?call=local`, and tabs of one browser call each other.

## Paw Island

`/cats` is a small 3D game: an island to explore together as a cat or a dog, during the same video
call. It runs in any browser and in the apps, and uses the party ID like the movies do.

- **`src/game/rules/`** has everything that can be tested without a browser: the shape of the island, the
  story, hearts and levels, and the messages between devices. These files import only each other, because
  the tests run without installing packages. Everybody gets the same island, as it is worked out from
  fixed numbers.
- **`src/game/animal/`** builds and moves the animals, **`world/`** builds the island, **`play/`** runs story,
  notes, cottage and games, **`net/`** connects the devices. **`components/cats/`** has the screens.
- **LiveKit** carries the game as well as the call. Each device moves its own animal and tells the others,
  15 times a second.
- Next to a call the game leaves a part of the graphics chip free.
- **Two paths:** in `rules/adventures.ts` each adventure has a path for Lion, one for Strawberry, and a place
  where they meet. What they do there together is in `play/reunion.ts`.
- **Progress is never replaced, only put together.** What was done is a list of marks that only grows; notes,
  furniture and special days are records where the latest change wins. Each device keeps both in the browser
  (`components/cats/saved.ts`), and joins them with the partner's whenever you meet. Photos stay in the browser.
- **A locked copy is kept online**, so every device of the party goes on where the last one stopped, and notes
  wait for whoever comes later. `net/mailbox.ts` locks it on the device with a key made from the party ID, and
  `/api/notes` keeps it in a private Supabase Storage bucket, `island-notes`, which it makes by itself. It
  needs `SUPABASE_SERVICE_ROLE_KEY`. The server can't read it. An arrow leads to unread notes.
- **To try it alone:** in development, `/cats?pair=1` shows two players side by side. More options are listed
  in `CatGame.tsx`.

## Drive

`/drive` is a car simulator for two: a Porsche 911 Turbo S and a BMW M4 Competition, in the same party and
video call as everything else. So far there is a race circuit of 3.6 km between
woods and mountains, and a city, joined by a road with a tunnel.

- **`src/drive/rules/`** has what can be tested without a browser: the cars in numbers, roads, messages, and
  where the other car is at this moment. A road is described once; its surface, its look and the ground under
  the wheels all come from that.
- **`src/drive/physics/`** runs on [Jolt](https://github.com/jrouwe/JoltPhysics.js), 120 steps a second on every device.
  `tyres.ts` shares the grip between braking and turning, `gearbox.ts` shifts, `car.ts` has the help systems.
- **`npm run test:drive`** drives both cars and compares them with the published figures. It needs the packages
  installed, so it is separate from `npm test`.
- **Two cars at speed:** each device drives its own car and reports it 20 times a second. `rules/guess.ts` works out
  where the other one is by now, and `physics/other-car.ts` makes it solid, so that both share a crash.
- **Races** (`src/drive/play/`, screens in `components/drive/`): time trials against a ghost, races over 1, 3 or 5 laps, and
  drag races over a quarter of a mile. Each device times its own car; `rules/race.ts` agrees on the start through the shared
  clock, so both see GO at the same moment. `rules/laps.ts` doesn't count laps with a shortcut or with all wheels off the road.
- **Computer drivers** (`play/bots.ts`): 1, 3 or 5 in three strengths, alone or with your friend. Each sits in a real car and
  only has wheel and pedals (`play/pilot.ts`). `rules/racing-line.ts` finds the quickest way round and how fast each place
  can be taken. One device drives them, a computer if there is one, and reports them 10 times a second. If it leaves or
  goes quiet, the other one takes over. `tests-drive/rivals.test.mjs` lets five of them race a lap.
- **Turning and drifting** (`physics/handling.ts`): the way the car goes and the angle it stands at are led together, so
  that a drift tightens a bend: steering sets the angle, gas keeps it going.
- **Best times** stay in the browser with the way that was driven (`rules/trace.ts`), and go to the other device when you
  meet, so each can race the other's ghost.
- **Drag shifts:** `rules/shift.ts` says when a shift is early, perfect or late, and what that costs. A perfect one is as good
  as the automatic gearbox; four bad ones cost about 0.8 to 1.6 seconds.
- **Grip at speed** is more than a real road car has (`FAST` in `physics/car.ts`), on purpose, so that fast bends feel alive.
  Braking, pulling away and top speed stay as published.
- **Engine sounds** are recordings of real cars from Freesound: a [Porsche 911 Carrera S](https://freesound.org/people/mrpeet/sounds/148780/)
  by mrpeet (CC BY-NC 4.0, so **not for commercial use**), a [Porsche 911](https://freesound.org/people/jerry.berumen/sounds/772802/) idling
  and revving up by jerry.berumen (CC BY 4.0), a [BMW M3](https://freesound.org/people/ikbenraar/sounds/415276/) by ikbenraar
  (CC BY 4.0) and a [BMW M4](https://freesound.org/people/Andreabarata/sounds/335345/) at idle by Andreabarata (CC0).
  `models/drive/engine-sounds.py` makes one run through all engine speeds of each, and `public/drive/engine-voice.js` plays them
  in step with the engine. The originals aren't in the repository.
- **Only on computers** (`src/drive/render/`): live reflections in paint, windows and mirrors, blur of what moves, rays of the
  sun and contact shadows. Phones and tablets draw the same place with fewer and simpler trees, people and grass.
- **Full screen** (`components/drive/fullscreen.ts`) comes with the tap on Drive. An iPhone doesn't allow it, so there
  the game offers to be added to the Home Screen.
- **The mouse** turns the view on a computer and is hidden meanwhile (`src/game/mouse-look.ts`, as on Paw Island). L or Esc
  gives it back.
- **To try it alone:** in development, `/drive?pair=1` shows two players side by side, `/drive?touch` the controls of a
  phone or tablet.
- **Cars:** "[Porsche 911 with interior](https://sketchfab.com/3d-models/porsche-911-with-interior-877b1bc1739f4a2bb65d62fd7ffd9f75)"
  by n.brizitskaya (CC BY 4.0) and "[2021 BMW M4 Competition](https://sketchfab.com/3d-models/2021-bmw-m4-competition-d3f07b471d9f4a2c9a2acf79d88a3645)"
  by Ricy (CC BY-NC 4.0, so **not for commercial use**), both changed. `models/drive/car.py` takes them apart in Blender,
  `car-pack.mjs` and `car-pictures.py` make the files in `public/drive/cars`. The originals aren't in the repository.
- **Ground and sky** are CC0 pictures from [Poly Haven](https://polyhaven.com): asphalt_track, leafy_grass, gravel_floor_02,
  concrete_floor_worn_001, marble_cliff_02, coast_sand_02 and table_mountain_1_puresky. `models/drive/pictures.py` prepares them.
- **The circuit** is one description, `rules/circuit.ts`. The road, kerbs, gravel, walls, rails, stands, signs (`rules/trackside.ts`)
  and the woods (`rules/forest.ts`) follow from it, for the picture and for the physics. `tests-drive/circuit.test.mjs`
  drives a lap with both cars and into the barriers.
- **The city** is a description too: `rules/city.ts` has the streets, blocks, crossings and the roundabout, `rules/city-fill.ts`
  puts houses, trees and street things on them, and `rules/tunnel.ts` has the way there. Its houses are made in Blender by
  `models/drive/city`: `pack.mjs sizes`, `buildings.py`, `street.py`, `pack.mjs pack`, `pictures.py`. The rooms behind the
  windows are only drawn in the glass (`world/city-look.ts`). All shops are made up. `tests-drive/city.test.mjs` drives there
  through the tunnel and round the ring road. In development, `/drive?place=city` starts in it, and `coast` and `mountain` in the north.
- **The north** is a loop of 7 km that joins the city and the circuit: a highway with a cable-stayed bridge over a bay, a
  coast road past cliffs, a lighthouse and a beach, and a mountain pass with hairpins (`rules/coast.ts`, `roadside.ts`).
  `models/drive/wild/erode.py` lets rain carve the mountain, `fit.mjs` lays the roads, and `models.py` makes the bridge,
  rocks, houses and boats in Blender. `tests-drive/north.test.mjs` drives all three roads.
- **The sea** (`world/sea.ts`) has five long waves that really move and a picture of small ones (`wild/pictures.py`). It mirrors
  the sky and the land, gets lighter where it is shallow, and breaks on the beach. `wild/shore.mjs` measures how far away
  the shore is. Whoever drives into it gets back onto the road.
- **After changing the shape of the land, roads or woods**, run `node models/drive/world/land-pack.mjs` (a test reminds you), and
  the light maps again: `map.mjs`, `map.py` for the piece of land, and `map-pictures.py`, all in `models/drive/world`.
- **Everything around the circuit is made in Blender** by the scripts in `models/drive/world`. Each says at its top how to run it.
  They go in this order:
  - trees: `leaves.py`, `sprays.py`, `sheet.py`, `trees.py`, `tree-pack.mjs`, `tree-pictures.py`
  - things at the track: `signs.py`, `props.py`, `prop-pack.mjs`, `prop-pictures.py`
  - light on the land, and grass: `map.mjs`, `map.py`, `grass.py`, `map-pictures.py`. **Run these four again after every
    change to the circuit, the city, the land or the woods**, or shadows stay where trees no longer are. `map.mjs` and `map.py`
    take the piece of land as a second number: 0 circuit, 1 city, 2 coast, 3 bay.
  - the mountains on the horizon: `mountains.py`, `mountain-picture.py`; tyre smoke: `smoke.py`, `smoke-picture.py`
  - the steering wheels for iPad and phone: `../steering.py`, `../steering-pictures.py`
- **Their photos** are CC0: pine_bark, jolcham_oak_bark_01, forrest_ground_03, concrete_wall_009, corrugated_iron_02,
  clean_asphalt, brick_wall_001, painted_plaster_wall and concrete_pavement from Poly Haven, and LeafSet005/010/016/019/026 and Foliage001/002/006 from [ambientCG](https://ambientcg.com).

## Working on it

```bash
cd apps/web
npm install
npm run dev             # website on http://localhost:3000
npm run build:overlay   # after changing party-overlay/modules
npm test                # tests of the party rules, sync and the Prime player
```

**Chrome extension:** run `npm run package:ext` in the main folder. Then open `chrome://extensions`,
turn on Developer mode, choose **Load unpacked** and pick `extension/dist`.

**Apps:** the workflows in `.github/workflows` build the IPA, the APK and the extension zip on every
push to `master`, and put them on the downloads page. Started by hand on another branch, they only
attach the file to the run.

## Settings

Put these in `apps/web/.env.local`, in Vercel, and in the GitHub repository's Actions secrets
(see `apps/web/.env.example`):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
NEXT_PUBLIC_LIVEKIT_URL=wss://your-livekit-project.livekit.cloud
LIVEKIT_API_KEY=your-livekit-api-key
LIVEKIT_API_SECRET=your-livekit-api-secret
NEXT_PUBLIC_APP_URL=https://your-app.vercel.app
```
