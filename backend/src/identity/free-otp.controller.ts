import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import type { Request, Response } from 'express';
import { Public } from '../platform/auth.js';
import { FreeOtpService } from './free-otp.service.js';
import { Sessions } from './sessions.js';

class EmailOtpRequestDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsIn(['bn', 'en'])
  locale?: 'bn' | 'en';
}

class EmailOtpVerifyDto {
  @IsUUID()
  challengeId!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(6, 12)
  code!: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Matches(/\S/)
  displayName?: string;

  @IsOptional()
  @IsIn(['bn', 'en'])
  locale?: 'bn' | 'en';
}

class TelegramOtpRequestDto {
  @IsString()
  @Matches(/^-?[0-9]{5,20}$/)
  chatId!: string;

  @IsOptional()
  @IsIn(['bn', 'en'])
  locale?: 'bn' | 'en';
}

class TelegramOtpVerifyDto {
  @IsUUID()
  challengeId!: string;

  @IsString()
  @Matches(/^-?[0-9]{5,20}$/)
  chatId!: string;

  @IsString()
  @Length(6, 12)
  code!: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Matches(/\S/)
  displayName?: string;

  @IsOptional()
  @IsIn(['bn', 'en'])
  locale?: 'bn' | 'en';
}

class StaffIdTokenDto {
  @IsString()
  @Length(1, 12000)
  idToken!: string;

  @IsOptional()
  @IsIn(['bn', 'en'])
  locale?: 'bn' | 'en';
}

class StaffEmailMfaVerifyDto {
  @IsString()
  @Length(1, 12000)
  idToken!: string;

  @IsUUID()
  challengeId!: string;

  @IsString()
  @Length(6, 12)
  code!: string;
}

class StaffTotpVerifyDto {
  @IsString()
  @Length(1, 12000)
  idToken!: string;

  @IsString()
  @Length(6, 12)
  code!: string;
}

@Controller()
export class FreeOtpController {
  constructor(
    private readonly otp: FreeOtpService,
    private readonly sessions: Sessions,
  ) {}

  private assertWebCsrfOrMobile(request: Request): boolean {
    if (this.sessions.isNativeMobileRequest(request)) return true;
    this.sessions.checkCsrf(request);
    return false;
  }

  @Public()
  @Get('auth/methods')
  methods() {
    return this.otp.authMethods();
  }

  @Public()
  @Post('auth/email-otp/request')
  @HttpCode(200)
  requestEmailOtp(@Req() request: Request, @Body() body: EmailOtpRequestDto) {
    this.assertWebCsrfOrMobile(request);
    return this.otp.requestFarmerEmailOtp(body);
  }

  @Public()
  @Post('auth/email-otp/verify')
  @HttpCode(200)
  verifyEmailOtp(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: EmailOtpVerifyDto,
  ) {
    const mobile = this.assertWebCsrfOrMobile(request);
    return this.otp.verifyFarmerEmailOtp(body, request, response, mobile);
  }

  @Public()
  @Post('auth/telegram-otp/request')
  @HttpCode(200)
  requestTelegramOtp(
    @Req() request: Request,
    @Body() body: TelegramOtpRequestDto,
  ) {
    this.assertWebCsrfOrMobile(request);
    return this.otp.requestTelegramOtp(body);
  }

  @Public()
  @Post('auth/telegram-otp/verify')
  @HttpCode(200)
  verifyTelegramOtp(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: TelegramOtpVerifyDto,
  ) {
    const mobile = this.assertWebCsrfOrMobile(request);
    return this.otp.verifyTelegramOtp(body, request, response, mobile);
  }

  @Public()
  @Post('auth/staff-mfa/status')
  @HttpCode(200)
  staffMfaStatus(@Req() request: Request, @Body() body: StaffIdTokenDto) {
    this.assertWebCsrfOrMobile(request);
    return this.otp.staffMfaStatus(body.idToken);
  }

  @Public()
  @Post('auth/staff-mfa/email/request')
  @HttpCode(200)
  requestStaffEmailMfa(@Req() request: Request, @Body() body: StaffIdTokenDto) {
    this.assertWebCsrfOrMobile(request);
    return this.otp.requestStaffEmailMfa(body.idToken, body.locale ?? 'bn');
  }

  @Public()
  @Post('auth/staff-mfa/email/verify')
  @HttpCode(200)
  verifyStaffEmailMfa(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: StaffEmailMfaVerifyDto,
  ) {
    const mobile = this.assertWebCsrfOrMobile(request);
    return this.otp.verifyStaffEmailMfa(body, request, response, mobile);
  }

  @Public()
  @Post('auth/staff-mfa/totp/setup')
  @HttpCode(200)
  setupStaffTotp(@Req() request: Request, @Body() body: StaffIdTokenDto) {
    this.assertWebCsrfOrMobile(request);
    return this.otp.setupStaffTotp(body.idToken);
  }

  @Public()
  @Post('auth/staff-mfa/totp/verify')
  @HttpCode(200)
  verifyStaffTotp(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: StaffTotpVerifyDto,
  ) {
    const mobile = this.assertWebCsrfOrMobile(request);
    return this.otp.verifyStaffTotp(body, request, response, mobile);
  }
}
