import { notificationApi, unwrap } from './client';
import type { Notification, NotificationChannel, NotificationEvent, NotificationStatus, Page } from './types';

export type ListNotificationsParams = {
  status?: NotificationStatus;
  channel?: NotificationChannel;
  eventType?: NotificationEvent;
  page?: number;
  limit?: number;
};

/** GET /notifications/me (newest first) */
export function listMyNotifications(params: { page?: number; limit?: number }): Promise<Page<Notification>> {
  return unwrap(notificationApi.GET('/notifications/me', { params: { query: params } }));
}

/** GET /admin/notifications (newest first; the API has no sort option) */
export function adminListNotifications(params: ListNotificationsParams): Promise<Page<Notification>> {
  return unwrap(notificationApi.GET('/admin/notifications', { params: { query: params } }));
}

/** POST /admin/notifications/:notificationId/resend. Only for FAILED; the answer comes before the result. */
export function adminResendNotification(notificationId: string): Promise<Notification> {
  return unwrap(
    notificationApi.POST('/admin/notifications/{notificationId}/resend', { params: { path: { notificationId } } }),
  );
}
