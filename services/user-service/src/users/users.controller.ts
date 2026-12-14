import { Body, Controller, Get, HttpCode, Patch, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/auth/auth.decorators';
import { ApiProblems } from '../common/problem/problem.docs';
import { ChangePasswordRequest, UpdateProfileRequest } from './dto/profile.dto';
import { UserDto, toUserDto } from './dto/user.dto';
import { UsersService } from './users.service';

@ApiTags('profile')
@ApiBearerAuth()
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ operationId: 'getMe', summary: 'Get my profile' })
  @ApiOkResponse({ type: UserDto })
  @ApiProblems(401)
  async me(@CurrentUser() caller: AuthUser): Promise<UserDto> {
    return toUserDto(await this.users.get(caller.id));
  }

  @Patch()
  @ApiOperation({ operationId: 'updateMe', summary: 'Update my profile', description: 'Email cannot be changed. Send `phone: null` to remove it.' })
  @ApiOkResponse({ type: UserDto })
  @ApiProblems(400, 401, 422)
  async update(@CurrentUser() caller: AuthUser, @Body() body: UpdateProfileRequest): Promise<UserDto> {
    return toUserDto(await this.users.update(caller.id, body));
  }

  @Put('password')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'changePassword',
    summary: 'Change my password',
    description: 'A wrong current password is 422 with `errors: [{ field: currentPassword, code: incorrect }]`. Revokes all refresh tokens.',
  })
  @ApiNoContentResponse({ description: 'Password changed.' })
  @ApiProblems(400, 401, 422)
  async changePassword(@CurrentUser() caller: AuthUser, @Body() body: ChangePasswordRequest): Promise<void> {
    await this.users.changePassword(caller.id, body);
  }
}
