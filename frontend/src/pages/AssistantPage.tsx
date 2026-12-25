import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, Mic, MicOff, Paperclip, Send, Sparkles, Volume2, VolumeX, Wrench, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LANGUAGE_OPTIONS, usePreferences } from '../context/PreferencesContext';
import { doitApi } from '../lib/doitApi';
import { useDoitMutations } from '../hooks/useDoitData';
import { useVoice } from '../hooks/useVoice';
import { DraftPlanCard } from '../components/DraftPlanCard';
import type { ChatMessage, DraftPlan } from '../types/doit';

const suggestedPrompts = [
  'Yaar mujhe 2 hours mein resume update aur interview prep karna hai, plan bana do',
  'I have 3 hours today: update my resume, prep for an interview, and finish project docs.',
  'I am stuck on a hard coding bug and losing momentum. Help me replan.',
  'मला आज 2 तासांत प्रोजेक्ट डॉक्युमेंटेशन पूर्ण करायचे आहे, प्लॅन बनव.',
];

function buildPreviewPlan(prompt: string): DraftPlan {
  const isReplan = /stuck|block|replan|difficult|behind|atak/i.test(prompt);
  if (isReplan) {
    return {
      title: 'Adapted Recovery Sprint',
      goal: `Unblock and finish remaining work: ${prompt}`,
      available_minutes: 90,
      is_replan: true,
      tasks: [
        { title: 'Isolate smallest reproducible issue', description: 'Spend 15m writing a minimal repro', estimated_minutes: 15, priority: 'high', sort_order: 0 },
        { title: 'Implement focused fix & verify', description: 'Fix core blocker without refactoring', estimated_minutes: 45, priority: 'high', sort_order: 1 },
        { title: 'Wrap up remaining checklist item', description: 'Quick verification & notes', estimated_minutes: 30, priority: 'medium', sort_order: 2 },
      ],
    };
  }
  return {
    title: 'Focused Execution Plan',
    goal: prompt,
    available_minutes: 120,
    tasks: [
      { title: 'Update resume impact bullets', description: 'Focus on top 2 projects', estimated_minutes: 35, priority: 'high', sort_order: 0 },
      { title: 'Revise core interview concepts', description: 'Active recall + 2 coding problems', estimated_minutes: 55, priority: 'high', sort_order: 1 },
      { title: 'Quick mock intro & wrap-up', description: 'Practice 2-min pitch aloud', estimated_minutes: 30, priority: 'medium', sort_order: 2 },
    ],
  };
}

