import { notificationApi, unwrap } from './client';
import type { Notification, Page } from './types';

/** GET /notifications/me (newest first) */
export function listMyNotifications(params: { page?: number; limit?: number }): Promise<Page<Notification>> {
  return unwrap(notificationApi.GET('/notifications/me', { params: { query: params } }));
}
