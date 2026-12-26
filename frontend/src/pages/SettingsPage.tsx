import React from 'react';
import { Globe, Volume2, Sparkles, Check, LogOut, Moon, Sun, MousePointerClick } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  COACH_PERSONA_OPTIONS,
  LANGUAGE_OPTIONS,
  usePreferences,
  type SupportedLanguage,
} from '../context/PreferencesContext';

export const SettingsPage: React.FC = () => {
  const { displayName, signOut } = useAuth();
  const {
    language,
    setLanguage,
    coachPersona,
    setCoachPersona,
    voiceAutoPlay,
    setVoiceAutoPlay,
    theme,
    setTheme,
    clickSound,
    setClickSound,
  } = usePreferences();

  return (
    <div className="glass-panel rounded-[28px] p-6 max-w-3xl flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-sm text-white/65 mt-1">
          Personalize your theme, sound feedback, Coach Persona, and language.
        </p>
      </div>

      {/* Appearance: Light / Dark Mode */}
      <div className="glass-inner rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {theme === 'dark' ? (
            <Moon className="w-5 h-5 text-[#C8D6FA] shrink-0" />
          ) : (
            <Sun className="w-5 h-5 text-[#F8E074] shrink-0" />
          )}
          <div>
            <p className="text-sm font-semibold text-white">Appearance</p>
            <p className="text-xs text-white/60">Switch between calm Dark and Light glass themes</p>
          </div>
        </div>
        <div className="glass-pill rounded-full p-1 flex items-center gap-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              theme === 'dark' ? 'bg-white text-[#2F313E] shadow-sm' : 'text-white/75'
            }`}
          >
            <Moon className="w-3.5 h-3.5" /> Dark
          </button>
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              theme === 'light' ? 'bg-[#2F313E] text-[#F8E074] shadow-sm' : 'text-white/75'
            }`}
          >
            <Sun className="w-3.5 h-3.5" /> Light
          </button>
        </div>
      </div>

      {/* Calm Click Sound */}
      <div className="glass-inner rounded-2xl p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <MousePointerClick className="w-5 h-5 text-[#F8E074] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-white">Calm Click Sound</p>
            <p className="text-xs text-white/60">Soft tactile sound when tapping buttons and controls</p>
          </div>
        </div>
        <input
          type="checkbox"
          checked={clickSound}
          onChange={(e) => setClickSound(e.target.checked)}
          className="w-5 h-5 accent-[#F8E074] cursor-pointer"
        />
      </div>

      {/* 3 Female Bulbul v4 Flash Coach Personas */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="w-4 h-4 text-[#F8E074]" /> DOIT Coach Persona (bulbul:v4-flash)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {COACH_PERSONA_OPTIONS.map((p) => {
            const active = coachPersona === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setCoachPersona(p.id)}
                className={`text-left rounded-2xl p-4 flex flex-col justify-between gap-2.5 transition cursor-pointer border ${
                  active
                    ? 'bg-[#F8E074]/18 border-[#F8E074] shadow-md'
                    : 'glass-inner border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{p.name}</p>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-[#F8E074] text-[#2B2D3A] flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/70 leading-relaxed">{p.tagline}</p>
                <span className="text-[10px] font-mono text-[#F8E074]/85">{p.voiceLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="glass-inner rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Globe className="w-5 h-5 text-[#F8E074] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-white">Preferred Language</p>
            <p className="text-xs text-white/60">
              Used for Sarvam 105B, Saaras v4 (codemix Hinglish) &amp; Bulbul v4 Flash
            </p>
          </div>
        </div>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
          className="bg-[#343644] text-white text-sm rounded-xl px-3.5 py-2 border border-white/15 focus:outline-none"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="glass-inner rounded-2xl p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Volume2 className="w-5 h-5 text-[#C8D6FA] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-white">Spoken Assistant Responses</p>
            <p className="text-xs text-white/60">Auto-play Bulbul v4 Flash audio replies</p>
          </div>
        </div>
        <input
          type="checkbox"
          checked={voiceAutoPlay}
          onChange={(e) => setVoiceAutoPlay(e.target.checked)}
          className="w-5 h-5 accent-[#F8E074] cursor-pointer"
        />
      </div>

      {/* Account / Logout */}
      <div className="glass-inner rounded-2xl p-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-white">Signed in as {displayName}</p>
          <p className="text-xs text-white/60">Clear local profile and switch user</p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="px-4 py-2 rounded-full text-xs font-semibold text-rose-200 bg-rose-400/15 hover:bg-rose-400/25 border border-rose-300/25 flex items-center gap-1.5 transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> Logout
        </button>
      </div>
    </div>
  );
};
