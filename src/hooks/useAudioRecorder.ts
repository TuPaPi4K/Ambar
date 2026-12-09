import { useCallback, useEffect, useRef, useState } from 'react';

interface UseAudioRecorderResult {
  isRecording: boolean;
  elapsedSeconds: number;
  audioLevels: number[];
  hadVoiceSignal: boolean;
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<Blob | null>;
  clearError: () => void;
}

const SUPPORTED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function getPreferredMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of SUPPORTED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export function useAudioRecorder(): UseAudioRecorderResult {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(() => Array(16).fill(0.15));
  const [hadVoiceSignal, setHadVoiceSignal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const peakLevelRef = useRef(0);
  const stopResolveRef = useRef<((blob: Blob | null) => void) | null>(null);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevels(Array(16).fill(0.15));
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const startRecording = useCallback(async () => {
    setError(null);
    setHadVoiceSignal(false);
    peakLevelRef.current = 0;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Tu navegador no soporta grabación de micrófono. Puedes subir un archivo de audio o escribir tu nota.');
      return;
    }

    cleanupMedia();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = getPreferredMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        cleanupMedia();
        setIsRecording(false);
        setError('Ocurrió un error al capturar el audio del micrófono. Intenta grabar nuevamente.');
        if (stopResolveRef.current) {
          stopResolveRef.current(null);
          stopResolveRef.current = null;
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = chunksRef.current.length > 0 ? new Blob(chunksRef.current, { type: finalMime }) : null;
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        cleanupMedia();
        setIsRecording(false);
        if (stopResolveRef.current) {
          stopResolveRef.current(blob);
          stopResolveRef.current = null;
        }
      };

      // Live audio level meter via Web Audio API
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const freqData = new Uint8Array(analyser.frequencyBinCount);

          const tick = () => {
            analyser.getByteFrequencyData(freqData);
            const bars: number[] = [];
            let frameMax = 0;
            for (let i = 0; i < 16; i += 1) {
              const val = freqData[i] ?? 0;
              if (val > frameMax) frameMax = val;
              bars.push(Math.max(0.15, Math.min(1, val / 180)));
            }
            if (frameMax > peakLevelRef.current) {
              peakLevelRef.current = frameMax;
              if (frameMax >= 18) {
                setHadVoiceSignal(true);
              }
            }
            setAudioLevels(bars);
            rafRef.current = window.requestAnimationFrame(tick);
          };
          rafRef.current = window.requestAnimationFrame(tick);
        }
      } catch {
        // Level meter is decorative enhancement; recording still proceeds
      }

      // Single self-contained recording stream avoids fragmented WebM chunk headers across browsers
      recorder.start();
      setElapsedSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      cleanupMedia();
      setIsRecording(false);
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        setError('Permiso de micrófono denegado. Habilítalo en tu navegador o usa la opción de escribir/subir audio.');
      } else {
        setError('No se pudo acceder al micrófono. Verifica que esté conectado o sube un archivo de audio.');
      }
    }
  }, [cleanupMedia]);

  const stopRecording = useCallback(async (): Promise<Blob | null> => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanupMedia();
      setIsRecording(false);
      return null;
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (blob: Blob | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(safetyTimer);
        stopResolveRef.current = null;
        resolve(blob);
      };
      const safetyTimer = window.setTimeout(() => {
        cleanupMedia();
        setIsRecording(false);
        finish(null);
      }, 3000);
      stopResolveRef.current = finish;
      try {
        recorder.stop();
      } catch {
        cleanupMedia();
        setIsRecording(false);
        finish(null);
      }
    });
  }, [cleanupMedia]);

  const clearError = useCallback(() => setError(null), []);

  return {
    isRecording,
    elapsedSeconds,
    audioLevels,
    hadVoiceSignal,
    error,
    startRecording,
    stopRecording,
    clearError,
  };
}
