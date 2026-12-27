/**
 * Around a panel that leaves your animal in view: to the left of it, or below it on an upright
 * screen. The call stays free on the right, and the bar with buttons at the bottom. Clicks next to
 * the panel go to the island, where dragging turns the camera. engine.makeRoom does the rest.
 */
export const beside = "pointer-events-none absolute inset-0 grid grid-rows-[minmax(0,1fr)] items-end justify-items-center p-3 landscape:items-center landscape:justify-items-start";
export const aboveDock = "pb-24 landscape:pb-24";

/** The panel itself. The camera counts on this width: see PANEL_PX in follow-camera.ts. */
export const besidePanel = "pointer-events-auto w-full max-w-xl max-h-[56dvh] landscape:max-w-[min(36rem,56vw)] landscape:max-h-full";
