import type { Metadata, Viewport } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Credits • Paw Island" };

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f172a" };

interface Credit {
  what: string;
  title: string;
  link: string;
  maker: string;
  home?: string;
}

const CC_BY = "https://creativecommons.org/licenses/by/4.0/";
const SKETCHFAB = "https://sketchfab.com";

/** Their licence, CC BY 4.0, asks for the name, a link, and what was changed. */
const NAMED: Credit[] = [
  { what: "The dogs", title: "Golden Retriever: Textured Dog", link: `${SKETCHFAB}/3d-models/golden-retriever-textured-dog-a0c58a7f52b74f24a4953cb1bc3a82ec`, maker: "itzKiiro", home: `${SKETCHFAB}/itzKiiro` },
  { what: "The cats", title: "Orange Tabby Cat: Textured Pet", link: `${SKETCHFAB}/3d-models/orange-tabby-cat-textured-pet-a71b283d016049bcaa372bbb7886436a`, maker: "itzKiiro", home: `${SKETCHFAB}/itzKiiro` },
  { what: "How the cats move, and how everyone swims", title: "Sphynx Cat, from the article The Ultimate Sphinx Cat Reference for Animal Animators", link: "https://animalanimator.com/the-ultimate-sphinx-cat-reference-for-animal-animators/", maker: "animalanimator.com", home: "https://animalanimator.com" },
  { what: "Olive trees", title: "Old olive tree", link: `${SKETCHFAB}/3d-models/old-olive-tree-6328df8a0f214143a880a72b86db2ab4`, maker: "massive-graphisme", home: `${SKETCHFAB}/massive-graphisme` },
  { what: "Cypresses", title: "Cypress tree", link: `${SKETCHFAB}/3d-models/cypress-tree-249d8cb553a8469e9d645713f8e96ed1`, maker: "ElectroNick", home: `${SKETCHFAB}/ElectroNick` },
  { what: "Sailboats", title: "Sailboat", link: `${SKETCHFAB}/3d-models/sailboat-76d0b1e24be14d2f9a524bfce3001aeb`, maker: "Sergei", home: `${SKETCHFAB}/sergeif` },
];

/** These ask for nothing, or not for this. */
const THANKED: Omit<Credit, "title">[] = [
  { what: "The sky, the ground, walls, roofs, rocks and shrubs (CC0)", link: "https://polyhaven.com", maker: "Poly Haven" },
  { what: "How the dogs move (CC0), from a sample dog based on a labrador by kenchoo (CC BY)", link: "https://afk.ai/auto-rig/quadruped", maker: "afk.ai" },
  { what: "More movements of dogs and cats (CC0)", link: "https://grab3d.com", maker: "Grab3D" },
  { what: "Wild grass and poppies, from Quixel Megascans", link: "https://www.fab.com", maker: "Epic Games, through Fab" },
];

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">{children}</a>
);

export default function CreditsPage() {
  return (
    <main className="min-h-screen bg-slate-900 px-6 py-12 text-base leading-relaxed text-slate-300">
      <div className="mx-auto max-w-2xl">
        <Link href="/cats" className="inline-flex min-h-[44px] items-center font-semibold text-white underline underline-offset-4">Back to Paw Island</Link>
        <h1 className="mt-6 text-4xl font-black tracking-tight text-white">Credits</h1>
        <p className="mt-3">Paw Island is built with the work of these makers. Thank you!</p>

        <h2 className="mt-10 text-xl font-bold text-white">Models and movements</h2>
        <p className="mt-2">
          Shared under the <Out href={CC_BY}>Creative Commons Attribution 4.0 licence</Out>. For the game they were made lighter, given bones or new colours, or taken apart.
        </p>
        <ul className="mt-4 divide-y divide-white/10">
          {NAMED.map(({ what, title, link, maker, home }) => (
            <li key={link} className="py-4">
              <p className="font-bold text-white">{what}</p>
              <p>“<Out href={link}>{title}</Out>” by {home ? <Out href={home}>{maker}</Out> : maker}</p>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-xl font-bold text-white">Also with thanks to</h2>
        <ul className="mt-4 divide-y divide-white/10">
          {THANKED.map(({ what, link, maker }) => (
            <li key={link} className="py-4">
              <p className="font-bold text-white"><Out href={link}>{maker}</Out></p>
              <p>{what}</p>
            </li>
          ))}
        </ul>
        <p className="mt-10">Drawn with <Out href="https://threejs.org">three.js</Out>. Things roll and tumble with <Out href="https://rapier.rs">Rapier</Out>.</p>
      </div>
    </main>
  );
}
