import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, Public } from '../common/auth/auth.decorators';
import { ApiProblems } from '../common/problem/problem.docs';
import { AuthService } from './auth.service';
import { AuthResultDto, LoginRequest, RefreshRequest, RegisterRequest, TokenPairDto } from './dto/auth.dto';
import { LoginThrottlerGuard } from './login-throttler.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({
    operationId: 'register',
    summary: 'Create a customer account',
    description: 'Hashes the password (argon2id), stores the user with role `customer`, publishes `user.registered` and logs the user in. 409 `email-taken`.',
  })
  @ApiCreatedResponse({ type: AuthResultDto })
  @ApiProblems(400, 409, 422)
  register(@Body() body: RegisterRequest, @Req() req: Request): Promise<AuthResultDto> {
    return this.auth.register(body, String(req.id));
  }

  @Public()
  @UseGuards(LoginThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'login',
    summary: 'Log in with email and password',
    description: 'Rate-limited (5 attempts per minute per IP and email). 401 `invalid-credentials` for an unknown email and a wrong password alike.',
  })
  @ApiOkResponse({ type: AuthResultDto })
  @ApiProblems(400, 401, 422, 429)
  login(@Body() body: LoginRequest): Promise<AuthResultDto> {
    return this.auth.login(body);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'refreshTokens',
    summary: 'Get a new access token',
    description: 'Exchanges a valid refresh token for a new pair; the old refresh token is revoked. 401 `invalid-refresh-token`.',
  })
  @ApiOkResponse({ type: TokenPairDto })
  @ApiProblems(400, 401, 422)
  refresh(@Body() body: RefreshRequest): Promise<TokenPairDto> {
    return this.auth.refresh(body.refreshToken);
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ operationId: 'logout', summary: 'Log out (revoke the refresh token)', description: 'Idempotent.' })
  @ApiNoContentResponse({ description: 'Logged out.' })
  @ApiProblems(400, 401, 422)
  async logout(@CurrentUser() user: AuthUser, @Body() body: RefreshRequest): Promise<void> {
    await this.auth.logout(user.id, body.refreshToken);
  }
}
