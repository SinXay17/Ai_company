import {
  ApplicationServer,
  PushMessageError,
  importVapidKeys,
  type PushSubscription,
} from 'jsr:@negrel/webpush@0.5.0';

function readExportedVapidKeys(raw: string): { publicKey: JsonWebKey; privateKey: JsonWebKey } {
  const parsed = JSON.parse(raw) as {
    vapidKeys?: { publicKey?: unknown; privateKey?: unknown };
    publicKey?: unknown;
    privateKey?: unknown;
  };
  const keys = parsed.vapidKeys ?? parsed;
  if (!keys.publicKey || typeof keys.publicKey !== 'object' || !keys.privateKey || typeof keys.privateKey !== 'object') {
    throw new Error('WEB_PUSH_VAPID_KEYS must contain publicKey and privateKey JWK objects');
  }
  return keys as { publicKey: JsonWebKey; privateKey: JsonWebKey };
}

export async function sendClassInboxPush(
  subscriptions: Array<{ endpoint: string; subscription: PushSubscription }>,
  removeExpired: (endpoint: string) => Promise<void>,
  title: string,
  body: string,
  tag = 'class-inbox',
): Promise<void> {
  if (subscriptions.length === 0) return;
  const raw = Deno.env.get('WEB_PUSH_VAPID_KEYS');
  if (!raw) throw new Error('WEB_PUSH_VAPID_KEYS is not configured');
  const contactInformation = Deno.env.get('WEB_PUSH_CONTACT');
  if (!contactInformation?.startsWith('mailto:')) throw new Error('WEB_PUSH_CONTACT must be a mailto address');
  const vapidKeys = await importVapidKeys(readExportedVapidKeys(raw), { extractable: false });
  const server = await ApplicationServer.new({ contactInformation, vapidKeys });

  const results = await Promise.allSettled(subscriptions.map(async row => {
    const subscriber = server.subscribe(row.subscription);
    try {
      await subscriber.pushTextMessage(JSON.stringify({
        title,
        body,
        tag,
        url: './#/agent/class',
      }), { ttl: 60 * 60 });
    } catch (error) {
      if (error instanceof PushMessageError && error.isGone()) {
        await removeExpired(row.endpoint);
        return;
      }
      throw error;
    }
  }));
  const failures = results.flatMap(result => {
    if (result.status !== 'rejected') return [];
    const reason = result.reason;
    if (reason instanceof PushMessageError) return [`HTTP ${reason.response.status}`];
    if (reason instanceof Error) return [`${reason.name}: ${reason.message}`];
    return [String(reason)];
  });
  if (failures.length) {
    throw new Error(`Push delivery failed for ${failures.length} subscription(s): ${failures.join(', ')}`);
  }
}
