import type { SupabaseClient } from '@supabase/supabase-js';

export type PushToggleStatus =
  | 'unsupported'
  | 'blocked'
  | 'disabled'
  | 'enabled';

const VAPID_PUBLIC_KEY =
  import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim() ?? '';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isVapidConfigured(): boolean {
  return Boolean(VAPID_PUBLIC_KEY);
}

export function urlBase64ToUint8Array(
  base64String: string
): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function extractSubscriptionKeys(subscription: PushSubscription): {
  endpoint: string;
  p256dh: string;
  auth: string;
} {
  const json = subscription.toJSON();
  const p256dh =
    json.keys?.p256dh ??
    arrayBufferToBase64Url(subscription.getKey('p256dh'));
  const auth =
    json.keys?.auth ?? arrayBufferToBase64Url(subscription.getKey('auth'));

  if (!subscription.endpoint || !p256dh || !auth) {
    throw new Error('Не удалось получить ключи Push-подписки браузера');
  }

  return {
    endpoint: subscription.endpoint,
    p256dh,
    auth,
  };
}

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (!isPushSupported()) {
    throw new Error('Push-уведомления не поддерживаются в этом браузере');
  }
  const registration = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  await navigator.serviceWorker.ready;
  return registration;
}

export async function getCurrentPushStatus(): Promise<PushToggleStatus> {
  if (!isPushSupported()) return 'unsupported';

  if (Notification.permission === 'denied') {
    return 'blocked';
  }

  if (Notification.permission !== 'granted') {
    return 'disabled';
  }

  try {
    const registration =
      (await navigator.serviceWorker.getRegistration('/')) ??
      (await navigator.serviceWorker.getRegistration());
    if (!registration) return 'disabled';

    const subscription = await registration.pushManager.getSubscription();
    return subscription ? 'enabled' : 'disabled';
  } catch {
    return 'disabled';
  }
}

export async function subscribeToPush(
  client: SupabaseClient,
  userId: string
): Promise<PushSubscription> {
  if (!isPushSupported()) {
    throw new Error('Push-уведомления не поддерживаются в этом браузере');
  }
  if (!VAPID_PUBLIC_KEY) {
    throw new Error('Не задан VITE_VAPID_PUBLIC_KEY в переменных окружения');
  }

  if (Notification.permission === 'denied') {
    throw new Error('Уведомления заблокированы в настройках браузера');
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Уведомления заблокированы в настройках браузера'
        : 'Разрешение на уведомления не выдано'
    );
  }

  const registration = await registerPushServiceWorker();

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const { endpoint, p256dh, auth } = extractSubscriptionKeys(subscription);
  await savePushSubscriptionToDb(client, userId, { endpoint, p256dh, auth });

  return subscription;
}

async function savePushSubscriptionToDb(
  client: SupabaseClient,
  userId: string,
  keys: { endpoint: string; p256dh: string; auth: string }
): Promise<void> {
  const { error: rpcErr } = await client.rpc('save_push_subscription', {
    p_endpoint: keys.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  });
  if (!rpcErr) return;

  // Fallback for direct upsert if save_push_subscription RPC is not installed yet
  const { error } = await client.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: keys.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
    { onConflict: 'endpoint' }
  );

  if (error) {
    throw error;
  }
}

export async function syncExistingPushSubscription(
  client: SupabaseClient,
  userId: string
): Promise<void> {
  if (!isPushSupported() || Notification.permission !== 'granted') return;

  try {
    const registration =
      (await navigator.serviceWorker.getRegistration('/')) ??
      (await navigator.serviceWorker.getRegistration());
    if (!registration) return;

    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;

    const keys = extractSubscriptionKeys(subscription);
    await savePushSubscriptionToDb(client, userId, keys);
  } catch (err) {
    console.warn('[PayPlan Push] syncExistingPushSubscription skipped:', err);
  }
}

export async function unsubscribeFromPush(
  client: SupabaseClient,
  userId: string
): Promise<void> {
  if (!isPushSupported()) return;

  const registration =
    (await navigator.serviceWorker.getRegistration('/')) ??
    (await navigator.serviceWorker.getRegistration());

  const subscription = registration
    ? await registration.pushManager.getSubscription()
    : null;

  const endpoint = subscription?.endpoint;

  if (subscription) {
    await subscription.unsubscribe();
  }

  if (endpoint) {
    const { error } = await client
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint)
      .eq('user_id', userId);

    if (error) {
      throw error;
    }
  }
}
