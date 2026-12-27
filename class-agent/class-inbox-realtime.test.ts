import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { ChannelStatus, InboxEventRow, RealtimeStatus } from '../office-web/src/class-inbox-realtime.js' with { 'resolution-mode': 'import' };
import type { NotificationEnvironment } from '../office-web/src/class-inbox-notifications.js' with { 'resolution-mode': 'import' };
const realtime = import('../office-web/src/class-inbox-realtime.js');
const notification = import('../office-web/src/class-inbox-notifications.js');

async function mockRealtime() {
  const { startClassInboxRealtime } = await realtime;
  const channels: { insert: (row: InboxEventRow) => void; status: (s: ChannelStatus) => void; closed: number }[] = [];
  const statuses: RealtimeStatus[] = [];
  const notifications: string[] = [];
  let refreshes = 0;
  let retry: (() => void) | undefined;
  const stop = startClassInboxRealtime('user-a', {
    connect(user, insert, status) {
      assert.equal(user, 'user-a');
      const channel = { insert, status, closed: 0 };
      channels.push(channel);
      return { close: () => { channel.closed++; } };
    },
    refresh: async () => { refreshes++; },
    notify: id => { notifications.push(id); },
    status: s => { statuses.push(s); },
    schedule: callback => { retry = callback; return () => { retry = undefined; }; },
  });
  return { channels, statuses, notifications, stop, refreshes: () => refreshes, retry: () => retry };
}

test('only new class inbox inserts for the current user refresh and notify', async () => {
  const m = await mockRealtime();
  const c = m.channels[0]!;
  c.status('SUBSCRIBED');
  assert.equal(m.refreshes(), 1);
  assert.deepEqual(m.notifications, []);
  c.insert({ id: '1', user_id: 'other', agent: 'class-agent' });
  c.insert({ id: '2', user_id: 'user-a', agent: 'stock-agent' });
  c.insert({ id: '3', user_id: 'user-a', agent: 'class-agent' });
  c.insert({ id: '3', user_id: 'user-a', agent: 'class-agent' });
  assert.equal(m.refreshes(), 2);
  assert.deepEqual(m.notifications, ['3']);
  m.stop();
});

test('reconnect closes old channel, refreshes without notifying, and cleans up', async () => {
  const m = await mockRealtime();
  const first = m.channels[0]!;
  first.status('CHANNEL_ERROR');
  assert.equal(m.statuses.at(-1), 'disconnected');
  m.retry()!();
  assert.equal(first.closed, 1);
  first.insert({ id: 'late', user_id: 'user-a', agent: 'class-agent' });
  m.channels[1]!.status('SUBSCRIBED');
  assert.equal(m.refreshes(), 1);
  assert.deepEqual(m.notifications, []);
  m.channels[1]!.status('TIMED_OUT');
  m.stop();
  m.stop();
  assert.equal(m.retry(), undefined);
  assert.equal(m.channels[1]!.closed, 1);
});

test('notifications require permission and opt-in, deduplicate and can be disabled', async () => {
  const { createInboxNotifications } = await notification;
  let permission: NotificationPermission = 'default';
  const shown: string[] = [];
  const env: NotificationEnvironment = { secure: true, api: {
    get permission() { return permission; },
    requestPermission: async () => { permission = 'granted'; return permission; },
    show: (title, options) => { shown.push(title); assert.ok(!String(options.body).includes('private')); },
  } };
  const n = createInboxNotifications(env);
  n.show('a', 'old');
  assert.equal(await n.enable(), true);
  n.show('a', 'new');
  n.show('a', 'new');
  n.disable();
  n.show('a', 'later');
  assert.equal(shown.length, 1);
});

test('denied and unsupported environments remain usable without notifications', async () => {
  const { createInboxNotifications } = await notification;
  const denied = createInboxNotifications({ secure: true, api: {
    permission: 'denied', requestPermission: async () => { throw Error('unexpected'); },
    show: () => { throw Error('unexpected'); },
  } });
  assert.equal(denied.state(), 'denied');
  assert.equal(await denied.enable(), false);
  for (const env of [{ secure: false }, { secure: true }]) {
    const n = createInboxNotifications(env);
    assert.equal(n.state(), 'unsupported');
    assert.equal(await n.enable(), false);
    n.show('a', '1');
  }
});
