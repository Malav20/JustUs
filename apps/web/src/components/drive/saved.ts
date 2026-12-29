// What this device remembers of the car game.

import { read, write } from "@/components/cats/saved";
import type { CarChoice, DriveSettings } from "@/drive/engine";
import { toPlace, type PlaceId } from "@/drive/rules/starts";
import { findCar, findPaint, PAINTS } from "@/drive/rules/cars";
import { readBests, type Best } from "@/drive/rules/records";
import { VIEWS } from "@/drive/view/cameras";
import { findOurName } from "@/lib/party";

const CAR = "justus_drive_car";
const SETTINGS = "justus_drive_settings";
const BESTS = "justus_drive_bests";
const MOUSE_LOOK = "justus_drive_mouse_look";
const PLACE = "justus_drive_place";
const HOME_HINT = "justus_drive_home_hint";

export type Steering = "thumb" | "tilt";
export interface MySettings extends DriveSettings { steering: Steering; volume: number }

/** Two who play together start with different cars. */
export function loadCar(name: string): CarChoice {
  const saved = read(CAR) as Partial<CarChoice> | null;
  const first = ["Strawberry", "Cheetah"].includes(findOurName(name)?.name ?? "") ? "bmw" : "porsche";
  const car = findCar(typeof saved?.car === "string" ? saved.car : first).id;
  return { car, paint: findPaint(car, typeof saved?.paint === "string" ? saved.paint : PAINTS[car][2].id).id };
}
export const saveCar = (choice: CarChoice) => write(CAR, choice);

export function loadDriving(isTouch: boolean): MySettings {
  const saved = (read(SETTINGS) ?? {}) as Partial<MySettings>;
  const { help, view, steering, volume } = saved;
  return {
    help: help === "easy" || help === "sport" || help === "off" ? help : isTouch ? "easy" : "sport",
    isManual: saved.isManual === true,
    view: view && VIEWS.includes(view) ? view : "behind",
    steering: steering === "tilt" ? "tilt" : "thumb",
    volume: typeof volume === "number" && volume >= 0 && volume <= 1 ? volume : 0.6,
  };
}
export const saveDriving = (settings: MySettings) => write(SETTINGS, settings);

/** Whether the mouse turns the camera by itself. Usually yes. */
export const loadMouseLook = () => read(MOUSE_LOOK) !== false;
export const saveMouseLook = (isOn: boolean) => write(MOUSE_LOOK, isOn);

export const hasSeenHomeHint = () => read(HOME_HINT) === true;
export const rememberHomeHint = () => write(HOME_HINT, true);

/** Where you drove last. */
export const loadPlace = (): PlaceId => toPlace(read(PLACE));
export const savePlace = (place: PlaceId) => write(PLACE, place);

/** Best laps and drag races, with the way they were driven. */
export const loadBests = (): Best[] => readBests(read(BESTS));
export const saveBests = (bests: Best[]) => write(BESTS, bests);
