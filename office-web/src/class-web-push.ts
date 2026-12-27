import { supabase } from './supabase';

type PushState = 'unsupported' | 'needs-home-screen' | 'off' | 'enabled' | 'denied';
type PushApiError = { message: string; context?: unknown };
type PushApiResult<T> = { data: T | null; error: PushApiError | null };

function describeApiError(error: PushApiError): string {
  const context = error.context;
  if (context instanceof Response) return `${error.message} (HTTP ${context.status})`;
  if (context && typeof context === 'object' && 'message' in context) {
    const detail = String((context as { message: unknown }).message);
    const name = 'name' in context ? String((context as { name: unknown }).name) : 'Error';
    return `${error.message} (${name}: ${detail})`;
  }
  return error.message;
}

function decodeKey(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function createClassWebPush() {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  async function registration(): Promise<ServiceWorkerRegistration> {
    return navigator.serviceWorker.register('./sw.js', { scope: './' });
  }

  async function state(): Promise<PushState> {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (ios && !standalone) return 'needs-home-screen';
    if (!supported || !window.isSecureContext) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      return sub && Notification.permission === 'granted' ? 'enabled' : 'off';
    } catch {
      return 'unsupported';
    }
  }

  async function enable(): Promise<boolean> {
    if (!supported || !window.isSecureContext || Notification.permission === 'denied') return false;
    const permission = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
    if (permission !== 'granted') return false;

    const { data: keyResult, error: keyError } = await supabase.functions.invoke('class-push', { body: { action: 'public-key' } }) as PushApiResult<{ publicKey: string }>;
    if (keyError) throw new Error(describeApiError(keyError));
    if (!keyResult?.publicKey) throw new Error('Push public key unavailable');
    const sub = await (await registration()).pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(keyResult.publicKey),
    });
    const { error } = await supabase.functions.invoke('class-push', {
      body: { action: 'subscribe', subscription: sub.toJSON() },
    });
    if (error) {
      await sub.unsubscribe().catch(() => false);
      throw new Error(describeApiError(error));
    }
    return true;
  }

  async function disable(): Promise<void> {
    if (!supported) return;
    const sub = await (await registration()).pushManager.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    const { error } = await supabase.functions.invoke('class-push', {
      body: { action: 'unsubscribe', endpoint },
    });
    if (error) throw new Error(describeApiError(error));
  }

  return { state, enable, disable };
}
