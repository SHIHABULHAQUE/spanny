import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public } from '@spanny/core';
import { Request } from 'express';
import { AuthService } from './auth.service';
import {
  AuthTokensResponse,
  ErrorResponse,
  LoginResponse,
  MessageResponse,
  RefreshTokenDto,
  SendOtpDto,
  SendOtpResponse,
  UserResponse,
  VerifyOtpDto,
} from './dto/auth.dto';
import { ClientMeta, SessionsService } from './sessions.service';

/** Login for both apps: /v1/auth/* */
@ApiTags('Auth (mobile + OTP)')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
  ) {}

  @Public()
  @Post('otp/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Step 1: send OTP to a mobile number',
    description:
      'Rate limits: one OTP per 120 s per number (OTP_COOLDOWN), max 3 per 30 min (OTP_SEND_LIMIT). ' +
      'In development the OTP is always 1111 and no SMS is sent.',
  })
  @ApiOkResponse({ type: SendOtpResponse })
  @ApiBadRequestResponse({ type: ErrorResponse, description: 'Invalid phone or app' })
  @ApiTooManyRequestsResponse({
    type: ErrorResponse,
    description: 'OTP_COOLDOWN or OTP_SEND_LIMIT',
  })
  sendOtp(@Body() dto: SendOtpDto, @Req() req: Request) {
    return this.auth.sendOtp(dto, req.ip);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Step 2: verify OTP and log in (creates the account on first login)',
    description: 'OTP is valid for 5 minutes and allows 5 attempts.',
  })
  @ApiOkResponse({ type: LoginResponse })
  @ApiBadRequestResponse({
    type: ErrorResponse,
    description: 'OTP_INVALID (with attemptsLeft) or OTP_EXPIRED',
  })
  @ApiTooManyRequestsResponse({ type: ErrorResponse, description: 'OTP_ATTEMPTS_EXCEEDED' })
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'ACCOUNT_BLOCKED' })
  verifyOtp(@Body() dto: VerifyOtpDto, @Req() req: Request) {
    return this.auth.verifyOtp(dto, { ...clientMeta(req), deviceName: dto.deviceName });
  }

  @Public()
  @Post('token/refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get a new access token when the old one expires (401)',
    description:
      'Returns a NEW refreshToken as well; replace the stored one. Reusing an old refresh token ' +
      'ends the session (SESSION_INVALID) and the user must log in again.',
  })
  @ApiOkResponse({ type: AuthTokensResponse })
  @ApiUnauthorizedResponse({
    type: ErrorResponse,
    description: 'SESSION_INVALID → go to login screen',
  })
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    return this.sessions.refresh(dto.refreshToken, clientMeta(req));
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current logged-in user (customer or provider)' })
  @ApiOkResponse({ type: UserResponse })
  @ApiUnauthorizedResponse({ type: ErrorResponse })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Log out this device (access and refresh tokens stop working)' })
  @ApiOkResponse({ type: MessageResponse })
  @ApiUnauthorizedResponse({ type: ErrorResponse })
  async logout(@CurrentUser() user: AuthUser): Promise<MessageResponse> {
    await this.sessions.revoke(user.sessionId, 'LOGOUT');
    return { message: 'Logged out' };
  }
}

function clientMeta(req: Request): ClientMeta {
  return { ip: req.ip, userAgent: req.headers['user-agent'] };
}
