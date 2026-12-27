import React, { useEffect, useRef, useState } from 'react';
import { createDefinition } from '../vendor/open-mascot/index.js';
import { createMascot, type MascotController } from '../vendor/open-mascot/web.js';

export type DoitMascotMood =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'happy'
  | 'curious';

interface Props {
  mood?: DoitMascotMood;
  size?: number;
  followCursor?: boolean;
  className?: string;
}

const MOOD_TO_ANIMATION: Record<DoitMascotMood, string> = {
  idle: 'idle',
  listening: 'listening',
  thinking: 'thinking',
  speaking: 'happy',
  happy: 'victory-bounce',
  curious: 'curious',
};

export const DoitMascot: React.FC<Props> = ({
  mood = 'idle',
  size = 86,
  followCursor = true,
  className = '',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MascotController | null>(null);
  const [pokeCount, setPokeCount] = useState(0);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    try {
      const definition = createDefinition({
        name: 'DOIT',
        shape: 'round',
        renderMode: 'projected-3d',
        color: '#F8E074',
        eyeShape: 'capsule',
        eyeColor: '#2B2D3A',
        stageColor: '#2F313E',
      });

      const controller = createMascot(el, {
        definition,
        animation: MOOD_TO_ANIMATION[mood] || 'idle',
        autoplay: true,
      });
      // Hide the solid SVG backdrop rect and crop viewBox tightly so the round mascot looks big & crisp
      controller.element.querySelector('rect')?.setAttribute('fill-opacity', '0');
      controller.element.setAttribute('viewBox', '120 110 320 320');
      controller.element.style.width = '100%';
      controller.element.style.height = '100%';
      controller.element.style.display = 'block';
      controllerRef.current = controller;

      return () => {
        controller.destroy();
        controllerRef.current = null;
      };
    } catch {
      return undefined;
    }
  }, []);

  // React smoothly whenever the assistant's mood changes
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.play(MOOD_TO_ANIMATION[mood] || 'idle');
  }, [mood]);

  // Smooth cursor-following gaze
  useEffect(() => {
    if (!followCursor) return;

    const handlePointerMove = (e: PointerEvent) => {
      const el = hostRef.current;
      const controller = controllerRef.current;
      if (!el || !controller) return;

      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / 360));
      const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / 260));
      controller.setLookTarget({ x: nx, y: ny });
    };

    const handlePointerLeave = () => {
      controllerRef.current?.clearLookTarget();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
    };
  }, [followCursor]);

  const handlePoke = () => {
    const controller = controllerRef.current;
    if (!controller) return;
    const reactions = ['victory-bounce', 'happy', 'curious', 'surprised'];
    const next = reactions[pokeCount % reactions.length];
    setPokeCount((c) => c + 1);
    controller.play(next);
  };

  return (
    <button
      type="button"
      onClick={handlePoke}
      title="Tap DOIT mascot!"
      aria-label="Interactive DOIT mascot"
      style={{ width: size, height: size }}
      className={`relative shrink-0 rounded-2xl flex items-center justify-center cursor-pointer select-none focus:outline-none transition-transform duration-200 hover:scale-105 active:scale-95 ${className}`}
    >
      <div ref={hostRef} className="w-full h-full pointer-events-none" />
    </button>
  );
};
