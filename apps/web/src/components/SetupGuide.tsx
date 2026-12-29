import type { ReactNode } from "react";

// A button or label, written exactly as it appears on screen
const Label = ({ children }: { children: ReactNode }) => (
  <strong className="font-semibold text-white">{children}</strong>
);

const Emoji = ({ children }: { children: string }) => <span aria-hidden="true">{children}</span>;

type StepProps = { number: number; emoji: string; title: string; children: ReactNode };

const Step = ({ number, emoji, title, children }: StepProps) => (
  <li className="flex gap-4">
    <span
      aria-hidden="true"
      className="w-8 h-8 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-200 text-sm font-bold flex items-center justify-center shrink-0"
    >
      {number}
    </span>
    <div className="min-w-0 flex-1 space-y-3 pt-1">
      <h3 className="text-base font-bold text-white">
        {title} <Emoji>{emoji}</Emoji>
      </h3>
      {children}
    </div>
  </li>
);

type DeviceRow = { emoji: string; device: string; text: ReactNode };

const DeviceSteps = ({ rows }: { rows: DeviceRow[] }) => (
  <dl className="space-y-2">
    {rows.map(({ emoji, device, text }) => (
      <div
        key={device}
        className="bg-black/30 border border-white/5 rounded-xl px-4 py-3 space-y-1 sm:space-y-0 sm:grid sm:grid-cols-[150px_1fr] sm:gap-4"
      >
        <dt className="font-semibold text-rose-200">
          <Emoji>{emoji}</Emoji> {device}
        </dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
);

const GOOD_TO_KNOW: { emoji: string; text: ReactNode }[] = [
  {
    emoji: "🍿",
    text: "Once you're both in, whoever opens a movie or the next episode takes the other along, even from the home page.",
  },
  {
    emoji: "🐆",
    text: "When Cheetah pauses for chai, the movie pauses for Mango too. Playing and jumping work the same way.",
  },
  {
    emoji: "🦁",
    text: "If Lion gets an ad, Strawberry's movie waits, and the other way round. Then you both continue from the same spot.",
  },
  {
    emoji: "🍓",
    text: (
      <>
        Can&apos;t hear each other? Press <Label>Tap to hear the call</Label> in the JustUS window.
      </>
    ),
  },
];

const cardStyle =
  "p-6 rounded-2xl bg-[#121422]/90 border border-white/10 shadow-xl backdrop-blur-md space-y-6 text-sm leading-relaxed text-slate-300";

export function SetupGuide() {
  return (
    <div className="space-y-5">
      <section id="setup" aria-labelledby="setup-title" className={`${cardStyle} scroll-mt-24`}>
        <div className="space-y-1">
          <h2 id="setup-title" className="text-xl font-extrabold text-white">
            Set Up Our Devices <Emoji>🍓🦁</Emoji>
          </h2>
          <p>
            Strawberry and Lion only do this once. Update every device on the same day, because the old and new
            versions can&apos;t join each other.
          </p>
        </div>

        <ol className="space-y-7">
          <Step number={1} emoji="✨" title="Install the new version on every device">
            <DeviceSteps
              rows={[
                {
                  emoji: "🍓",
                  device: "Laptop",
                  text: "Strawberry, download the extension above and follow the three steps below its button. Keep the unzipped folder, because Chrome needs it.",
                },
                {
                  emoji: "🦁",
                  device: "iPad or iPhone",
                  text: "Lion, download the iOS app above and install it the same way as last time.",
                },
                {
                  emoji: "🥭",
                  device: "Android",
                  text: "Mango, download the APK above and open it. If it won't install, uninstall the old JustUS first.",
                },
              ]}
            />
          </Step>

          <Step number={2} emoji="🦁" title="Lion shows our code">
            <p>
              Open the JustUS app, pick your name and tap <Label>Show a code</Label>. Tell Strawberry the six digits.
              They work for 10 minutes, and you can show a new code any time.
            </p>
          </Step>

          <Step number={3} emoji="🍓" title="Type the code on the other devices">
            <DeviceSteps
              rows={[
                {
                  emoji: "🍓",
                  device: "Laptop",
                  text: (
                    <>
                      Strawberry, click the JustUS icon in Chrome, pick your name, click <Label>Enter a code</Label> and
                      type it.
                    </>
                  ),
                },
                {
                  emoji: "🥭",
                  device: "Phone or tablet",
                  text: (
                    <>
                      Mango, open the JustUS app, pick your name, tap <Label>Enter a code</Label> and type it.
                    </>
                  ),
                },
              ]}
            />
          </Step>
        </ol>
      </section>

      <section id="movie-night" aria-labelledby="movie-night-title" className={`${cardStyle} scroll-mt-24`}>
        <h2 id="movie-night-title" className="text-xl font-extrabold text-white">
          Movie Night <Emoji>🍿</Emoji>
        </h2>

        <ol className="space-y-7">
          <Step number={1} emoji="🐆" title="Cheetah picks the movie">
            <p>
              Click the JustUS icon in Chrome, or open the app, and choose Prime Video, Netflix or YouTube. Sign in as
              usual, start the movie and tap <Label>Watch together</Label>.
            </p>
          </Step>

          <Step number={2} emoji="🦁" title="Lion joins">
            <p>
              Open the same service and tap <Label>Join</Label>. The right movie opens by itself. You can also swap:
              Lion starts and Cheetah joins.
            </p>
          </Step>

          <Step number={3} emoji="🥭" title="Say hi to your Mango">
            <p>
              The call starts by itself with cameras on and mics off. Tap the microphone to talk. The{" "}
              <Label>Movie</Label> and <Label>Call</Label> sliders change each volume on your device only.
            </p>
          </Step>
        </ol>

        <div className="pt-5 border-t border-white/10 space-y-3">
          <h3 className="font-bold text-white">Good to know</h3>
          <ul className="space-y-2">
            {GOOD_TO_KNOW.map(({ emoji, text }) => (
              <li key={emoji} className="flex gap-3">
                <Emoji>{emoji}</Emoji>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="calls-and-games" aria-labelledby="calls-and-games-title" className={`${cardStyle} scroll-mt-24`}>
        <h2 id="calls-and-games-title" className="text-xl font-extrabold text-white">
          Calls and Games <Emoji>🎮</Emoji>
        </h2>
        <p>
          Tap <Label>Video call</Label> on the JustUS home page, and your other device shows <Label>Join</Label>. Just
          talk for as long as you like. When you open a movie or a game from there, the call comes along.
        </p>
        <p>
          <Label>Paw Island</Label> and <Label>Drive</Label> run in any browser and in the apps, without the extension.
        </p>
      </section>
    </div>
  );
}
