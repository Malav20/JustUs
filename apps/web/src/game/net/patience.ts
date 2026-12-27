/** An answer, or undefined if it fails or takes too long. A dead connection may never answer. */
export function inTime<T>(answer: Promise<T>, seconds: number): Promise<T | undefined> {
  return Promise.race([answer.catch(() => undefined), new Promise<undefined>((done) => setTimeout(done, seconds * 1000, undefined))]);
}
