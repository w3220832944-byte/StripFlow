import React, { useEffect, useRef } from 'react';
import type { AppSettings } from '../shared/types';

interface ThemeBackgroundProps {
  settings: AppSettings;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
}

export const ThemeBackground: React.FC<ThemeBackgroundProps> = ({ settings }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (settings.theme !== 'snow') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const flakes: Flake[] = Array.from({ length: 48 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 3.2,
      vy: 0.45 + Math.random() * 0.9,
      vx: -0.35 + Math.random() * 0.7,
      alpha: 0.35 + Math.random() * 0.55,
    }));

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.y * 0.012) * 0.25;
        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x < -6) f.x = width + 6;
        if (f.x > width + 6) f.x = -6;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
        ctx.fill();
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [settings.theme]);

  if (settings.theme === 'snow') {
    return (
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-gradient-to-b from-[#dbeafe] via-[#eff6ff] to-[#e0f2fe]">
        <canvas ref={canvasRef} className="h-full w-full" />
      </div>
    );
  }

  if (settings.theme === 'custom' && settings.customBgUrl) {
    return (
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0c0c0d]">
        <div
          className="absolute inset-0 scale-105 bg-cover bg-center bg-no-repeat transition-all duration-300"
          style={{
            backgroundImage: `url("${settings.customBgUrl}")`,
            filter: settings.customBgBlur > 0 ? `blur(${settings.customBgBlur}px)` : undefined,
          }}
        />
        <div
          className="absolute inset-0 transition-opacity duration-200"
          style={{ backgroundColor: `rgba(10, 10, 14, ${settings.customBgOpacity})` }}
        />
      </div>
    );
  }

  return null;
};
