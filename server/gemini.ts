import { GoogleGenAI, type Interactions } from '@google/genai';
import type { AISettings, DraftEntry, WritingMode } from '../src/types.ts';

type GeminiApiVersion = 'v1beta' | 'v1';

interface ModelAttempt {
  model: string;
  apiVersion: GeminiApiVersion;
  timeoutMs: number;
}

const DEFAULT_MAIN_MODEL = 'gemini-4-hydrogen';
const DEFAULT_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const DEFAULT_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

export function getConfiguredGeminiModels(): {
  mainModel: string;
  transcribeModel: string;
  fallbackModels: string[];
} {
  const mainModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_MAIN_MODEL;
  const transcribeModel = process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || DEFAULT_TRANSCRIBE_MODEL;
  const customFallbacks = process.env.GEMINI_FALLBACK_MODELS?.trim();
  const fallbackModels = customFallbacks
    ? customFallbacks
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean)
    : [...DEFAULT_FALLBACK_MODELS];
  return { mainModel, transcribeModel, fallbackModels };
}

function uniqueModelList(models: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of models) {
    if (!m || seen.has(m)) continue;
    seen.add(m);
    out.push(m);
  }
  return out;
}

function getTextModelAttempts(): ModelAttempt[] {
  const { mainModel, fallbackModels } = getConfiguredGeminiModels();
  const orderedModels = uniqueModelList([
    mainModel,
    ...(mainModel !== DEFAULT_MAIN_MODEL ? [DEFAULT_MAIN_MODEL] : []),
    ...fallbackModels,
  ]);
  return orderedModels.map((model, idx) => ({
    model,
    apiVersion: 'v1',
    timeoutMs: idx === 0 ? 15_000 : 20_000,
  }));
}

function getAudioTranscribeAttempts(): ModelAttempt[] {
  const { mainModel, transcribeModel, fallbackModels } = getConfiguredGeminiModels();
  const orderedModels = uniqueModelList([
    transcribeModel,
    mainModel,
    ...(mainModel !== DEFAULT_MAIN_MODEL ? [DEFAULT_MAIN_MODEL] : []),
    ...fallbackModels,
  ]);
  return orderedModels.map((model, idx) => ({
    model,
    // Multimodal audio + text array input in Interactions API requires v1beta
    apiVersion: 'v1beta',
    timeoutMs: idx === 0 ? 25_000 : 25_000,
  }));
}

function resolveApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  const apiKey = candidates
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .find((v) => v.length > 0 && v !== 'MY_GEMINI_API_KEY');

  if (!apiKey) {
    throw new Error(
      'Falta la clave GEMINI_API_KEY en el servidor. Configúrala en .env o Settings > Secrets para usar las funciones de IA.'
    );
  }
  return apiKey;
}

function getAiClient(apiVersion: GeminiApiVersion = 'v1'): GoogleGenAI {
  const apiKey = resolveApiKey();
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorMeta(err: unknown): { status?: number; codeStatus?: string; message: string } {
  const maybeErr = err as { status?: number; name?: string; message?: string } | null;
  const rawMessage = maybeErr?.message ?? (err instanceof Error ? err.message : String(err || ''));
  let status = maybeErr?.status;
  let codeStatus: string | undefined;
  let message = rawMessage;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const payload = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (payload?.error) {
        status = payload.error.code ?? status;
        codeStatus = payload.error.status;
        message = payload.error.message || message;
      }
    } catch {
      // Keep original message if not JSON
    }
  }

  return { status, codeStatus, message };
}

export function isVersionMismatchError(err: unknown): boolean {
  const { status, codeStatus, message } = extractErrorMeta(err);
  return (
    status === 404 ||
    codeStatus === 'NOT_FOUND' ||
    message.includes('NOT_FOUND') ||
    message.includes('"code":404') ||
    message.includes('is not found for API version') ||
    message.includes('available in v1beta') ||
    message.includes('not supported')
  );
}

