import { withSupabase } from '@supabase/server';
import {
  ApplicationServer,
  exportApplicationServerKey,
  importVapidKeys,
} from 'jsr:@negrel/webpush@0.5.0';

type PushSubscriptionData = {
  endpoint: string;
  keys: { auth: string; p256dh: string };
};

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

async function applicationServer(): Promise<ApplicationServer> {
  const raw = Deno.env.get('WEB_PUSH_VAPID_KEYS');
  if (!raw) throw new Error('WEB_PUSH_VAPID_KEYS is not configured');
  const contactInformation = Deno.env.get('WEB_PUSH_CONTACT');
  if (!contactInformation?.startsWith('mailto:')) throw new Error('WEB_PUSH_CONTACT must be a mailto address');
  const vapidKeys = await importVapidKeys(readExportedVapidKeys(raw), { extractable: false });
  return ApplicationServer.new({ contactInformation, vapidKeys });
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return Response.json({ error: 'method-not-allowed' }, { status: 405 });
    try {
      const body = await req.json().catch(() => ({})) as {
        action?: string;
        subscription?: PushSubscriptionData;
        endpoint?: string;
      };
      const userId = ctx.jwtClaims?.sub;
      if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

      if (body.action === 'public-key') {
        const server = await applicationServer();
        return Response.json({ publicKey: await exportApplicationServerKey(server.vapidKeys) });
      }

      if (body.action === 'subscribe') {
        const sub = body.subscription;
        if (!sub?.endpoint || !sub.keys?.auth || !sub.keys?.p256dh || sub.endpoint.length > 2048) {
          return Response.json({ error: 'invalid-subscription' }, { status: 400 });
        }
        const { error } = await ctx.supabase.from('push_subscriptions').upsert({
          user_id: userId,
          endpoint: sub.endpoint,
          subscription: sub,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'endpoint' });
        if (error) return Response.json({ error: 'subscription-save-failed' }, { status: 500 });
        return Response.json({ ok: true });
      }

      if (body.action === 'unsubscribe') {
        if (!body.endpoint || body.endpoint.length > 2048) return Response.json({ error: 'invalid-endpoint' }, { status: 400 });
        const { error } = await ctx.supabase.from('push_subscriptions').delete()
          .eq('user_id', userId).eq('endpoint', body.endpoint);
        if (error) return Response.json({ error: 'subscription-delete-failed' }, { status: 500 });
        return Response.json({ ok: true });
      }

      return Response.json({ error: 'invalid-action' }, { status: 400 });
    } catch (error) {
      console.error('class-push request failed:', error instanceof Error ? error.message : String(error));
      return Response.json({ error: 'push-service-unavailable' }, { status: 503 });
    }
  }),
};