export const AssistantPage: React.FC = () => {
  const navigate = useNavigate();
  const { isDemoMode } = useAuth();
  const { language, setLanguage, coachPersona, voiceAutoPlay } = usePreferences();
  const { approvePlan } = useDoitMutations();
  const [searchParams, setSearchParams] = useSearchParams();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Describe your goal, deadline, and available time in English, Hinglish, Hindi, or Marathi — by typing or tapping the mic. I will turn it into an approval-gated execution plan.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachedFile(file);
    if (docInputRef.current) docInputRef.current.value = '';
  };

  const {
    isRecording,
    isTranscribing,
    isSpeaking,
    voiceError,
    startRecording,
    stopRecording,
    speak,
    stopSpeaking,
  } = useVoice({
    language,
    coachPersona,
    isDemoMode,
    onTranscript: (transcript) => setInput((prev) => (prev ? `${prev} ${transcript}` : transcript)),
  });

  useEffect(() => {
    const replanPrompt = searchParams.get('replan');
    if (replanPrompt) {
      setInput(replanPrompt);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if ((!trimmed && !attachedFile) || loading) return;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // If a file is attached, send it together with the user's description to Sarvam Vision
    if (attachedFile) {
      const fileToSend = attachedFile;
      const userPrompt = trimmed || `Extract an actionable plan from ${fileToSend.name}`;
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'user',
          content: `📎 ${fileToSend.name}\n${userPrompt}`,
          timestamp: now,
        },
      ]);
      setAttachedFile(null);
      setInput('');
      setLoading(true);
      try {
        const res = await doitApi.createPlanFromDocument(fileToSend, 120, language, userPrompt);
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content:
              res.extracted_summary ||
              `Extracted ${res.draft_plan.tasks.length} tasks from ${fileToSend.name} using Sarvam Vision. Review and approve below!`,
            draft_plan: res.draft_plan,
            tool_activities: [
              {
                tool_name: 'sarvam_vision_extract',
                status: 'awaiting_approval',
                summary: `Parsed ${fileToSend.name} (${res.draft_plan.tasks.length} tasks) — awaiting approval`,
              },
            ],
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: err instanceof Error ? err.message : 'Could not parse document with Sarvam Vision.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setLoading(false);
      }
      return;
    }

    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: 'user', content: trimmed, timestamp: now },
    ]);
    setInput('');
    setLoading(true);

    if (isDemoMode) {
      await new Promise((r) => setTimeout(r, 450));
      const draft = buildPreviewPlan(trimmed);
      const reply =
        language === 'hinglish'
          ? 'Sorted! Maine aapke goal ko clear steps mein tod diya hai. Neeche timings edit kar sakte ho, phir Approve & Save dabao.'
          : 'I broke your goal into concrete steps. You can edit any task title or duration below, then click Approve & Save Plan.';
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: reply,
          draft_plan: draft,
          tool_activities: [
            {
              tool_name: draft.is_replan ? 'replan_remaining_tasks' : 'create_task_plan',
              status: 'awaiting_approval',
              summary: `Drafted '${draft.title}' (${draft.tasks.length} tasks) — awaiting approval`,
            },
          ],
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      if (voiceAutoPlay) void speak(reply);
      setLoading(false);
      return;
    }

    try {
      const data = await doitApi.sendChat({
        message: trimmed,
        conversation_id: conversationId,
        language,
        coach_persona: coachPersona,
      });
      if (data.conversation_id) setConversationId(data.conversation_id);
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: data.reply,
          draft_plan: data.draft_plan,
          tool_activities: data.tool_activities,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      if (voiceAutoPlay) void speak(data.reply);

      // If the agent invoked start_focus_session, auto-redirect to Focus Mode (paused until user starts)
      const focusAct = (data.tool_activities || []).find(
        (a) => a.tool_name === 'start_focus_session' && a.status === 'succeeded'
      );
      if (focusAct) {
        const sessionObj = focusAct.result?.session as { task_id?: string } | undefined;
        const tid = sessionObj?.task_id;
        setTimeout(() => {
          navigate(tid ? `/focus?taskId=${tid}&ready=1` : '/focus?ready=1');
        }, 700);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backend unavailable';
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: `Could not reach DOIT backend (${msg}). Ensure FastAPI is running on port 8000 with your Sarvam & Supabase keys in backend/.env.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleApprovePlan = async (messageId: string, editedPlan: DraftPlan) => {
    const saved = await approvePlan.mutateAsync(editedPlan);
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, plan_approved: true } : m))
    );
    const firstTaskId = saved?.tasks?.[0]?.id;
    navigate(firstTaskId ? `/focus?taskId=${firstTaskId}&ready=1` : '/focus?ready=1');
  };

  return (
    <div className="glass-panel rounded-[28px] p-4 sm:p-6 flex flex-col h-[calc(100dvh-160px)] sm:h-[calc(100dvh-145px)] min-h-[500px]">
      {/* Header with Language Switcher & Voice Stop */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#2F313E] border border-white/25 flex items-center justify-center text-[#F8E074]">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white">DOIT Execution Agent</h1>
            <p className="text-xs text-white/65">
              Sarvam 105B · Saaras v4 · Bulbul v4 Flash
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isSpeaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-rose-400/20 border border-rose-300/35 text-rose-100 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" /> Stop Audio
            </button>
          )}
          <div className="glass-pill rounded-full p-1 flex items-center gap-1">
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLanguage(opt.code)}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition cursor-pointer ${
                  language === opt.code
                    ? 'bg-white text-[#2F313E] shadow-sm'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                {opt.short}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-4 flex flex-col gap-4 pr-1">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            {m.tool_activities && m.tool_activities.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {m.tool_activities.map((act, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white/85"
                  >
                    <Wrench className="w-3 h-3 text-[#F8E074]" />
                    <span className="font-mono">{act.tool_name}</span>
                    <span className="text-white/55">· {act.status.replace('_', ' ')}</span>
                  </span>
                ))}
              </div>
            )}

            <div
              className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#F8E074] text-[#2B2D3A] font-medium'
                  : 'glass-inner text-white/95'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              <div className="flex items-center justify-end gap-2 mt-1.5">
                {m.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => void speak(m.content)}
                    title="Play spoken response (Sarvam Bulbul v4 Flash)"
                    className="text-white/50 hover:text-[#F8E074] transition cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <span
                  className={`text-[10px] ${
                    m.role === 'user' ? 'text-[#2B2D3A]/65' : 'text-white/50'
                  }`}
                >
                  {m.timestamp}
                </span>
              </div>
            </div>

            {m.draft_plan && (
              <DraftPlanCard
                initialPlan={m.draft_plan}
                approved={Boolean(m.plan_approved)}
                saving={approvePlan.isPending}
                onApprove={(edited) => handleApprovePlan(m.id, edited)}
              />
            )}
          </div>
        ))}

        {loading && (
          <div className="glass-inner self-start rounded-2xl px-4 py-3 text-xs text-white/75 animate-pulse">
            DOIT is reasoning with Sarvam 105B...
          </div>
        )}
      </div>

      {/* Voice Error Notice */}
      {voiceError && (
        <div className="mb-2 text-xs text-amber-200 bg-amber-500/15 border border-amber-300/25 rounded-xl px-3.5 py-2">
          {voiceError}
        </div>
      )}

      {/* Suggested Prompts */}
      <div className="flex gap-2 pb-3 overflow-x-auto">
        {suggestedPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => void sendMessage(prompt)}
            className="text-xs text-white/80 bg-white/10 hover:bg-white/20 border border-white/15 rounded-full px-3.5 py-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Pending Attachment Preview Chip (waits for user to describe what they want) */}
      {attachedFile && (
        <div className="mb-2 flex items-center justify-between gap-2 glass-inner rounded-2xl px-3.5 py-2 border border-[#F8E074]/35">
          <div className="flex items-center gap-2 min-w-0 text-xs text-white">
            <FileText className="w-4 h-4 text-[#F8E074] shrink-0" />
            <span className="font-medium truncate">{attachedFile.name}</span>
            <span className="text-white/50 shrink-0">
              ({Math.max(1, Math.round(attachedFile.size / 1024))} KB)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAttachedFile(null)}
            title="Remove attachment"
            className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex items-center gap-2 rounded-full border border-white/20 bg-[#3B3D4B]/70 px-4 py-2"
      >
        <input
          ref={docInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.docx"
          onChange={handleSelectFile}
          className="hidden"
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => docInputRef.current?.click()}
          title="Attach PDF/Image syllabus or notes (Sarvam Vision)"
          className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 disabled:opacity-50 ${
            attachedFile
              ? 'text-[#F8E074] bg-white/15'
              : 'text-white/75 hover:text-[#F8E074] hover:bg-white/10'
          }`}
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            attachedFile
              ? `Describe what you want DOIT to do with ${attachedFile.name}...`
              : isRecording
                ? 'Listening... tap mic again to transcribe'
                : isTranscribing
                  ? 'Transcribing with Sarvam Saaras v4...'
                  : 'Type or speak in English, Hinglish, Hindi, or Marathi...'
          }
          className="flex-1 bg-transparent text-sm text-white placeholder:text-white/55 focus:outline-none min-w-0"
        />
        <button
          type="button"
          onClick={() => (isRecording ? stopRecording() : void startRecording())}
          disabled={isTranscribing}
          title={isRecording ? 'Stop recording' : 'Speak with Sarvam Saaras v4'}
          className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
            isRecording
              ? 'bg-rose-500 text-white animate-pulse shadow-lg'
              : 'text-white/80 hover:text-[#F8E074] hover:bg-white/10'
          }`}
        >
          {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <button
          type="submit"
          disabled={loading || isTranscribing}
          className="px-4 sm:px-5 py-2 rounded-full bg-white text-[#2F313E] hover:bg-[#F8E074] disabled:opacity-50 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" /> Send
        </button>
      </form>
    </div>
  );
};
