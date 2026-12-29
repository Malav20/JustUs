// Whose work is in the game. The licences of the car models and the engine recordings ask for this.

const CARS = [
  { name: "Porsche 911 with interior", by: "n.brizitskaya", at: "https://sketchfab.com/3d-models/porsche-911-with-interior-877b1bc1739f4a2bb65d62fd7ffd9f75", licence: "CC BY 4.0", terms: "https://creativecommons.org/licenses/by/4.0/" },
  { name: "2021 BMW M4 Competition", by: "Ricy", at: "https://sketchfab.com/3d-models/2021-bmw-m4-competition-d3f07b471d9f4a2c9a2acf79d88a3645", licence: "CC BY-NC 4.0", terms: "https://creativecommons.org/licenses/by-nc/4.0/" },
];
const SOUNDS = [
  { name: "porsche 911 carrera s autobahn", by: "mrpeet", at: "https://freesound.org/people/mrpeet/sounds/148780/", licence: "CC BY-NC 4.0", terms: "https://creativecommons.org/licenses/by-nc/4.0/" },
  { name: "vehicle car porsche 911 revving engine motor boxer", by: "jerry.berumen", at: "https://freesound.org/people/jerry.berumen/sounds/772802/", licence: "CC BY 4.0", terms: "https://creativecommons.org/licenses/by/4.0/" },
  { name: "BMWM3_01", by: "ikbenraar", at: "https://freesound.org/people/ikbenraar/sounds/415276/", licence: "CC BY 4.0", terms: "https://creativecommons.org/licenses/by/4.0/" },
  { name: "Audio M4", by: "Andreabarata", at: "https://freesound.org/people/Andreabarata/sounds/335345/", licence: "CC0", terms: "https://creativecommons.org/publicdomain/zero/1.0/" },
];
const link = "underline underline-offset-2 hover:text-white";

export const Credits = () => (
  <details className="text-sm text-slate-400">
    <summary className="min-h-[44px] cursor-pointer py-2.5">Credits</summary>
    <ul className="space-y-1.5">
      {[...CARS, ...SOUNDS].map(({ name, by, at, licence, terms }) => (
        <li key={name}><a href={at} target="_blank" rel="noreferrer" className={link}>{name}</a> by {by}, <a href={terms} target="_blank" rel="noreferrer" className={link}>{licence}</a>, changed for this game</li>
      ))}
      <li>Photos for the ground, sky, bark, leaves and walls: <a href="https://polyhaven.com" target="_blank" rel="noreferrer" className={link}>Poly Haven</a> and <a href="https://ambientcg.com" target="_blank" rel="noreferrer" className={link}>ambientCG</a>, CC0</li>
    </ul>
  </details>
);
