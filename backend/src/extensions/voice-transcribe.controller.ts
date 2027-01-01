import {
  BadRequestException,
  Controller,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import type { AuthRequest } from "../platform/auth.js";
import {
  VOICE_FIELD_KINDS,
  VoiceTranscribeService,
  type VoiceFieldKind,
} from "./voice-transcribe.service.js";

class TranscribeQueryDto {
  @IsOptional()
  @IsIn(["bn", "en"])
  locale?: "bn" | "en";

  @IsOptional()
  @IsIn([...VOICE_FIELD_KINDS])
  fieldKind?: VoiceFieldKind;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  fieldLabel?: string;
}

@Controller()
export class VoiceTranscribeController {
  constructor(
    @Inject(VoiceTranscribeService)
    private readonly voice: VoiceTranscribeService,
  ) {}

  @Post("ai/transcribe")
  @HttpCode(200)
  transcribe(@Req() request: AuthRequest, @Query() query: TranscribeQueryDto) {
    if (!Buffer.isBuffer(request.body)) {
      throw new BadRequestException("Unsupported audio format.");
    }
    const contentType =
      typeof request.headers["content-type"] === "string"
        ? request.headers["content-type"]
        : undefined;
    return this.voice.transcribe(request.principal, {
      audio: request.body,
      contentType,
      locale: query.locale,
      fieldKind: query.fieldKind,
      fieldLabel: query.fieldLabel,
    });
  }
}
