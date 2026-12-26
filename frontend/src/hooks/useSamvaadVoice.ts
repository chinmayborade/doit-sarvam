import { useCallback, useEffect, useRef, useState } from 'react';

export interface SamvaadTranscriptItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface SamvaadStartContext {
  userId: string;
  userName: string;
  taskTitle: string;
  planGoal: string;
  plannedMinutes: number;
  elapsedMinutes: number;
  nextTask: string;
  language: string;
  coachPersona?: string;
}

function buildWsUrl(ctx: SamvaadStartContext): string {
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  let baseOrigin: string;
  if (!isLocalHost && !envBase.startsWith('https://')) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    baseOrigin = `${proto}//${window.location.host}`;
  } else {
    const httpBase = envBase || 'http://localhost:8000';
    baseOrigin = httpBase.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:').replace(/\/$/, '');
  }

  const params = new URLSearchParams({
    user_id: ctx.userId || 'guest',
    user_name: ctx.userName || 'Builder',
    task_title: ctx.taskTitle,
    plan_goal: ctx.planGoal,
    planned_minutes: String(ctx.plannedMinutes),
    elapsed_minutes: String(ctx.elapsedMinutes),
    next_task: ctx.nextTask,
    language: ctx.language,
    coach_persona: ctx.coachPersona || 'hinglish_buddy',
  });
  return `${baseOrigin}/api/focus/voice/ws?${params.toString()}`;
}

function downsampleToInt16(input: Float32Array, inputRate: number, targetRate = 16000): Int16Array {
  if (inputRate <= targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / targetRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const idx = Math.floor(i * ratio);
    const s = Math.max(-1, Math.min(1, input[idx]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function useSamvaadVoice(onTranscript?: (item: SamvaadTranscriptItem) => void) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [isAgentSpeaking, setIsAgentSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const inputLevelRef = useRef<number>(0);
  const outputLevelRef = useRef<number>(0);
  const speakTimerRef = useRef<number | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const cleanup = useCallback(() => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    try {
      void captureCtxRef.current?.close();
    } catch {
      // ignore
    }
    captureCtxRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    try {
      void playbackCtxRef.current?.close();
    } catch {
      // ignore
    }
    playbackCtxRef.current = null;
    nextPlayTimeRef.current = 0;
    inputLevelRef.current = 0;
    outputLevelRef.current = 0;
    if (speakTimerRef.current) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    setIsAgentSpeaking(false);

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setStatus('idle');
    setInteractionId(null);
  }, []);

  const playPcmChunk = useCallback((base64Pcm: string, sampleRate = 16000) => {
    try {
      if (!playbackCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        playbackCtxRef.current = new AudioCtx({ sampleRate });
        nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
      }
      const ctx = playbackCtxRef.current;
      const binary = atob(base64Pcm);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const int16 = new Int16Array(bytes.buffer);
      const float32 = new Float32Array(int16.length);
      let sumSq = 0;
      for (let i = 0; i < int16.length; i++) {
        const sample = int16[i] / 0x8000;
        float32[i] = sample;
        sumSq += sample * sample;
      }
      const rms = Math.min(1, Math.sqrt(sumSq / Math.max(1, int16.length)) * 3.8);
      outputLevelRef.current = Math.max(rms, outputLevelRef.current * 0.65);

      const buffer = ctx.createBuffer(1, float32.length, sampleRate);
      buffer.getChannelData(0).set(float32);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
      source.start(startAt);
      nextPlayTimeRef.current = startAt + buffer.duration;

      setIsAgentSpeaking(true);
      const remainingMs = Math.max(160, (nextPlayTimeRef.current - ctx.currentTime) * 1000 + 120);
      if (speakTimerRef.current) window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = window.setTimeout(() => {
        outputLevelRef.current = 0;
        setIsAgentSpeaking(false);
      }, remainingMs);
    } catch {
      // ignore individual audio frame decode errors
    }
  }, []);

  const startCall = useCallback(
    async (ctx: SamvaadStartContext) => {
      cleanup();
      setError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Microphone access is not supported in this browser.');
        return;
      }

      setStatus('connecting');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        streamRef.current = stream;

        const ws = new WebSocket(buildWsUrl(ctx));
        ws.binaryType = 'arraybuffer';
        wsRef.current = ws;

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as {
              type: string;
              interaction_id?: string;
              role?: 'user' | 'assistant';
              content?: string;
              pcm_base64?: string;
              sample_rate?: number;
              message?: string;
            };
            if (msg.type === 'connected') {
              setStatus('connected');
              setInteractionId(msg.interaction_id ?? null);
            } else if (msg.type === 'transcript' && msg.content) {
              onTranscriptRef.current?.({
                id: crypto.randomUUID(),
                role: msg.role === 'user' ? 'user' : 'assistant',
                content: msg.content,
              });
            } else if (msg.type === 'audio' && msg.pcm_base64) {
              playPcmChunk(msg.pcm_base64, msg.sample_rate || 16000);
            } else if (msg.type === 'error') {
              setError(msg.message || 'Voice agent connection failed.');
              cleanup();
            }
          } catch {
            // ignore non-json frames
          }
        };

        ws.onerror = () => {
          setError('Could not connect to Pipecat + Sarvam voice agent.');
          cleanup();
        };

        ws.onclose = () => {
          cleanup();
        };

        ws.onopen = () => {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const audioCtx = new AudioCtx();
          captureCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const processor = audioCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (ev) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            const input = ev.inputBuffer.getChannelData(0);
            let sumSq = 0;
            for (let i = 0; i < input.length; i += 4) {
              sumSq += input[i] * input[i];
            }
            const rms = Math.min(1, Math.sqrt(sumSq / Math.max(1, input.length / 4)) * 4.5);
            inputLevelRef.current = rms;
            const pcm16 = downsampleToInt16(input, audioCtx.sampleRate, 16000);
            ws.send(pcm16.buffer);
          };

          source.connect(processor);
          processor.connect(audioCtx.destination);
        };
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Microphone permission denied.');
        cleanup();
      }
    },
    [cleanup, playPcmChunk]
  );

  useEffect(() => cleanup, [cleanup]);

  return {
    status,
    error,
    interactionId,
    isAgentSpeaking,
    inputLevelRef,
    outputLevelRef,
    startCall,
    stopCall: cleanup,
  };
}
