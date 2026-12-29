import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from "@nestjs/common";
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from "class-validator";
import type { AuthRequest } from "../platform/auth.js";
import { AiChatService } from "./ai-chat.service.js";

class SendAiChatMessageDto {
  @IsOptional()
  @IsUUID()
  threadId?: string;

  @IsOptional()
  @IsUUID()
  animalId?: string;

  @IsOptional()
  @IsUUID()
  mediaFileId?: string;

  @IsString()
  @Length(1, 2000)
  @Matches(/\S/)
  message!: string;

  @IsOptional()
  @IsIn(["bn", "en"])
  locale?: "bn" | "en";
}

@Controller()
export class AiChatController {
  constructor(@Inject(AiChatService) private readonly chat: AiChatService) {}

  @Get("ai/chat/threads")
  listThreads(@Req() r: AuthRequest) {
    return this.chat.listThreads(r.principal);
  }

  @Get("ai/chat/threads/:id")
  getThread(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.chat.getThread(r.principal, id);
  }

  @Post("ai/chat/messages")
  @HttpCode(200)
  sendMessage(@Req() r: AuthRequest, @Body() body: SendAiChatMessageDto) {
    return this.chat.sendMessage(r.principal, body);
  }
}
