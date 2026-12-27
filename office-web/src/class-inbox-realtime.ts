export interface InboxEventRow {
  id?: string;
  user_id?: string;
  agent?: string;
}

export type RealtimeStatus = 'connecting' | 'connected' | 'disconnected';
export type ChannelStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

export interface InboxConnection {
  close: () => void;
}

export interface RealtimeDependencies {
  connect: (userId: string, onInsert: (row: InboxEventRow) => void,
    onStatus: (status: ChannelStatus) => void) => InboxConnection;
  refresh: () => Promise<void>;
  notify: (id: string) => void;
  status: (status: RealtimeStatus) => void;
  schedule: (callback: () => void) => () => void;
}

// One instance owns one channel. Reconnects refresh the snapshot without notifying.
export function startClassInboxRealtime(userId: string, deps: RealtimeDependencies): () => void {
  let stopped = false;
  let generation = 0;
  let connection: InboxConnection | undefined;
  let cancelRetry: (() => void) | undefined;
  const seen = new Set<string>();

  const open = (): void => {
    if (stopped) return;
    cancelRetry = undefined;
    const current = ++generation;
    deps.status('connecting');
    const retry = (): void => {
      if (stopped || current !== generation || cancelRetry) return;
      deps.status('disconnected');
      cancelRetry = deps.schedule(() => {
        if (stopped || current !== generation) return;
        ++generation;
        connection?.close();
        connection = undefined;
        open();
      });
    };
    try {
      connection = deps.connect(userId, row => {
        if (stopped || current !== generation || row.user_id !== userId || row.agent !== 'class-agent' || !row.id || seen.has(row.id)) return;
        seen.add(row.id);
        void deps.refresh();
        deps.notify(row.id);
      }, status => {
        if (stopped || current !== generation) return;
        if (status === 'SUBSCRIBED') {
          cancelRetry?.();
          cancelRetry = undefined;
          deps.status('connected');
          // Also covers inserts between initial load and subscription.
          void deps.refresh();
        } else retry();
      });
    } catch {
      retry();
    }
  };
  open();
  return () => {
    if (stopped) return;
    stopped = true;
    ++generation;
    cancelRetry?.();
    connection?.close();
  };
}
