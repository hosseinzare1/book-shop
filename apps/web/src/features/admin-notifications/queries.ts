import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminListNotifications, adminResendNotification, type ListNotificationsParams } from '@/lib/api/notifications';

/** Every query of this section starts with this key, so one call can refresh them all. */
const notificationsKey = ['admin-notifications'];

const RELOAD_MS = 3_000;
/** Long enough for one attempt: Notification Service gives the mail server 5 seconds. */
const WATCH_MS = 30_000;

/**
 * The list reloads by itself while a notification on the page is being sent, and for a while after a
 * resend: with the filter "failed", the notification leaves the list and comes back only if it fails again.
 */
export function useNotifications(params: ListNotificationsParams, resentAt: number) {
  return useQuery({
    queryKey: [...notificationsKey, params],
    queryFn: () => adminListNotifications(params),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.items.some(({ status }) => status === 'RETRYING') || Date.now() - resentAt < WATCH_MS
        ? RELOAD_MS
        : false,
  });
}

export function useResendNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: adminResendNotification,
    // Also after an error: a 409 means that this row is out of date.
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey }),
  });
}