export function shouldFallbackGeminiError(err: unknown): boolean {
  const { status, codeStatus, message } = extractErrorMeta(err);
  if (
    status === 403 ||
    codeStatus === 'PERMISSION_DENIED' ||
    message.includes('API_KEY_INVALID') ||
    message.includes('API key not valid') ||
    message.includes('GEMINI_API_KEY')
  ) {
    return false;
  }

  if (isVersionMismatchError(err)) return true;

  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }

  if (
    codeStatus === 'UNAVAILABLE' ||
    codeStatus === 'RESOURCE_EXHAUSTED' ||
    codeStatus === 'DEADLINE_EXCEEDED' ||
    codeStatus === 'INTERNAL'
  ) {
    return true;
  }

  const lower = message.toLowerCase();
  const errName = (err as { name?: string } | null)?.name ?? '';
  return (
    errName === 'RequestTimeoutError' ||
    errName === 'TimeoutError' ||
    lower.includes('high demand') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  );
}

async function createInteractionWithFallback(
  attempts: ModelAttempt[],
  buildRequest: (
    attempt: ModelAttempt
  ) => Omit<Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming, 'model'>
) {
  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const versionsToTry: GeminiApiVersion[] =
      attempt.apiVersion === 'v1' ? ['v1', 'v1beta'] : [attempt.apiVersion];

    for (let v = 0; v < versionsToTry.length; v++) {
      const apiVersion = versionsToTry[v];
      try {
        const ai = getAiClient(apiVersion);
        return await ai.interactions.create(
          {
            ...buildRequest({ ...attempt, apiVersion }),
            model: attempt.model,
            store: false,
          },
          {
            timeout_ms: attempt.timeoutMs,
            retries: { strategy: 'none' },
          }
        );
      } catch (err) {
        lastError = err;
        const canRetryBetaForSameModel = v < versionsToTry.length - 1 && isVersionMismatchError(err);
        if (canRetryBetaForSameModel) {
          console.warn(`Gemini model ${attempt.model} failed on ${apiVersion}, retrying on v1beta...`);
          continue;
        }
        break;
      }
    }

    const hasNextModel = i < attempts.length - 1;
    if (hasNextModel && shouldFallbackGeminiError(lastError)) {
      const { message } = extractErrorMeta(lastError);
      console.warn(`Gemini model ${attempt.model} failed (${message.slice(0, 120)}), switching to fallback model...`);
      continue;
    }
    throw lastError;
  }
  throw lastError;
}

export function formatGeminiError(
  err: unknown,
  fallbackMessage = 'Error al comunicarse con Gemini.'
): { status: number; message: string } {
  const { status: parsedCode, codeStatus: parsedStatus, message: parsedMessage } = extractErrorMeta(err);
  if (parsedMessage.includes('GEMINI_API_KEY')) {
    return { status: 503, message: parsedMessage };
  }

  if (
    parsedCode === 403 ||
    parsedStatus === 'PERMISSION_DENIED' ||
    parsedMessage.includes('API_KEY_INVALID') ||
    parsedMessage.includes('API key not valid')
  ) {
    return {
      status: parsedCode === 403 ? 403 : 400,
      message: `La clave de Gemini no tiene permisos o es inválida. Verifica tu clave en .env o Settings > Secrets. (${parsedMessage})`,
    };
  }

  if (parsedCode === 429 || parsedStatus === 'RESOURCE_EXHAUSTED') {
    return {
      status: 429,
      message: `Se alcanzó el límite de cuota de Gemini (429). Revisa tu plan o intenta en unos momentos. (${parsedMessage})`,
    };
  }

  if (
    parsedCode === 503 ||
    parsedStatus === 'UNAVAILABLE' ||
    parsedMessage.toLowerCase().includes('high demand')
  ) {
    return {
      status: 503,
      message:
        'Los modelos de Gemini están experimentando alta demanda temporal en este momento. Intenta de nuevo en unos segundos.',
    };
  }

  const errName = (err as { name?: string } | null)?.name ?? '';
  if (
    parsedCode === 504 ||
    parsedStatus === 'DEADLINE_EXCEEDED' ||
    errName === 'RequestTimeoutError' ||
    errName === 'TimeoutError' ||
    parsedMessage.toLowerCase().includes('timed out')
  ) {
    return {
      status: 504,
      message: 'Gemini tardó demasiado en responder. Intenta de nuevo en unos segundos.',
    };
  }

  if (parsedCode === 404 || parsedStatus === 'NOT_FOUND') {
    return {
      status: 404,
      message: `Modelo de Gemini no disponible (404): ${parsedMessage}`,
    };
  }

  return {
    status: parsedCode && parsedCode >= 400 && parsedCode < 600 ? parsedCode : 500,
    message: parsedMessage || fallbackMessage,
  };
}

