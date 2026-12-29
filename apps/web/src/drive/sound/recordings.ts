// Loads the recorded engines (public/drive/sound), only those of the cars that are driven.

import type { CarId } from "../rules/cars";

const FOLDER = "/drive/sound";

interface Marks { rate: number; cars: Record<CarId, Record<"pull" | "coast", { file: string; marks: number[]; rpm: number[] }>> }

/** One run through all engine speeds, as public/drive/engine-voice.js wants it. */
interface Run { sound: Float32Array; marks: Float32Array; rpm: Float32Array }
export interface Recording { pull: Run; coast: Run }

const get = async (file: string) => {
  const answer = await fetch(`${FOLDER}/${file}`);
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  return answer;
};

export class Recordings {
  private marks: Promise<Marks> | null = null;
  private readonly cars = new Map<CarId, Recording | null>();

  constructor(private readonly context: AudioContext) {}

  /** The recording of a car, or null while it loads. The first call starts loading. */
  of(car: CarId): Recording | null {
    const known = this.cars.get(car);
    if (known !== undefined) return known;
    this.cars.set(car, null);
    this.load(car).then((recording) => this.cars.set(car, recording), (error) => {
      console.warn("No engine sound:", error); // the game goes on without it
      setTimeout(() => this.cars.delete(car), 8000); // and tries again later
    });
    return null;
  }

  private async load(car: CarId): Promise<Recording> {
    this.marks ??= get("marks.json").then((answer) => answer.json());
    const { rate, cars } = await this.marks.catch((error) => {
      this.marks = null;
      throw error;
    });
    const [pull, coast] = await Promise.all((["pull", "coast"] as const).map(async (load): Promise<Run> => {
      const { file, marks, rpm } = cars[car][load];
      const sound = await this.context.decodeAudioData(await (await get(file)).arrayBuffer());
      // The browser changes the sound to the speed of the device, so the marks move along
      const change = sound.sampleRate / rate;
      return { sound: sound.getChannelData(0), marks: Float32Array.from(marks, (mark) => mark * change), rpm: Float32Array.from(rpm) };
    }));
    return { pull, coast };
  }
}
