/** Something the screens show. It announces every change, and React reads it. */
export class Store<T extends object> {
  private readonly watchers = new Set<() => void>();

  private state: T;

  constructor(state: T) {
    this.state = state;
  }

  readonly read = () => this.state;

  readonly subscribe = (watcher: () => void) => {
    this.watchers.add(watcher);
    return () => { this.watchers.delete(watcher); };
  };

  show(changes: Partial<T>) {
    if (Object.entries(changes).every(([key, value]) => this.state[key as keyof T] === value)) return;
    this.state = { ...this.state, ...changes };
    this.watchers.forEach((watcher) => watcher());
  }
}