function getModeInstructions(mode: WritingMode): string {
  switch (mode) {
    case 'literal':
      return (
        'Modo TRANSCRIPCIÓN LITERAL: Respeta las palabras exactas y el tono personal del pasante. ' +
        'No reescribas las frases ni agregues jerga técnica que no haya sido mencionada; solo separa claramente el relato en los campos del esquema.'
      );
    case 'ejecutivo':
      return (
        'Modo RESUMEN EJECUTIVO: Sintetiza la jornada en viñetas cortas, directas y orientadas a entregables e impacto para el tutor académico y de empresa.'
      );
    case 'tecnico':
    default:
      return (
        'Modo REDACCIÓN TÉCNICA PROFESIONAL: Limpia muletillas, redacta cada actividad en tercera persona o sustantivo técnico (ej. "Implementación de...", "Configuración de..."), ' +
        'con vocabulario preciso de ingeniería y orientación a informe formal de pasantías.'
      );
  }
}

export function normalizeMimeType(rawMime: string): string {
  const base = rawMime.split(';')[0]?.trim().toLowerCase() || 'audio/webm';
  if (base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/wave' || base === 'audio/x-wav') return 'audio/wav';
  if (base === 'video/webm') return 'audio/webm';
  return base;
}

const TRANSCRIPTION_PROMPT =
  'Transcribe literalmente en español únicamente las palabras habladas que se escuchen con claridad en este audio. ' +
  'Conserva términos técnicos en inglés si el hablante los pronuncia. ' +
  'NO inventes, supongas ni completes frases que no se escuchen en la grabación. ' +
  'Si el audio es solo silencio, ruido de fondo o voz inaudible, responde exactamente con: [SIN_VOZ]';

export async function transcribeAudioBuffer(
  audioBuffer: Buffer,
  rawMimeType: string,
  mode: WritingMode = 'tecnico'
): Promise<string> {
  const mimeType = normalizeMimeType(rawMimeType);
  const base64Audio = audioBuffer.toString('base64');

  const interaction = await createInteractionWithFallback(getAudioTranscribeAttempts(), (attempt) => {
    const isDedicatedTranscribe = attempt.model.includes('transcribe');
    if (isDedicatedTranscribe) {
      return {
        input: [
          {
            type: 'audio',
            mime_type: mimeType,
            data: base64Audio,
          },
        ],
        generation_config: {
          transcription_config: {
            mode: mode === 'literal' ? 'verbatim' : 'smart',
          },
        },
      };
    }

    return {
      input: [
        {
          type: 'audio',
          mime_type: mimeType,
          data: base64Audio,
        },
        {
          type: 'text',
          text: TRANSCRIPTION_PROMPT,
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
    };
  });

  const transcript = (interaction.output_text ?? '').trim();
  const normalized = transcript.replace(/[\[\].¡!¿?\s]/g, '').toUpperCase();
  if (!transcript || normalized === 'SIN_VOZ' || normalized === 'SINAUDIO' || normalized === 'SILENCIO') {
    throw new Error(
      'No se detectó voz comprensible en la grabación (solo silencio o ruido). Verifica tu micrófono o habla más cerca.'
    );
  }
  return transcript;
}

const DRAFT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Título técnico conciso de la jornada (máximo 10 palabras).',
    },
    hours: {
      type: 'number',
      description: 'Cantidad de horas trabajadas en la jornada (ej. 6.5).',
    },
    activities: {
      type: 'array',
      items: { type: 'string' },
      description: 'Lista de 2 a 5 actividades realizadas durante el día.',
    },
    technologies: {
      type: 'array',
      items: { type: 'string' },
      description: 'Tecnologías, frameworks o herramientas usadas en la jornada.',
    },
    keyLearning: {
      type: 'string',
      description: 'Aprendizaje clave o lección técnica obtenida hoy en 1 o 2 oraciones.',
    },
  },
  required: ['title', 'hours', 'activities', 'technologies', 'keyLearning'],
};

