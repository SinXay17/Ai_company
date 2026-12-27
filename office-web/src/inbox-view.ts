export type InboxSnapshot<T> = { rows: T[]; unread: number };

export async function loadInboxSnapshot<T>(
  fetchRows: () => Promise<T[]>,
  fetchUnread: () => Promise<number>,
): Promise<InboxSnapshot<T>> {
  const [rows, unread] = await Promise.all([fetchRows(), fetchUnread()]);
  return { rows, unread };
}

export async function markReadAndRefresh(
  update: () => Promise<void>,
  refresh: () => Promise<void>,
): Promise<void> {
  await update();
  await refresh();
}
