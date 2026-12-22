import { Module } from '@nestjs/common';
import { EmailChannel } from '../channels/email.channel';
import { MockSmsProvider, SmsProvider } from '../channels/sms.provider';
import { TemplatesService } from '../templates/templates.service';
import { EventConsumer } from './event.consumer';
import { NotificationSender } from './notification.sender';
import { NotificationStore } from './notification.store';
import { AdminNotificationsController, NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController, AdminNotificationsController],
  providers: [
    TemplatesService,
    EmailChannel,
    { provide: SmsProvider, useClass: MockSmsProvider },
    NotificationStore,
    NotificationSender,
    EventConsumer,
    NotificationsService,
  ],
})
export class NotificationsModule {}