export async function structureTranscript(
  transcript: string,
  settings: AISettings,
  entryDate: string
): Promise<DraftEntry> {
  const systemParts = [
    'Eres el asistente de redacción técnica de "Ambar", una bitácora diaria de pasantías profesionales.',
    'REGLA ESTRICTA DE FIDELIDAD: Usa EXCLUSIVAMENTE los hechos, actividades, herramientas y aprendizajes mencionados en el relato proporcionado. Prohibido inventar tareas, tecnologías, proyectos o detalles que el usuario no haya dicho.',
    getModeInstructions(settings.mode),
    settings.detectTechnologies
      ? 'Extrae en "technologies" únicamente tecnologías, lenguajes, frameworks, bases de datos o herramientas mencionadas explícitamente en el relato (máximo 6).'
      : 'Deja el arreglo "technologies" vacío ([]).',
    settings.customPrompt
      ? `Instrucciones adicionales del usuario: ${settings.customPrompt}`
      : '',
    'Si el usuario menciona cuántas horas trabajó, usa ese número decimal exacto en "hours" (por ejemplo 6.5). Si no menciona horas, devuelve 0 sin inventar una jornada.',
  ].filter(Boolean);

  const interaction = await createInteractionWithFallback(getTextModelAttempts(), () => ({
    input: `Relato de la jornada:\n"""\n${transcript}\n"""`,
    system_instruction: systemParts.join('\n\n'),
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: DRAFT_RESPONSE_SCHEMA,
    },
  }));

  const jsonStr = (interaction.output_text ?? '{}').trim();
  const parsed = JSON.parse(jsonStr) as {
    title?: string;
    hours?: number;
    activities?: string[];
    technologies?: string[];
    keyLearning?: string;
  };

  const hoursNum = Number(parsed.hours);
  const clampedHours = Number.isFinite(hoursNum) && hoursNum >= 0 ? Math.min(24, Math.round(hoursNum * 100) / 100) : 0;

  return {
    entryDate,
    title: (parsed.title || 'Jornada de pasantía').trim(),
    hours: clampedHours,
    activities: Array.isArray(parsed.activities) && parsed.activities.length > 0
      ? parsed.activities.map((a) => String(a).trim()).filter(Boolean)
      : [transcript],
    technologies: settings.detectTechnologies && Array.isArray(parsed.technologies)
      ? parsed.technologies.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [],
    keyLearning: (parsed.keyLearning || 'Consolidación práctica del flujo de trabajo diario.').trim(),
    rawTranscript: settings.saveRawTranscript ? transcript : '',
    writingMode: settings.mode,
  };
}

export async function generateExecutiveSummary(params: {
  entries: Array<{
    entryDate: string;
    title: string;
    hours: number;
    activities: string[];
    technologies: string[];
    keyLearning: string;
  }>;
  settings: AISettings;
  fromDate?: string;
  toDate?: string;
}): Promise<string> {
  const digest = params.entries
    .map((e) => {
      const techStr = e.technologies.length > 0 ? ` [${e.technologies.join(', ')}]` : '';
      const hoursStr = params.settings.trackHours ? ` (${e.hours.toFixed(1)} h)` : '';
      const acts = e.activities.map((a) => `  - ${a}`).join('\n');
      return `* ${e.entryDate}: ${e.title}${hoursStr}${techStr}\n${acts}\n  Aprendizaje: ${e.keyLearning}`;
    })
    .join('\n\n');

  const contextLines = [
    params.settings.studentName ? `Pasante: ${params.settings.studentName}` : '',
    params.settings.companyName ? `Empresa: ${params.settings.companyName}` : '',
    params.fromDate || params.toDate
      ? `Período: ${params.fromDate || 'inicio'} a ${params.toDate || 'actual'}`
      : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const interaction = await createInteractionWithFallback(getTextModelAttempts(), () => ({
    input: `${contextLines ? `${contextLines}\n\n` : ''}Registros de la bitácora:\n\n${digest}`,
    system_instruction:
      'Eres el redactor de informes de pasantías de Ambar. Redacta un Resumen Ejecutivo claro y profesional en español ' +
      'para el tutor académico o supervisor, basado EXCLUSIVAMENTE en los registros proporcionados (sin inventar datos ni métricas). ' +
      'Usa exactamente este formato limpio en texto/Markdown sencillo:\n' +
      '1. Un párrafo breve (3-4 líneas) sintetizando el avance global y foco técnico del período.\n' +
      '2. Una lista de 3 viñetas con "- " destacando los logros técnicos y aprendizajes clave consolidados.',
    generation_config: {
      thinking_level: 'low',
    },
  }));

  const summary = (interaction.output_text ?? '').trim();
  if (!summary) {
    throw new Error('Gemini no devolvió contenido para el resumen ejecutivo.');
  }
  return summary;
}
