import { useCallback, useRef, useState } from 'react';
import { apiFetch, apiFetchBlob } from '../lib/api';
import type { CoachPersona, SupportedLanguage } from '../context/PreferencesContext';

interface UseVoiceOptions {
  language: SupportedLanguage;
  coachPersona?: CoachPersona;
  isDemoMode: boolean;
  onTranscript: (text: string) => void;
}

export function useVoice({
  language,
  coachPersona = 'hinglish_buddy',
  isDemoMode,
  onTranscript,
}: UseVoiceOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());

  const startRecording = useCallback(async () => {
    setVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Microphone is not supported in this browser. Type your message instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType || 'audio/webm' });
        if (blob.size === 0) return;

        if (isDemoMode) {
          onTranscript(
            language === 'hinglish'
              ? 'Yaar mujhe 2 hours mein resume update aur interview prep karna hai, plan bana do'
              : language === 'hi-IN'
                ? 'मुझे आज 2 घंटे में इंटरव्यू की तैयारी करनी है, प्लान बनाओ।'
                : language === 'mr-IN'
                  ? 'मला आज 2 तासांत इंटरव्ह्यूची तयारी करायची आहे, प्लॅन बनव.'
                  : 'I have 2 hours today to update my resume and prep for my interview.'
          );
          return;
        }

        setIsTranscribing(true);
        try {
          const form = new FormData();
          form.append('file', blob, 'recording.webm');
          form.append('language_code', language);
          const res = await apiFetch<{ transcript: string; language_code: string }>(
            '/api/voice/transcribe',
            { method: 'POST', body: form }
          );
          if (res.transcript) {
            onTranscript(res.transcript);
          } else {
            setVoiceError('Could not hear speech clearly. Please try again or type.');
          }
        } catch (err) {
          setVoiceError(
            err instanceof Error ? err.message : 'Voice transcription failed. Text input is available.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setVoiceError('Microphone permission denied. You can continue using text input.');
    }
  }, [isDemoMode, language, onTranscript]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string) => {
      stopSpeaking();
      const clean = text.replace(/\*\*/g, '').trim();
      if (!clean) return;

      if (isDemoMode) {
        if ('speechSynthesis' in window) {
          const utter = new SpeechSynthesisUtterance(clean.slice(0, 320));
          utter.lang = language === 'mr-IN' ? 'mr-IN' : language === 'en-IN' ? 'en-IN' : 'hi-IN';
          utter.onend = () => setIsSpeaking(false);
          utter.onerror = () => setIsSpeaking(false);
          setIsSpeaking(true);
          window.speechSynthesis.speak(utter);
        }
        return;
      }

      setIsSpeaking(true);
      try {
        const snippet = clean.slice(0, 500);
        const cacheKey = `${language}:${coachPersona}:${snippet}`;
        let audioUrl = audioCacheRef.current.get(cacheKey);
        if (!audioUrl) {
          const blob = await apiFetchBlob('/api/voice/speak/stream', {
            method: 'POST',
            body: JSON.stringify({
              text: snippet,
              language_code: language,
              coach_persona: coachPersona,
            }),
          });
          audioUrl = URL.createObjectURL(blob);
          audioCacheRef.current.set(cacheKey, audioUrl);
        }
        const audio = new Audio(audioUrl);
        audioRef.current = audio;
        audio.onended = () => setIsSpeaking(false);
        audio.onerror = () => setIsSpeaking(false);
        await audio.play();
      } catch {
        setIsSpeaking(false);
      }
    },
    [coachPersona, isDemoMode, language, stopSpeaking]
  );

  return {
    isRecording,
    isTranscribing,
    isSpeaking,
    voiceError,
    startRecording,
    stopRecording,
    speak,
    stopSpeaking,
  };
}
