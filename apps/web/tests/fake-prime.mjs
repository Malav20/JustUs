/** Acts like Prime's player: pauses around seeks, and cancels a play() made during a paused one. */
export class FakePrimeVideo extends EventTarget {
  paused = true;
  ended = false;
  seeking = false;
  readyState = 4;
  playbackRate = 1;
  #position = 0;

  #fire(type) { this.dispatchEvent(new Event(type)); }
  get currentTime() { return this.#position; }
  set currentTime(time) {
    this.#position = time;
    this.seeking = true;
    const wasPlaying = !this.paused;
    this.#fire("seeking");
    if (!wasPlaying) {
      setTimeout(() => { this.seeking = false; }, 350);
      return;
    }
    this.paused = true;
    this.#fire("pause");
    setTimeout(() => {
      this.seeking = false;
      this.#fire("seeked");
      this.paused = false;
      this.#fire("play");
    }, 200);
  }
  async play() {
    if (!this.paused) return;
    this.paused = false;
    this.#fire("play");
    if (this.seeking) {
      this.paused = true;
      this.#fire("pause");
      throw new Error("AbortError");
    }
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.#fire("pause");
  }
}
