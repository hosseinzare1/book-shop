import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth.decorators';
import { ApiProblems, UuidParam } from '../common/problem/problem.docs';
import { ListNotificationsQuery, NotificationDto, NotificationPageDto, PageQuery } from './notification.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('me')
  @ApiOperation({ operationId: 'listMyNotifications', summary: 'List my notifications', description: 'Newest first.' })
  @ApiOkResponse({ type: NotificationPageDto })
  @ApiProblems(401, 422)
  mine(@CurrentUser() user: AuthUser, @Query() query: PageQuery): Promise<NotificationPageDto> {
    return this.notifications.list({ userId: user.id }, query);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/notifications')
export class AdminNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ operationId: 'adminListNotifications', summary: 'List all notifications', description: 'Newest first, with filters.' })
  @ApiOkResponse({ type: NotificationPageDto })
  @ApiProblems(401, 403, 422)
  list(@Query() query: ListNotificationsQuery): Promise<NotificationPageDto> {
    const { status, channel, eventType, userId } = query;
    return this.notifications.list({ status, channel, eventType, userId: userId?.toLowerCase() }, query);
  }

  @Post(':notificationId/resend')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'adminResendNotification',
    summary: 'Resend a failed notification',
    description:
      'Only `FAILED` notifications (e.g. after the message went to the dead-letter queue); otherwise 409 `notification-not-resendable`. ' +
      'Sets the status to `RETRYING` and tries once more in the background; the result is visible in the list a moment later. ' +
      'The old copy in the dead-letter queue is not removed.',
  })
  @ApiAcceptedResponse({ type: NotificationDto, description: 'Resend started.' })
  @ApiProblems(401, 403, 404, 409, 422)
  resend(@Param('notificationId', UuidParam('notificationId')) id: string, @CurrentUser() admin: AuthUser): Promise<NotificationDto> {
    return this.notifications.resend(id.toLowerCase(), admin.id);
  }
}
