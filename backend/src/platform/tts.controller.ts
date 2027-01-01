import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from './auth.js';

const MAX_TEXT_LENGTH = 200;

async function fetchUpstreamTts(
  text: string,
  lang: 'bn' | 'en',
): Promise<ArrayBuffer | null> {
  const encoded = encodeURIComponent(text);
  const endpoints = [
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${lang}&q=${encoded}`,
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encoded}`,
  ];
  for (const url of endpoints) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) continue;
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > 256) return buffer;
    } catch {
      // Try next upstream endpoint
    }
  }
  return null;
}

@Controller()
export class TtsController {
  @Public()
  @Get('tts')
  async synthesize(
    @Query('lang') rawLang: string | undefined,
    @Query('text') rawText: string | undefined,
    @Res() response: Response,
  ) {
    const lang: 'bn' | 'en' = rawLang === 'en' ? 'en' : 'bn';
    const text = (rawText ?? '').replace(/\s+/g, ' ').trim();
    if (!text) {
      throw new BadRequestException('Missing text');
    }
    const audio = await fetchUpstreamTts(text.slice(0, MAX_TEXT_LENGTH), lang);
    if (!audio) {
      throw new ServiceUnavailableException('Voice audio is temporarily unavailable');
    }
    response.setHeader('Cache-Control', 'private, max-age=3600');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.type('audio/mpeg').send(Buffer.from(audio));
  }
}
