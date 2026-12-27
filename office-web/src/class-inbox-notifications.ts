export interface NotificationEnvironment {
  secure: boolean;
  api?: {
    readonly permission: NotificationPermission;
    requestPermission: () => Promise<NotificationPermission>;
    show: (title: string, options: NotificationOptions) => void;
  };
}

export function notificationEnvironment(): NotificationEnvironment {
  if (!window.isSecureContext || !('Notification' in window)) return { secure: window.isSecureContext };
  return {
    secure: true,
    api: {
      get permission() { return Notification.permission; },
      requestPermission: () => Notification.requestPermission(),
      show: (title, options) => { new Notification(title, options); },
    },
  };
}

export function createInboxNotifications(
  env: NotificationEnvironment,
  initialEnabled = false,
) {
  let enabled = initialEnabled;
  const delivered = new Set<string>();
  return {
    state() {
      if (!env.secure || !env.api) return 'unsupported' as const;
      if (env.api.permission === 'denied') return 'denied' as const;
      return enabled && env.api.permission === 'granted' ? 'enabled' as const : 'off' as const;
    },
    async enable(): Promise<boolean> {
      if (!env.secure || !env.api || env.api.permission === 'denied') return false;
      try {
        const permission = env.api.permission === 'granted' ? 'granted' : await env.api.requestPermission();
        enabled = permission === 'granted';
      } catch { enabled = false; }
      return enabled;
    },
    disable() { enabled = false; },
    show(userId: string, id: string): void {
      const key = JSON.stringify([userId, id]);
      if (!enabled || !env.secure || env.api?.permission !== 'granted' || delivered.has(key)) return;
      delivered.add(key);
      try {
        env.api.show('ມີລາຍງານໃໝ່', { body: 'ເປີດ Inbox ເພື່ອເບິ່ງລາຍງານ.', tag: `class-inbox-${id}` });
      } catch { /* Some browsers expose the API but cannot display desktop notifications. */ }
    },
  };
}
