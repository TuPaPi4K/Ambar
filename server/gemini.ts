import { GoogleGenAI, Type } from '@google/genai';
import type { AISettings, DraftEntry, WritingMode } from '../src/types.ts';

type GeminiApiVersion = 'v1beta' | 'v1';

interface ModelAttempt {
  model: string;
  apiVersion: GeminiApiVersion;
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
      'Falta la clave GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets (y vuelve a publicar) para usar las funciones de IA.'
    );
  }
  return apiKey;
}

function getAiClient(apiVersion: GeminiApiVersion = 'v1beta'): GoogleGenAI {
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

function isModelOrVersionNotFoundError(err: unknown): boolean {
  const maybeErr = err as { status?: number; message?: string } | null;
  if (maybeErr?.status === 404) return true;
  const msg = maybeErr?.message ?? (err instanceof Error ? err.message : String(err));
  return (
    msg.includes('NOT_FOUND') ||
    msg.includes('"code":404') ||
    msg.includes('is not found for API version') ||
    msg.includes('not supported for generateContent')
  );
}

async function generateContentWithFallback(
  attempts: ModelAttempt[],
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const ai = getAiClient(attempt.apiVersion);
      return await ai.models.generateContent({
        ...request,
        model: attempt.model,
      });
    } catch (err) {
      lastError = err;
      const hasNext = i < attempts.length - 1;
      if (hasNext && isModelOrVersionNotFoundError(err)) {
        console.warn(
          `Gemini model ${attempt.model} (${attempt.apiVersion}) returned 404/NOT_FOUND, trying fallback...`
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export function formatGeminiError(
  err: unknown,
  fallbackMessage = 'Error al comunicarse con Gemini.'
): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err || fallbackMessage);
  if (rawMessage.includes('GEMINI_API_KEY')) {
    return { status: 503, message: rawMessage };
  }

  let parsedCode: number | undefined = (err as { status?: number } | null)?.status;
  let parsedStatus: string | undefined;
  let parsedMessage = rawMessage;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const payload = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (payload?.error) {
        parsedCode = payload.error.code ?? parsedCode;
        parsedStatus = payload.error.status;
        parsedMessage = payload.error.message || parsedMessage;
      }
    } catch {
      // Keep original message if not JSON
    }
  }

  if (
    parsedCode === 403 ||
    parsedStatus === 'PERMISSION_DENIED' ||
    parsedMessage.includes('API_KEY_INVALID') ||
    parsedMessage.includes('API key not valid')
  ) {
    return {
      status: parsedCode === 403 ? 403 : 400,
      message: `La clave de Gemini no tiene permisos o es inválida. Verifica tu clave en Settings > Secrets. (${parsedMessage})`,
    };
  }

  if (parsedCode === 429 || parsedStatus === 'RESOURCE_EXHAUSTED') {
    return {
      status: 429,
      message: `Se alcanzó el límite de cuota de Gemini (429). Revisa tu plan o clave en Settings > Secrets. (${parsedMessage})`,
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

function normalizeMimeType(rawMime: string): string {
  const base = rawMime.split(';')[0]?.trim().toLowerCase() || 'audio/webm';
  if (base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/wave' || base === 'audio/x-wav') return 'audio/wav';
  if (base === 'video/webm') return 'audio/webm';
  return base;
}

export async function transcribeAudioBuffer(audioBuffer: Buffer, rawMimeType: string): Promise<string> {
  const mimeType = normalizeMimeType(rawMimeType);
  const base64Audio = audioBuffer.toString('base64');

  const response = await generateContentWithFallback(
    [
      { model: 'gemini-3.5-transcribe', apiVersion: 'v1beta' },
      { model: 'gemini-4-hydrogen', apiVersion: 'v1beta' },
      { model: 'gemini-4-hydrogen', apiVersion: 'v1' },
    ],
    {
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
          {
            text:
              'Transcribe literalmente en español únicamente las palabras habladas que se escuchen con claridad en este audio. ' +
              'Conserva términos técnicos en inglés si el hablante los pronuncia. ' +
              'NO inventes, supongas ni completes frases que no se escuchen en la grabación. ' +
              'Si el audio es solo silencio, ruido de fondo o voz inaudible, responde exactamente con: [SIN_VOZ]',
          },
        ],
      },
    }
  );

  const transcript = (response.text ?? '').trim();
  const normalized = transcript.replace(/[\[\].¡!¿?\s]/g, '').toUpperCase();
  if (!transcript || normalized === 'SIN_VOZ' || normalized === 'SINAUDIO' || normalized === 'SILENCIO') {
    throw new Error(
      'No se detectó voz comprensible en la grabación (solo silencio o ruido). Verifica tu micrófono o habla más cerca.'
    );
  }
  return transcript;
}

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

  const response = await generateContentWithFallback(
    [
      { model: 'gemini-4-hydrogen', apiVersion: 'v1beta' },
      { model: 'gemini-4-hydrogen', apiVersion: 'v1' },
    ],
    {
      contents: `Relato de la jornada:\n"""\n${transcript}\n"""`,
      config: {
        systemInstruction: systemParts.join('\n\n'),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'Título técnico conciso de la jornada (máximo 10 palabras).',
            },
            hours: {
              type: Type.NUMBER,
              description: 'Cantidad de horas trabajadas en la jornada (ej. 6.5).',
            },
            activities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Lista de 2 a 5 actividades realizadas durante el día.',
            },
            technologies: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Tecnologías, frameworks o herramientas usadas en la jornada.',
            },
            keyLearning: {
              type: Type.STRING,
              description: 'Aprendizaje clave o lección técnica obtenida hoy en 1 o 2 oraciones.',
            },
          },
          required: ['title', 'hours', 'activities', 'technologies', 'keyLearning'],
        },
      },
    }
  );

  const jsonStr = (response.text ?? '{}').trim();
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

  const response = await generateContentWithFallback(
    [
      { model: 'gemini-4-hydrogen', apiVersion: 'v1beta' },
      { model: 'gemini-4-hydrogen', apiVersion: 'v1' },
    ],
    {
      contents: `${contextLines ? `${contextLines}\n\n` : ''}Registros de la bitácora:\n\n${digest}`,
      config: {
        systemInstruction:
          'Eres el redactor de informes de pasantías de Ambar. Redacta un Resumen Ejecutivo claro y profesional en español ' +
          'para el tutor académico o supervisor, basado EXCLUSIVAMENTE en los registros proporcionados (sin inventar datos ni métricas). ' +
          'Usa exactamente este formato limpio en texto/Markdown sencillo:\n' +
          '1. Un párrafo breve (3-4 líneas) sintetizando el avance global y foco técnico del período.\n' +
          '2. Una lista de 3 viñetas con "- " destacando los logros técnicos y aprendizajes clave consolidados.',
      },
    }
  );

  const summary = (response.text ?? '').trim();
  if (!summary) {
    throw new Error('Gemini no devolvió contenido para el resumen ejecutivo.');
  }
  return summary;
}

