import React, { useEffect, useState } from 'react';
import {
  Bot,
  BookOpen,
  ExternalLink,
  Globe,
  Send,
  Sparkles,
  Youtube,
  Loader2,
} from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';
import { doitApi } from '../lib/doitApi';
import type { Task } from '../types/doit';

interface Props {
  task: Task;
  planGoal?: string;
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

export const FocusExpertPanel: React.FC<Props> = ({ task, planGoal = '' }) => {
  const { language, coachPersona } = usePreferences();
  const [tab, setTab] = useState<'chat' | 'resources'>('chat');
  const [messages, setMessages] = useState<ExpertMessage[]>([]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [runtime, setRuntime] = useState<string>('sarvam-managed-agent');
  const [resources, setResources] = useState<ResourcesData | null>(null);
  const [loadingRes, setLoadingRes] = useState(false);

  // Reset dynamically spawned mini-agent whenever the active task changes
  useEffect(() => {
    setMessages([
      {
        id: 'intro',
        role: 'assistant',
        content: `I'm your dedicated mini-agent for "${task.title}". Ask me anything about this topic, request a quick example or practice question, or open Web & Videos for curated links — without leaving Focus Mode.`,
      },
    ]);
    setResources(null);
    setInput('');
  }, [task.id, task.title]);

  const askQuestion = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || asking) return;
    const userMsg: ExpertMessage = { id: crypto.randomUUID(), role: 'user', content: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setTab('chat');
    setAsking(true);

    try {
      const res = await doitApi.askFocusExpert({
        task_title: task.title,
        task_description: task.description,
        plan_goal: planGoal,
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

  const fetchResources = async () => {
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

  const quickPrompts = [
    `Explain ${task.title} simply`,
    `Quiz me with 1 question`,
    `Give a quick practical example`,
  ];

  return (
    <div className="glass-panel rounded-[28px] p-5 flex flex-col h-full min-h-[520px] max-h-[680px] gap-4 text-left">
      {/* Mini-Agent Header */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#2F313E] border border-[#F8E074]/40 text-[#F8E074] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <h2 className="text-sm font-bold text-white truncate">Topic Expert Mini-Agent</h2>
            </div>
            <p className="text-[11px] text-white/60 truncate">
              {runtime === 'sarvam-managed-agent' ? 'Sarvam Managed Agent' : '105B Conversations'} · {task.title}
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="glass-pill rounded-full p-0.5 flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`text-[11px] font-semibold px-3 py-1 rounded-full transition cursor-pointer ${
              tab === 'chat' ? 'bg-white text-[#2F313E]' : 'text-white/75 hover:text-white'
            }`}
          >
            Ask Expert
          </button>
          <button
            type="button"
            onClick={handleOpenResources}
            className={`text-[11px] font-semibold px-3 py-1 rounded-full flex items-center gap-1 transition cursor-pointer ${
              tab === 'resources' ? 'bg-white text-[#2F313E]' : 'text-white/75 hover:text-white'
            }`}
          >
            <Globe className="w-3 h-3" /> Web &amp; Videos
          </button>
        </div>
      </div>

      {tab === 'chat' ? (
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
              placeholder={`Ask anything about ${task.title}...`}
              className="flex-1 bg-transparent text-xs text-white placeholder:text-white/50 focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={!input.trim() || asking}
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
              Searching web articles &amp; videos for &ldquo;{task.title}&rdquo;...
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
              {resources.related_topics.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold text-white/85 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#F8E074]" /> Explore Related Topics
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {resources.related_topics.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => void askQuestion(`Explain "${topic}" and how it relates to ${task.title}`)}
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
              onClick={() => void fetchResources()}
              className="m-auto bg-white text-[#2F313E] hover:bg-[#F8E074] font-semibold text-xs px-5 py-2.5 rounded-full transition cursor-pointer"
            >
              Find Articles &amp; Videos
            </button>
          )}
        </div>
      )}
    </div>
  );
};
