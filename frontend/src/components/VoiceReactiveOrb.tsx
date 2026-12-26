import React, { useEffect, useRef } from 'react';

interface Props {
  mode: 'idle' | 'connecting' | 'listening' | 'speaking';
  inputLevelRef?: React.MutableRefObject<number>;
  outputLevelRef?: React.MutableRefObject<number>;
  size?: number;
  disabled?: boolean;
  onClick?: () => void;
}

interface SpherePoint {
  x: number;
  y: number;
  z: number;
  theta: number;
  phi: number;
}

const POINT_COUNT = 820;

function createFibonacciSphere(count: number): SpherePoint[] {
  const pts: SpherePoint[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const x = Math.cos(theta) * radiusAtY;
    const z = Math.sin(theta) * radiusAtY;
    const phi = Math.acos(Math.max(-1, Math.min(1, y)));
    pts.push({ x, y, z, theta, phi });
  }
  return pts;
}

export const VoiceReactiveOrb: React.FC<Props> = ({
  mode,
  inputLevelRef,
  outputLevelRef,
  size = 176,
  disabled = false,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const points = createFibonacciSphere(POINT_COUNT);
    let smoothLevel = 0;
    let rafId = 0;
    let t = 0;

    const render = () => {
      const currentMode = modeRef.current;
      const rawIn = inputLevelRef?.current ?? 0;
      const rawOut = outputLevelRef?.current ?? 0;

      // Target reactive energy based on real audio RMS or gentle state motion
      let targetLevel = 0.06;
      if (currentMode === 'connecting') {
        targetLevel = 0.22 + Math.sin(t * 4) * 0.08;
      } else if (currentMode === 'speaking') {
        targetLevel = Math.max(0.32, rawOut * 1.15);
      } else if (currentMode === 'listening') {
        targetLevel = Math.max(0.14, rawIn * 1.1, rawOut * 1.15);
      }

      smoothLevel += (targetLevel - smoothLevel) * 0.14;
      const rotSpeed = currentMode === 'speaking' ? 0.016 : currentMode === 'listening' ? 0.011 : 0.005;
      t += rotSpeed;

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = size * 0.34;

      // Soft ambient core glow behind the particle sphere
      const glow = ctx.createRadialGradient(cx, cy, baseRadius * 0.12, cx, cy, baseRadius * 1.38);
      if (currentMode === 'speaking') {
        glow.addColorStop(0, `rgba(216, 168, 255, ${0.42 + smoothLevel * 0.25})`);
        glow.addColorStop(0.5, `rgba(248, 224, 116, ${0.22 + smoothLevel * 0.18})`);
        glow.addColorStop(1, 'rgba(120, 110, 210, 0)');
      } else if (currentMode === 'listening') {
        glow.addColorStop(0, `rgba(196, 152, 248, ${0.38 + smoothLevel * 0.25})`);
        glow.addColorStop(0.55, `rgba(148, 178, 250, ${0.22 + smoothLevel * 0.15})`);
        glow.addColorStop(1, 'rgba(120, 110, 210, 0)');
      } else {
        glow.addColorStop(0, 'rgba(182, 146, 232, 0.26)');
        glow.addColorStop(0.6, 'rgba(164, 186, 244, 0.12)');
        glow.addColorStop(1, 'rgba(120, 110, 210, 0)');
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.38, 0, Math.PI * 2);
      ctx.fill();

      const cosY = Math.cos(t);
      const sinY = Math.sin(t);
      const cosX = Math.cos(t * 0.42);
      const sinX = Math.sin(t * 0.42);
      const waveAmp = 0.05 + smoothLevel * 0.24;

      for (let i = 0; i < points.length; i++) {
        const p = points[i];

        // Organic 3D spherical harmonic ripples (like the reference particle mesh)
        const ripple =
          Math.sin(p.phi * 5.0 + t * 5.2) * Math.cos(p.theta * 4.0 - t * 3.8) * waveAmp +
          Math.sin((p.x + p.y) * 6.5 + t * 7.0) * (waveAmp * 0.45);
        const r = baseRadius * (1 + ripple);

        const px = p.x * r;
        const py = p.y * r;
        const pz = p.z * r;

        // Rotate around Y then X
        const rx = px * cosY - pz * sinY;
        const rz1 = px * sinY + pz * cosY;
        const ry = py * cosX - rz1 * sinX;
        const rz = py * sinX + rz1 * cosX;

        const depth = (rz + baseRadius * 1.35) / (baseRadius * 2.7);
        const perspective = 0.72 + depth * 0.48;
        const sx = cx + rx * perspective;
        const sy = cy + ry * perspective;

        // Rim highlight gives that crisp white-lavender contour edge
        const edgeBoost = Math.pow(Math.max(0, 1 - Math.abs(rz / (baseRadius * 1.1))), 1.5);
        const alpha = Math.min(1, 0.18 + depth * 0.65 + edgeBoost * 0.28);
        const dotSize = 0.85 + depth * 1.25 + smoothLevel * 0.45;

        if (currentMode === 'speaking' && edgeBoost > 0.55) {
          ctx.fillStyle = `rgba(252, 238, 178, ${alpha})`;
        } else if (depth > 0.62) {
          ctx.fillStyle = `rgba(244, 235, 255, ${alpha})`;
        } else {
          ctx.fillStyle = `rgba(196, 174, 248, ${alpha * 0.88})`;
        }

        ctx.beginPath();
        ctx.arc(sx, sy, dotSize, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [inputLevelRef, outputLevelRef, size]);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={mode === 'idle' ? 'Start live voice agent' : 'Stop live voice agent'}
      className="relative flex items-center justify-center rounded-full cursor-pointer disabled:opacity-45 group focus:outline-none"
      style={{ width: size, height: size }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="block transition-transform duration-300 group-hover:scale-[1.03]"
      />
    </button>
  );
};
