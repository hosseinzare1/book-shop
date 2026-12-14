import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth.decorators';
import { ApiProblems, UuidParam } from '../common/problem/problem.docs';
import { UserDto, toUserDto } from '../users/dto/user.dto';
import { AdminUsersService } from './admin-users.service';
import { ChangeRoleRequest, ListUsersQuery, UserPageDto } from './dto/admin.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly admin: AdminUsersService) {}

  @Get()
  @ApiOperation({ operationId: 'adminListUsers', summary: 'List users', description: 'Newest first. `q` matches email or full name.' })
  @ApiOkResponse({ type: UserPageDto })
  @ApiProblems(401, 403, 422)
  async list(@Query() query: ListUsersQuery): Promise<UserPageDto> {
    const { items, total } = await this.admin.list(query);
    return { items: items.map(toUserDto), page: query.page, limit: query.limit, total };
  }

  @Patch(':userId/role')
  @ApiOperation({
    operationId: 'adminChangeUserRole',
    summary: 'Promote or demote a user',
    description: '409 `cannot-change-own-role` for your own account. The new role applies at the next token refresh (≤ 15 min).',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiProblems(400, 401, 403, 404, 409, 422)
  async changeRole(
    @CurrentUser() caller: AuthUser,
    @Param('userId', UuidParam('userId')) userId: string,
    @Body() body: ChangeRoleRequest,
  ): Promise<UserDto> {
    return toUserDto(await this.admin.changeRole(caller.id, userId, body.role));
  }
}
