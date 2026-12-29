// The line between devices. In the real game that is the call's own connection, see call.ts.

export interface Wire {
  send(text: string, isReliable: boolean): void;
  onText: (from: string, text: string) => void;
  onJoin: (id: string) => void;
  onLeave: (id: string) => void;
}

type TabNote = { from: string; what: "join" | "here" | "leave" | "text"; text?: string };

/** For development: joins two windows of one browser, with the delays and losses of a real line. */
export class TabWire implements Wire {
  onText: Wire["onText"] = () => {};
  onJoin: Wire["onJoin"] = () => {};
  onLeave: Wire["onLeave"] = () => {};
  private readonly channel: BroadcastChannel;

  private readonly id: string;

  constructor(name: string, id: string) {
    this.id = id;
    this.channel = new BroadcastChannel(name);
    this.channel.onmessage = ({ data }: MessageEvent<TabNote>) => {
      if (data.what === "join") this.post("here");
      if (data.what === "join" || data.what === "here") this.onJoin(data.from);
      if (data.what === "leave") this.onLeave(data.from);
      if (data.what === "text") this.onText(data.from, data.text!);
    };
  }

  start() {
    this.post("join");
  }

  private post(what: TabNote["what"], text?: string) {
    this.channel.postMessage({ from: this.id, what, text } satisfies TabNote);
  }

  send(text: string, isReliable: boolean) {
    if (!isReliable && Math.random() < 0.08) return;
    setTimeout(() => {
      try { this.post("text", text); } catch {} // closed meanwhile
    }, isReliable ? 60 : 40 + Math.random() * 60);
  }

  close() {
    this.post("leave");
    this.channel.close();
  }
}
