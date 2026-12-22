import { Injectable, Logger } from '@nestjs/common';
import { BrokerService, QUEUE } from '../broker/broker.service';
import { ProblemException, Problems } from '../common/problem/problem';
import { ATTEMPT_HEADER } from './event.consumer';
import { NotificationDto, NotificationPageDto, PageQuery, toDto } from './notification.dto';
import { MAX_ATTEMPTS } from './notification.sender';
import { ListFilter, NotificationStore } from './notification.store';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly store: NotificationStore,
    private readonly broker: BrokerService,
  ) {}

  async list(filter: ListFilter, { page, limit }: PageQuery): Promise<NotificationPageDto> {
    const { items, total } = await this.store.list(filter, page, limit);
    return { items: items.map(toDto), page, limit, total };
  }

  /**
   * Puts the stored event back in notification.q, so a resend takes the same path as any other
   * message and survives a restart. It starts at the last attempt: one try, then FAILED again.
   * Channels that are already SENT or FAILED are skipped by the consumer.
   */
  async resend(id: string, adminId: string): Promise<NotificationDto> {
    const notification = await this.store.startResend(id);
    if (!notification) {
      if (!(await this.store.exists(id))) throw Problems.notFound('The notification does not exist.');
      throw new ProblemException('notification-not-resendable', 'Notification not resendable', 409, 'Only FAILED notifications can be resent.');
    }
    const { event } = notification;
    try {
      if (!event) throw new Error('the notification has no stored event');
      await this.broker.sendToQueue(QUEUE, Buffer.from(JSON.stringify(event)), {
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        messageId: event.id,
        type: event.type,
        correlationId: event.correlationId,
        headers: { [ATTEMPT_HEADER]: MAX_ATTEMPTS, 'x-request-id': event.correlationId },
      });
    } catch (e) {
      await this.store.markNotSent(id, 'FAILED', notification.error ?? 'resend could not be queued');
      throw e;
    }
    this.logger.log({ notificationId: id, eventId: event.id, correlationId: event.correlationId, adminId }, 'resend queued');
    return toDto(notification);
  }
}
