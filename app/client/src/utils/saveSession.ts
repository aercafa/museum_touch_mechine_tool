export type SaveState<T> = {
  value: T;
  dirty: boolean;
  status: "saved" | "queued" | "saving" | "error" | "conflict";
  error: string | null;
};

export class SaveSession<T> {
  private baseline: string;
  private version: number;
  private pending: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private state: SaveState<T>;
  save: (value: T, version: number, keepalive: boolean) => Promise<number>;
  onSaved: () => void = () => undefined;
  canSave: (value: T) => boolean = () => true;

  constructor(value: T, version: number, save: SaveSession<T>["save"]) {
    this.baseline = JSON.stringify(value);
    this.version = version;
    this.save = save;
    this.state = { value, dirty: false, status: "saved", error: null };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  snapshot = () => this.state;
  getVersion = () => this.version;

  private publish(patch: Partial<SaveState<T>>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  setValue = (value: T) => {
    const dirty = JSON.stringify(value) !== this.baseline;
    const status = this.state.status === "conflict" ? "conflict" : this.pending ? "saving" : dirty ? "queued" : "saved";
    this.publish({ value, dirty, status });
  };

  acceptRemote(value: T, version: number) {
    if (!this.state.dirty && !this.pending && version >= this.version) this.reload(value, version);
  }

  reload(value: T, version: number) {
    if (this.pending) return;
    this.baseline = JSON.stringify(value);
    this.version = version;
    this.publish({ value, dirty: false, status: "saved", error: null });
  }

  flush = async (keepalive = false): Promise<void> => {
    if (this.pending) {
      await this.pending;
      return this.flush(keepalive);
    }
    if (!this.state.dirty) return;
    if (!this.canSave(this.state.value)) return;
    if (this.state.status === "conflict") throw new Error(this.state.error || "记录存在冲突");
    const value = this.state.value;
    const serialized = JSON.stringify(value);
    this.publish({ status: "saving", error: null });
    this.pending = this.save(value, this.version, keepalive).then((version) => {
      this.version = version;
      this.baseline = serialized;
      const dirty = JSON.stringify(this.state.value) !== serialized;
      this.publish({ dirty, status: dirty ? "queued" : "saved", error: null });
      this.onSaved();
    }).catch((error: Error & { status?: number }) => {
      this.publish({ status: error.status === 409 ? "conflict" : "error", error: error.message });
      throw error;
    }).finally(() => { this.pending = null; });
    await this.pending;
    // Include edits typed while the previous request was in flight.
    if (this.state.dirty) await this.flush(keepalive);
  };
}
