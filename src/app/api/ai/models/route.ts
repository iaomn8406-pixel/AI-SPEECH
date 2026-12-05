import { NextResponse } from 'next/server';
import { AIProviderFactory } from '@/lib/ai/providers/factory';
import { MODEL_RECOMMENDATIONS } from '@/lib/ai/providers/recommendations';
import { requireUser } from '@/lib/api/guard';

export async function GET() {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  return NextResponse.json({
    providers: AIProviderFactory.getAvailableProvidersConfig(),
    models: await AIProviderFactory.listAllModels(),
    recommendations: MODEL_RECOMMENDATIONS,
  });
}
