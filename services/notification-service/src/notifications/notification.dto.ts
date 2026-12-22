import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { EVENT_TYPES, EventType } from '../events/event';
import { CHANNELS, Channel, NotificationStatus, STATUSES, TEMPLATES, TemplateName } from '../mongo/schemas';
import type { PublicNotification } from './notification.store';

const UUID_EXAMPLE = '0193f8e0-3333-7ccc-8ddd-eeeeffff0003';
const TIME_EXAMPLE = '2026-12-08T14:05:13.010Z';
const STATUS_DESCRIPTION =
  '`SENT`; `RETRYING` (being sent, waiting in the retry queue or resending); `FAILED` (gave up after 5 attempts, message in the DLQ).';

export class PageQuery {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit: number = 20;
}

export class ListNotificationsQuery extends PageQuery {
  @ApiPropertyOptional({ enum: STATUSES, description: STATUS_DESCRIPTION })
  @IsOptional() @IsIn(STATUSES)
  status?: NotificationStatus;

  @ApiPropertyOptional({ enum: CHANNELS })
  @IsOptional() @IsIn(CHANNELS)
  channel?: Channel;

  @ApiPropertyOptional({ enum: EVENT_TYPES })
  @IsOptional() @IsIn(EVENT_TYPES)
  eventType?: EventType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID()
  userId?: string;
}

export class NotificationDto {
  @ApiProperty({ format: 'uuid', example: UUID_EXAMPLE }) id: string;
  @ApiProperty({ format: 'uuid', description: 'ID of the event that caused this notification.' }) eventId: string;
  @ApiProperty({ enum: EVENT_TYPES }) eventType: EventType;
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Set for order events.' }) orderId: string | null;
  @ApiProperty({ enum: CHANNELS }) channel: Channel;
  @ApiProperty({ description: 'Email address or phone number.', example: 'sara@example.com' }) recipient: string;
  @ApiProperty({ enum: TEMPLATES }) template: TemplateName;
  @ApiProperty({ type: String, nullable: true, description: 'Email subject in Persian; `null` for SMS.', example: 'سفارش شما ثبت شد' })
  subject: string | null;
  @ApiProperty({ enum: STATUSES, description: STATUS_DESCRIPTION }) status: NotificationStatus;
  @ApiProperty({ type: 'integer', minimum: 1, description: 'Send attempts so far: up to 5, plus one per admin resend.' }) attempts: number;
  @ApiProperty({ type: String, nullable: true, description: 'Last error (English), if any.', example: 'SMTP connection timeout' })
  error: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, example: TIME_EXAMPLE }) sentAt: string | null;
  @ApiProperty({ format: 'date-time', example: TIME_EXAMPLE }) createdAt: string;
  @ApiProperty({ format: 'date-time', example: TIME_EXAMPLE }) updatedAt: string;
}

export class NotificationPageDto {
  @ApiProperty({ type: [NotificationDto] }) items: NotificationDto[];
  @ApiProperty({ type: 'integer', minimum: 1 }) page: number;
  @ApiProperty({ type: 'integer', minimum: 1 }) limit: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) total: number;
}

/** Document -> API shape. The internal fields (`event`, `lockedUntil`) never leave the service. */
export function toDto(n: PublicNotification): NotificationDto {
  return {
    id: n._id,
    eventId: n.eventId,
    eventType: n.eventType,
    userId: n.userId,
    orderId: n.orderId,
    channel: n.channel,
    recipient: n.recipient,
    template: n.template,
    subject: n.subject,
    status: n.status,
    attempts: n.attempts,
    error: n.error,
    sentAt: n.sentAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}
