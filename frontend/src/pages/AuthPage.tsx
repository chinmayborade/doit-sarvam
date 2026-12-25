import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const AuthPage: React.FC = () => {
  const { setUserName } = useAuth();
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setUserName(name);
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-4">
      <div className="glass-panel rounded-[30px] p-8 sm:p-10 w-full max-w-md flex flex-col gap-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F8E074] text-[#2B2D3A] flex items-center justify-center shadow-lg">
            <Check className="w-6 h-6 stroke-[3]" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-white tracking-tight">DOIT-AI</h1>
            <p className="text-sm text-white/70 mt-1">
              Turn your intentions into action today.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-1">
          <div className="text-left">
            <label htmlFor="doit-name" className="block text-sm font-medium text-white/90 mb-2">
              What should we call you?
            </label>
            <input
              id="doit-name"
              type="text"
              required
              autoFocus
              maxLength={60}
              placeholder="Enter your name..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full glass-inner rounded-2xl px-4 py-3.5 text-base text-white placeholder:text-white/45 focus:outline-none focus:ring-2 focus:ring-[#F8E074]/60"
            />
          </div>

          <button
            type="submit"
            className="bg-white text-[#2F313E] hover:bg-[#F8E074] font-semibold text-sm py-3.5 rounded-full shadow-lg flex items-center justify-center gap-2 transition cursor-pointer"
          >
            Get Started <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
