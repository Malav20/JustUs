/**
 * Around a panel that leaves your animal in view: to the left of it, or below it on an upright
 * screen. The call stays free on the right, and the bar with buttons at the bottom. On a phone it
 * stays above the keyboard, and clear of the camera in the screen's edge. Clicks next to the panel
 * go to the island, where dragging turns the camera. engine.makeRoom does the rest.
 */
export const beside = "pointer-events-none absolute inset-x-0 top-0 bottom-[var(--keyboard,0px)] grid grid-rows-[minmax(0,1fr)] items-end justify-items-center p-3 landscape:items-center landscape:justify-items-start phone:p-2 phone:pl-[max(0.75rem,env(safe-area-inset-left))]";
export const aboveDock = "pb-24 landscape:pb-24";

/** Everything that opens is a good deal smaller on a phone, so that you still see the island. */
export const smaller = "phone:[zoom:0.8]";

/** The panel itself. The camera counts on this width: see PANEL_PX and PHONE_PANEL_PX in follow-camera.ts. */
export const besidePanel = `pointer-events-auto w-full max-w-xl max-h-[56dvh] landscape:max-w-[min(36rem,56vw)] landscape:max-h-full phone:max-w-[max(52vw,26rem)] ${smaller}`;
