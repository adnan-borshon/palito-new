import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const MAX_TEXT_LENGTH = 200;

async function fetchUpstreamTts(text: string, lang: 'bn' | 'en'): Promise<ArrayBuffer | null> {
  const encoded = encodeURIComponent(text);
  const endpoints = [
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${lang}&q=${encoded}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encoded}`,
  ];

  for (const url of endpoints) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) continue;
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > 256) return buffer;
    } catch {
      // Try next fallback endpoint
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawLang = searchParams.get('lang');
  const lang: 'bn' | 'en' = rawLang === 'en' ? 'en' : 'bn';
  const rawText = (searchParams.get('text') ?? '').replace(/\s+/g, ' ').trim();

  if (!rawText) {
    return NextResponse.json({ error: 'Missing text' }, { status: 400 });
  }
  const text = rawText.slice(0, MAX_TEXT_LENGTH);

  const audio = await fetchUpstreamTts(text, lang);
  if (!audio) {
    return NextResponse.json({ error: 'TTS unavailable' }, { status: 503 });
  }

  return new NextResponse(audio, {
    status: 200,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
