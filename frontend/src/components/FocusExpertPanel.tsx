import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  BookOpen,
  ExternalLink,
  Globe,
  Send,
  Youtube,
  Loader2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Award,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useVoice } from '../hooks/useVoice';
import { useSamvaadVoice } from '../hooks/useSamvaadVoice';
import { VoiceReactiveOrb } from './VoiceReactiveOrb';
import { doitApi } from '../lib/doitApi';
import type { Task } from '../types/doit';

export interface FocusCelebration {
  taskTitle: string;
  message: string;
  actualMinutes: number;
  plannedMinutes: number;
  audioBase64?: string | null;
  contentType?: string;
}

interface Props {
  task: Task | null;
  planGoal?: string;
  plannedMinutes?: number;
  elapsedMinutes?: number;
  sessionStatus?: 'ready' | 'running' | 'paused';
  nextTaskTitle?: string;
  celebration?: FocusCelebration | null;
  isCelebrating?: boolean;
  onDismissCelebration?: () => void;
}

interface ExpertMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface ResourcesData {
  query: string;
  articles: Array<{ title: string; url: string; source: string; snippet: string }>;
  videos: Array<{ title: string; url: string; source: string; snippet: string }>;
  related_topics: string[];
}

export const FocusExpertPanel: React.FC<Props> = ({
  task,
  planGoal = '',
  plannedMinutes = 25,
  elapsedMinutes = 0,
  sessionStatus = 'ready',
  nextTaskTitle = '',
  celebration = null,
  isCelebrating = false,
  onDismissCelebration,
}) => {
  const { user, isDemoMode } = useAuth();
  const { language, coachPersona } = usePreferences();
  const [tab, setTab] = useState<'voice' | 'chat' | 'resources'>('voice');
  const [messages, setMessages] = useState<ExpertMessage[]>([]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [runtime, setRuntime] = useState<string>('sarvam-managed-agent');
  const [resources, setResources] = useState<ResourcesData | null>(null);
  const [loadingRes, setLoadingRes] = useState(false);
  const [pipecatReady, setPipecatReady] = useState(false);
  const [playingCelebration, setPlayingCelebration] = useState(false);
  const celebrationAudioRef = useRef<HTMLAudioElement | null>(null);

  // Check whether Pipecat + Sarvam real-time voice agent is ready on backend
  useEffect(() => {
    if (isDemoMode) return;
    let active = true;
    void doitApi
      .getFocusVoiceConfig()
      .then((cfg) => {
        if (active) setPipecatReady(Boolean(cfg.pipecat_ready));
      })
      .catch(() => {
        // default to built-in Sarvam Voice Tutor loop
      });
    return () => {
      active = false;
    };
  }, [isDemoMode]);

  // Reset dynamically spawned mini-agent whenever the active task changes
  useEffect(() => {
    if (!task) return;
    setMessages([
      {
        id: 'intro',
        role: 'assistant',
        content: `I'm your dedicated voice & topic mentor for "${task.title}". Speak in the Voice tab, type a question in Ask, or open Links for curated guides & videos.`,
      },
    ]);
    setResources(null);
    setInput('');
  }, [task?.id, task?.title]);

  const stopCelebrationAudio = useCallback(() => {
    if (celebrationAudioRef.current) {
      celebrationAudioRef.current.pause();
      celebrationAudioRef.current = null;
    }
    setPlayingCelebration(false);
  }, []);

  const playCelebrationAudio = useCallback(
    (audioBase64?: string | null, contentType = 'audio/wav') => {
      stopCelebrationAudio();
      if (!audioBase64) return;
      const audio = new Audio(`data:${contentType};base64,${audioBase64}`);
      celebrationAudioRef.current = audio;
      audio.onended = () => setPlayingCelebration(false);
      audio.onerror = () => setPlayingCelebration(false);
      setPlayingCelebration(true);
      void audio.play().catch(() => setPlayingCelebration(false));
    },
    [stopCelebrationAudio]
  );

  // Auto-play spoken congratulation whenever a new celebration arrives
  useEffect(() => {
    if (celebration?.audioBase64) {
      playCelebrationAudio(celebration.audioBase64, celebration.contentType || 'audio/wav');
    }
    return () => {
      stopCelebrationAudio();
    };
  }, [celebration, playCelebrationAudio, stopCelebrationAudio]);

  // Real-time Samvaad Voice Agent WebSocket hook
  const samvaad = useSamvaadVoice((item) => {
    setMessages((prev) => [...prev, item]);
  });

  // Built-in Sarvam Voice Tutor loop (Saaras v4 STT -> 105B Conversations -> Bulbul v4 Flash TTS)
  const askQuestionRef = useRef<(q: string, speakReply?: boolean) => Promise<void>>(async () => {});

  const tutorVoice = useVoice({
    language,
    coachPersona,
    isDemoMode,
    onTranscript: (text) => {
      void askQuestionRef.current(text, true);
    },
  });

  const askQuestion = async (question: string, speakReply = false) => {
    const trimmed = question.trim();
    if (!trimmed || asking || !task) return;
    const userMsg: ExpertMessage = { id: crypto.randomUUID(), role: 'user', content: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    if (!speakReply) setTab('chat');
    setAsking(true);

    try {
      const res = await doitApi.askFocusExpert({
        task_title: task.title,
        task_description: task.description,
        plan_goal: planGoal,
        planned_minutes: plannedMinutes,
        elapsed_minutes: elapsedMinutes,
        session_status: sessionStatus,
        next_task_title: nextTaskTitle,
        question: trimmed,
        history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        language,
        coach_persona: coachPersona,
      });
      if (res.runtime) setRuntime(res.runtime);
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: 'assistant', content: res.answer },
      ]);
      if (speakReply) {
        void tutorVoice.speak(res.answer);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Could not reach Focus Expert.',
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  askQuestionRef.current = askQuestion;

  const fetchResources = async () => {
    if (!task) return;
    setLoadingRes(true);
    try {
      const data = await doitApi.getFocusResources({
        task_title: task.title,
        plan_goal: planGoal,
      });
      setResources(data);
    } catch {
      // ignore error
    } finally {
      setLoadingRes(false);
    }
  };

  const handleOpenResources = () => {
    setTab('resources');
    if (!resources && !loadingRes) {
      void fetchResources();
    }
  };

  const handleToggleSamvaad = () => {
    if (samvaad.status !== 'idle') {
      samvaad.stopCall();
      return;
    }
    if (!task) return;
    void samvaad.startCall({
      userId: user?.id || 'guest',
      userName: user?.name || 'Builder',
      taskTitle: task.title,
      planGoal,
      plannedMinutes,
      elapsedMinutes,
      nextTask: nextTaskTitle,
      language,
      coachPersona,
    });
  };

  const quickPrompts = task
    ? [
        `Explain ${task.title} simply`,
        `Quiz me with 1 question`,
        `Give a quick practical example`,
      ]
    : [];

  return (
    <div className="glass-panel rounded-[28px] p-5 flex flex-col h-full min-h-[520px] max-h-[680px] gap-4 text-left">
      {/* Mini-Agent Header */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#2F313E] border border-[#F8E074]/40 text-[#F8E074] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white truncate">Topic Expert Voice Agent</h2>
            <p className="text-[11px] text-white/60 truncate">
              {pipecatReady
                ? 'Pipecat · Saaras v4 · 105B · Bulbul v4'
                : runtime === 'sarvam-managed-agent'
                  ? 'Sarvam Voice + Managed Agent'
                  : 'Sarvam Voice Tutor'}{' '}
              {task ? `· ${task.title}` : ''}
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="glass-pill rounded-full p-0.5 flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('voice')}
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition cursor-pointer ${
              tab === 'voice' ? 'bg-white text-[#2F313E]' : 'text-white/75 hover:text-white'
            }`}
          >
            Voice
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition cursor-pointer ${
              tab === 'chat' ? 'bg-white text-[#2F313E]' : 'text-white/75 hover:text-white'
            }`}
          >
            Ask
          </button>
          <button
            type="button"
            onClick={handleOpenResources}
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 transition cursor-pointer ${
              tab === 'resources' ? 'bg-white text-[#2F313E]' : 'text-white/75 hover:text-white'
            }`}
          >
            <Globe className="w-3 h-3" /> Links
          </button>
        </div>
      </div>

      {/* Task Completion Celebration Banner */}
      {(isCelebrating || celebration) && (
        <div className="glass-inner rounded-2xl p-3.5 border border-[#F8E074]/45 flex flex-col gap-2">
          {isCelebrating ? (
            <div className="flex items-center gap-2 text-xs text-[#F8E074]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Preparing your voice celebration...</span>
            </div>
          ) : (
            celebration && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Award className="w-4 h-4 text-[#F8E074] shrink-0" />
                    <span className="text-xs font-bold text-[#F8E074] truncate">
                      Completed · {celebration.actualMinutes} min focused
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {celebration.audioBase64 && (
                      <button
                        type="button"
                        onClick={() =>
                          playingCelebration
                            ? stopCelebrationAudio()
                            : playCelebrationAudio(
                                celebration.audioBase64,
                                celebration.contentType || 'audio/wav'
                              )
                        }
                        title={playingCelebration ? 'Mute celebration' : 'Replay voice'}
                        className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
                      >
                        {playingCelebration ? (
                          <VolumeX className="w-3.5 h-3.5 text-[#F8E074]" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    {onDismissCelebration && (
                      <button
                        type="button"
                        onClick={() => {
                          stopCelebrationAudio();
                          onDismissCelebration();
                        }}
                        className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-white/60 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-white/95 leading-relaxed">{celebration.message}</p>
              </>
            )
          )}
        </div>
      )}

      {tab === 'voice' ? (
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          {/* Interactive Voice-Reactive Orb Card */}
          <div className="glass-inner rounded-2xl p-4 flex flex-col items-center text-center gap-2.5">
            <div className="text-[11px] text-white/65">
              {task ? (
                <>
                  Context synced: <strong className="text-white">{elapsedMinutes}m</strong> /{' '}
                  {plannedMinutes}m focused · <span className="capitalize">{sessionStatus}</span>
                </>
              ) : (
                'All tasks done — great focus session!'
              )}
            </div>

            <VoiceReactiveOrb
              size={168}
              disabled={!task}
              mode={
                pipecatReady
                  ? samvaad.status === 'connecting'
                    ? 'connecting'
                    : samvaad.status === 'connected'
                      ? samvaad.isAgentSpeaking
                        ? 'speaking'
                        : 'listening'
                      : 'idle'
                  : tutorVoice.isSpeaking
                    ? 'speaking'
                    : tutorVoice.isRecording
                      ? 'listening'
                      : tutorVoice.isTranscribing || asking
                        ? 'connecting'
                        : 'idle'
              }
              inputLevelRef={samvaad.inputLevelRef}
              outputLevelRef={samvaad.outputLevelRef}
              onClick={
                pipecatReady
                  ? handleToggleSamvaad
                  : () =>
                      tutorVoice.isRecording
                        ? tutorVoice.stopRecording()
                        : void tutorVoice.startRecording()
              }
            />

            {pipecatReady ? (
              <button
                type="button"
                disabled={!task}
                onClick={handleToggleSamvaad}
                className={`px-6 py-2.5 rounded-full text-xs font-semibold flex items-center gap-2 transition cursor-pointer disabled:opacity-40 ${
                  samvaad.status === 'connected'
                    ? 'bg-rose-500 text-white shadow-lg'
                    : samvaad.status === 'connecting'
                      ? 'bg-[#C8D6FA] text-[#2F313E]'
                      : 'bg-[#F8E074] text-[#2F313E] hover:brightness-105 shadow-lg'
                }`}
              >
                {samvaad.status === 'connected' ? (
                  <>
                    <MicOff className="w-4 h-4" />{' '}
                    {samvaad.isAgentSpeaking ? 'Speaking... Tap to Stop' : 'Listening... Tap to Stop'}
                  </>
                ) : samvaad.status === 'connecting' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Starting Voice Agent...
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" /> Tap Mic to Speak
                  </>
                )}
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!task || tutorVoice.isTranscribing || asking}
                  onClick={() =>
                    tutorVoice.isRecording
                      ? tutorVoice.stopRecording()
                      : void tutorVoice.startRecording()
                  }
                  className={`px-6 py-2.5 rounded-full text-xs font-semibold flex items-center gap-2 transition cursor-pointer disabled:opacity-40 ${
                    tutorVoice.isRecording
                      ? 'bg-rose-500 text-white animate-pulse shadow-lg'
                      : 'bg-[#F8E074] text-[#2F313E] hover:brightness-105 shadow-lg'
                  }`}
                >
                  {tutorVoice.isRecording ? (
                    <>
                      <MicOff className="w-4 h-4" /> Stop &amp; Ask
                    </>
                  ) : tutorVoice.isTranscribing || asking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {tutorVoice.isTranscribing ? 'Listening...' : 'Answering...'}
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" /> Tap Mic to Speak
                    </>
                  )}
                </button>

                {tutorVoice.isSpeaking && (
                  <button
                    type="button"
                    onClick={tutorVoice.stopSpeaking}
                    className="glass-pill px-3.5 py-2.5 rounded-full text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <VolumeX className="w-3.5 h-3.5 text-[#F8E074]" /> Mute
                  </button>
                )}
              </div>
            )}

            {(samvaad.error || tutorVoice.voiceError) && (
              <p className="text-[11px] text-rose-300">{samvaad.error || tutorVoice.voiceError}</p>
            )}

            {pipecatReady ? (
              <p className="text-[10px] text-white/50 max-w-xs">
                Real-time Pipecat pipeline: Saaras v4 auto-detect STT → Sarvam 105B → Bulbul v4
                Flash.
              </p>
            ) : (
              <p className="text-[10px] text-white/50 max-w-xs">
                Using Sarvam Voice Tutor (Saaras v4 + Bulbul v4).
              </p>
            )}
          </div>

          {/* Live Voice Transcript Feed */}
          <div className="flex-1 overflow-y-auto flex flex-col gap-2.5 pr-1">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'self-end bg-[#F8E074] text-[#2B2D3A] font-medium'
                    : 'self-start glass-inner text-white/95'
                }`}
              >
                {m.content}
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'chat' ? (
        <>
          <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-1">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'self-end bg-[#F8E074] text-[#2B2D3A] font-medium'
                    : 'self-start glass-inner text-white/95'
                }`}
              >
                {m.content}
              </div>
            ))}
            {asking && (
              <div className="self-start glass-inner rounded-2xl px-3.5 py-2.5 text-xs text-white/70 animate-pulse">
                Thinking with Sarvam 105B...
              </div>
            )}
          </div>

          {quickPrompts.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {quickPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void askQuestion(p)}
                  className="text-[11px] text-white/85 bg-white/10 hover:bg-white/20 border border-white/15 rounded-full px-3 py-1 transition cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askQuestion(input);
            }}
            className="flex items-center gap-2 rounded-full border border-white/20 bg-[#3B3D4B]/70 px-3.5 py-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={!task}
              placeholder={
                task ? `Ask anything about ${task.title}...` : 'Select or start a task first...'
              }
              className="flex-1 bg-transparent text-xs text-white placeholder:text-white/50 focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={!task || !input.trim() || asking}
              className="w-8 h-8 rounded-full bg-white text-[#2F313E] hover:bg-[#F8E074] disabled:opacity-40 flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto flex flex-col gap-4 pr-1">
          {loadingRes ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-white/70">
              <Loader2 className="w-5 h-5 animate-spin text-[#F8E074]" />
              Searching web articles &amp; videos for &ldquo;{task?.title}&rdquo;...
            </div>
          ) : resources ? (
            <>
              {/* Articles */}
              <div className="flex flex-col gap-2">
                <p className="text-xs font-semibold text-white/85 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#C8D6FA]" /> Articles &amp; Docs
                </p>
                {resources.articles.map((art, i) => (
                  <a
                    key={i}
                    href={art.url}
                    target="_blank"
                    rel="noreferrer"
                    className="glass-inner rounded-xl p-3 hover:border-[#F8E074]/40 transition flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{art.title}</p>
                      {art.snippet && (
                        <p className="text-[11px] text-white/60 line-clamp-2 mt-0.5">
                          {art.snippet}
                        </p>
                      )}
                      <span className="text-[10px] text-[#C8D6FA] mt-1 inline-block">
                        {art.source}
                      </span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-white/50 shrink-0 mt-0.5" />
                  </a>
                ))}
              </div>

              {/* YouTube Videos */}
              <div className="flex flex-col gap-2">
                <p className="text-xs font-semibold text-white/85 flex items-center gap-1.5">
                  <Youtube className="w-3.5 h-3.5 text-rose-300" /> Video Walkthroughs
                </p>
                {resources.videos.map((vid, i) => (
                  <a
                    key={i}
                    href={vid.url}
                    target="_blank"
                    rel="noreferrer"
                    className="glass-inner rounded-xl px-3.5 py-2.5 hover:border-rose-300/40 transition flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-medium text-white truncate">{vid.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                  </a>
                ))}
              </div>

              {/* Related Topics -> 1-Click Ask Expert */}
              {resources.related_topics.length > 0 && task && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold text-white/85">Explore Related Topics</p>
                  <div className="flex flex-wrap gap-1.5">
                    {resources.related_topics.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() =>
                          void askQuestion(`Explain "${topic}" and how it relates to ${task.title}`)
                        }
                        className="text-[11px] bg-white/10 hover:bg-[#F8E074] hover:text-[#2B2D3A] text-white/90 px-3 py-1 rounded-full transition cursor-pointer"
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={!task}
              onClick={() => void fetchResources()}
              className="m-auto bg-white text-[#2F313E] hover:bg-[#F8E074] disabled:opacity-40 font-semibold text-xs px-5 py-2.5 rounded-full transition cursor-pointer"
            >
              Find Articles &amp; Videos
            </button>
          )}
        </div>
      )}
    </div>
  );
};
