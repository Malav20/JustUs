// The others' pictures: keeps each of them moving. Browsers, and iPads most of all, stop a video
// for many reasons and don't start it again by themselves.

import type { RemoteTrackPublication, RemoteVideoTrack } from "livekit-client";
import { inTime } from "./patience.ts";
import { PictureWatch } from "./picture-watch.ts";

export interface PicturesHost {
  /** The camera of everybody who is in the call. */
  cameras(): [id: string, publication: RemoteTrackPublication][];
  /** Asks a device to start its camera again. */
  ask(id: string): void;
  /** Comes back with a new connection. isArriving: this one works, but its pictures don't show. */
  rejoin(id: string, isArriving: boolean): void;
  onFrozen(id: string, isFrozen: boolean): void;
}

interface Face {
  element: HTMLVideoElement;
  shown: number;
}

const play = (element: HTMLMediaElement) => { element.play().catch(() => {}); };

/** Not every browser counts the pictures of a call. Then a clock that goes on has to do. */
const shownBy = ({ element, shown }: Face) => shown || (element.paused ? 0 : element.currentTime);

export class Pictures {
  private readonly faces = new Map<string, Face>();
  private readonly watches = new Map<string, PictureWatch>();

  private readonly host: PicturesHost;

  constructor(host: PicturesHost) {
    this.host = host;
  }

  /** This element shows somebody's picture. Returns how to let go of it. */
  mount(id: string, element: HTMLVideoElement): () => void {
    const face: Face = { element, shown: 0 };
    this.faces.set(id, face);
    const stop = new AbortController();
    // Whatever has stopped it: go on
    for (const type of ["pause", "canplay", "loadeddata"]) element.addEventListener(type, () => { if (element.paused) play(element); }, { signal: stop.signal });
    let handle = 0;
    if ("requestVideoFrameCallback" in element) {
      const count = () => {
        face.shown++;
        handle = element.requestVideoFrameCallback(count);
      };
      handle = element.requestVideoFrameCallback(count);
    }
    if (element.srcObject) play(element);
    return () => {
      stop.abort();
      if (handle) element.cancelVideoFrameCallback(handle);
      if (this.faces.get(id) === face) this.faces.delete(id);
    };
  }

  /** From a tap, or when the page is in front again: then browsers allow what they refused before. */
  nudge() {
    this.faces.forEach(({ element }) => { if (element.paused) play(element); });
  }

  forget(id: string) {
    this.watches.delete(id);
  }

  /** Every second. */
  async check() {
    if (document.hidden) return this.watches.forEach((watch) => watch.reset());
    await Promise.all(this.host.cameras().map(([id, publication]) => this.look(id, publication)));
  }

  private async look(id: string, publication: RemoteTrackPublication) {
    let watch = this.watches.get(id);
    if (!watch) this.watches.set(id, (watch = new PictureWatch()));
    if (publication.isMuted) {
      watch.reset();
      this.host.onFrozen(id, false);
      return;
    }
    const track = publication.track as RemoteVideoTrack | undefined;
    const stats = track && (await inTime(track.getReceiverStats(), 0.8));
    if (track && !stats) return;
    if (publication.track !== track) return; // changed meanwhile
    const decoded = stats?.framesDecoded ?? 0, bytes = stats?.bytesReceived ?? 0;
    const face = this.faces.get(id);
    // While the faces are folded away, unpacking is all there is to see
    const cure = watch.check({ now: performance.now() / 1000, shown: face ? shownBy(face) : decoded, decoded, bytes });
    this.host.onFrozen(id, watch.isFrozen);
    if (!cure) return;
    console.warn(`[JustUS] A picture stands still: ${cure}`);
    const isOnlyPaused = cure === "play" && face?.element.paused && face.element.srcObject;
    if (isOnlyPaused) play(face.element);
    else if ((cure === "play" || cure === "renew") && face && track) {
      face.element.srcObject = null;
      face.element.srcObject = new MediaStream([track.mediaStreamTrack]);
      play(face.element);
    }
    if (cure === "again" || (cure === "ask" && !track)) {
      publication.setSubscribed(false);
      setTimeout(() => publication.setSubscribed(true), 300);
    } else if (cure === "ask") this.host.ask(id);
    if (cure === "rejoin") this.host.rejoin(id, watch.isArriving);
  }
}
