// An in-memory IndexedDB covering what shared/storage/key-value-store uses, with the two properties the app relies
// on: requests settle asynchronously in order, and readwrite transactions on a database never overlap.

type Handler = ((event: unknown) => void) | null;

class FakeRequest<T = unknown> {
  result!: T;
  error: DOMException | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
}

class FakeDatabase {
  readonly stores = new Map<string, Map<string, unknown>>();
  private writeQueue: Promise<void> = Promise.resolve();

  createObjectStore(name: string) {
    this.stores.set(name, new Map());
  }

  constructor(private readonly owner: FakeIndexedDb) {}

  get rejectsWrites() {
    return this.owner.rejectsWrites;
  }

  transaction(storeName: string, mode: IDBTransactionMode) {
    return new FakeTransaction(this.stores.get(storeName)!, mode, this);
  }

  /** Readwrite transactions run one after another, as in a real browser. */
  queueWrite(run: (done: () => void) => void) {
    const previous = this.writeQueue;
    this.writeQueue = new Promise(resolve => void previous.then(() => run(resolve)));
  }
}

class FakeTransaction {
  oncomplete: Handler = null;
  onerror: Handler = null;
  onabort: Handler = null;
  error: DOMException | null = null;
  private pending = 0;
  private started = false;
  private finished = false;
  private readonly waiting: Array<() => void> = [];
  private finish: () => void = () => undefined;

  constructor(private readonly entries: Map<string, unknown>, private readonly mode: IDBTransactionMode, private readonly database: FakeDatabase) {
    const start = () => {
      this.started = true;
      for (const run of this.waiting.splice(0)) run();
      this.scheduleCompletion();
    };
    if (mode === 'readwrite') {
      database.queueWrite(done => {
        this.finish = done;
        start();
      });
    } else {
      queueMicrotask(start);
    }
  }

  objectStore() {
    const request = <T>(operate: () => T) => {
      const pending = new FakeRequest<T>();
      this.pending += 1;
      const run = () => setImmediate(() => {
        if (this.mode === 'readwrite' && this.database.rejectsWrites) {
          this.fail(pending);
          return;
        }
        pending.result = operate();
        this.pending -= 1;
        pending.onsuccess?.({ target: pending });
        this.scheduleCompletion();
      });
      if (this.started) run();
      else this.waiting.push(run);
      return pending;
    };
    return {
      get: (key: string) => request(() => structuredClone(this.entries.get(key))),
      put: (value: unknown, key: string) => request(() => void this.entries.set(key, structuredClone(value))),
      delete: (key: string) => request(() => void this.entries.delete(key)),
      getAllKeys: () => request(() => [...this.entries.keys()].sort()),
      getAll: () => request(() => [...this.entries.keys()].sort().map(key => structuredClone(this.entries.get(key)))),
    };
  }

  private fail(request: FakeRequest) {
    this.pending -= 1;
    this.finished = true;
    request.error = this.error = new DOMException('Quota exceeded', 'QuotaExceededError');
    request.onerror?.({ target: request });
    this.onerror?.({});
    this.finish();
  }

  // Completes only after the success callbacks' promise continuations had their chance to queue more requests.
  private scheduleCompletion() {
    setImmediate(() => {
      if (this.pending > 0 || !this.started || this.finished) return;
      this.finished = true;
      this.oncomplete?.({});
      this.finish();
    });
  }
}

export class FakeIndexedDb {
  readonly databases = new Map<string, FakeDatabase>();
  /** While set, every write fails, as when the device's storage quota is used up. */
  rejectsWrites = false;

  open(name: string) {
    const request = new FakeRequest<FakeDatabase>();
    setImmediate(() => {
      let database = this.databases.get(name);
      request.result = database ?? (database = new FakeDatabase(this));
      if (!this.databases.has(name)) {
        this.databases.set(name, database);
        request.onupgradeneeded?.({ target: request });
      }
      request.onsuccess?.({ target: request });
    });
    return request;
  }

  install() {
    (globalThis as Record<string, unknown>).indexedDB = this;
    return this;
  }
}
