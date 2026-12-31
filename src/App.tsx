import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { CalmDashEngine, type HudSnapshot } from './game/calmDashEngine';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  highScore: 0,
  speedMultiplier: 1,
  isNewBest: false,
  muted: false,
  milestoneTick: 0,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CalmDashEngine | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchSwipedDownRef = useRef<boolean>(false);
  const milestonePulseTimerRef = useRef<number | null>(null);
  const prevMilestoneRef = useRef<number>(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [milestonePulse, setMilestonePulse] = useState(false);

  const handleHudChange = useCallback((snapshot: HudSnapshot) => {
    setHud(snapshot);
    if (snapshot.milestoneTick > prevMilestoneRef.current) {
      prevMilestoneRef.current = snapshot.milestoneTick;
      setMilestonePulse(true);
      if (milestonePulseTimerRef.current !== null) {
        window.clearTimeout(milestonePulseTimerRef.current);
      }
      milestonePulseTimerRef.current = window.setTimeout(() => {
        setMilestonePulse(false);
      }, 320);
    } else if (snapshot.phase === 'playing' && snapshot.score === 0) {
      prevMilestoneRef.current = 0;
    }
  }, []);

  // Initialize Canvas game engine & responsive resize observer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new CalmDashEngine(canvas, handleHudChange);
    engineRef.current = engine;

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(() => engine.resize());
      resizeObserver.observe(canvas.parentElement);
    }

    return () => {
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      if (milestonePulseTimerRef.current !== null) {
        window.clearTimeout(milestonePulseTimerRef.current);
      }
      engine.destroy();
      engineRef.current = null;
    };
  }, [handleHudChange]);

  // Keyboard controls: Space/Up/W to jump, Down/S to fast-fall, Enter to start/restart, M to mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      const code = e.code;
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        // Ignore auto-repeat so holding jump never triggers unintended double-jumps
        if (e.repeat) return;
        e.preventDefault();
        engine.triggerJumpDown();
      } else if (code === 'ArrowDown' || code === 'KeyS') {
        if (e.repeat) return;
        e.preventDefault();
        engine.triggerFastFall();
      } else if (code === 'Enter') {
        const snap = engine.getSnapshot();
        if (snap.phase === 'title' || snap.phase === 'gameover') {
          e.preventDefault();
          engine.startGame();
        }
      } else if (code === 'KeyM' && !e.repeat) {
        engine.toggleMute();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        engine.triggerJumpUp();
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Direct canvas pointer/touch controls for desktop click and mobile tap / swipe-down
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    const snap = engine.getSnapshot();
    if (snap.phase !== 'playing') return;

    if (e.pointerType === 'touch') {
      touchStartYRef.current = e.clientY;
      touchSwipedDownRef.current = false;
    }
    engine.triggerJumpDown();
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== 'touch' || touchStartYRef.current === null || touchSwipedDownRef.current) {
      return;
    }
    if (e.clientY - touchStartYRef.current > 36) {
      touchSwipedDownRef.current = true;
      engineRef.current?.triggerFastFall();
    }
  };

  const handleCanvasPointerUp = () => {
    touchStartYRef.current = null;
    touchSwipedDownRef.current = false;
    engineRef.current?.triggerJumpUp();
  };

  const handleStart = () => {
    engineRef.current?.startGame();
  };

  const handleToggleMute = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    engineRef.current?.toggleMute();
    e.currentTarget.blur();
  };

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#FAF6F0] text-[#3D4852] select-none">
      {/* Full-bleed responsive game canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        className="block h-full w-full touch-none cursor-pointer"
        aria-label="Calm Dash game canvas"
      />

      {/* Minimal top HUD bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between px-5 pt-4 sm:px-8 sm:pt-6">
        <div className="flex items-baseline gap-4">
          {hud.phase === 'playing' && (
            <>
              <div
                className={`font-display text-3xl font-semibold tracking-tight text-[#3D4852] tabular-nums transition-transform duration-200 sm:text-4xl ${
                  milestonePulse ? 'scale-115 text-[#C46B5F]' : 'scale-100'
                }`}
                aria-live="polite"
              >
                {hud.score.toLocaleString()}
              </div>
              {hud.highScore > 0 && (
                <div className="text-sm font-medium text-[#64727E] tabular-nums">
                  Best {hud.highScore.toLocaleString()}
                </div>
              )}
            </>
          )}
          {hud.phase === 'title' && hud.highScore > 0 && (
            <div className="text-sm font-medium text-[#64727E] tabular-nums">
              Best {hud.highScore.toLocaleString()}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-3">
          {hud.phase === 'playing' && (
            <span className="text-sm font-medium text-[#64727E] tabular-nums">
              {hud.speedMultiplier.toFixed(1)}×
            </span>
          )}
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={hud.muted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={hud.muted ? 'Unmute (M)' : 'Mute (M)'}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FAF6F0]/80 text-[#3D4852] shadow-[0_2px_10px_rgba(61,72,82,0.08)] backdrop-blur-xs transition-all duration-150 hover:bg-[#FFFFFF] hover:text-[#2D3740] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D98276] active:scale-95"
          >
            {hud.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Crisp title screen floating over the sunlit parallax world */}
      {hud.phase === 'title' && (
        <section
          aria-label="Start screen"
          className="pointer-events-none fixed inset-x-0 top-[14vh] z-10 flex flex-col items-center px-6 text-center sm:top-[16vh]"
        >
          <h1
            className="font-display text-5xl font-bold tracking-tight text-[#3D4852] sm:text-6xl md:text-7xl"
            style={{ textWrap: 'balance' }}
          >
            Calm Dash
          </h1>
          <p className="mt-3 max-w-md text-base text-[#64727E] sm:text-lg">
            Glide over dusty coral obstacles through quiet pastel hills.
          </p>

          <div className="pointer-events-auto mt-7 flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={handleStart}
              className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-full bg-[#D98276] px-9 py-3 font-display text-base font-semibold text-[#FAF6F0] shadow-[0_10px_24px_rgba(196,107,95,0.28)] transition-all duration-150 hover:bg-[#CE7468] hover:shadow-[0_12px_28px_rgba(196,107,95,0.34)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3D4852] active:scale-[0.97] whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              Play
            </button>

            <a
              href="/calm-dash.html"
              download="calm-dash.html"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64727E] transition-colors duration-150 hover:text-[#3D4852] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D98276] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download standalone HTML
            </a>
          </div>

          <p className="mt-6 text-xs font-medium text-[#64727E]/90 sm:text-[13px]">
            <span>Space / Up / Tap to jump &amp; double-jump</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Down or swipe down to fast-fall</span>
          </p>
        </section>
      )}

      {/* Clean game-over modal */}
      {hud.phase === 'gameover' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#3D4852]/12 px-5 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-[28px] bg-[#FAF6F0]/95 p-8 text-center shadow-[0_24px_60px_rgba(61,72,82,0.16)]">
            <h2
              id="gameover-title"
              className="font-display text-3xl font-bold tracking-tight text-[#3D4852]"
            >
              Run Complete
            </h2>
            {hud.isNewBest && (
              <p className="mt-1.5 text-sm font-semibold text-[#C46B5F]">
                New high score
              </p>
            )}

            <div className="mt-6 flex flex-col divide-y divide-[#E3D9CB]">
              <div className="pb-4">
                <div className="text-xs font-medium text-[#64727E]">Score</div>
                <div className="mt-1 font-display text-3xl font-semibold text-[#3D4852] tabular-nums break-all sm:text-4xl">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="pt-4">
                <div className="text-xs font-medium text-[#64727E]">Best</div>
                <div className="mt-1 font-display text-2xl font-semibold text-[#64727E] tabular-nums break-all sm:text-3xl">
                  {hud.highScore.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mt-7 flex flex-col items-center gap-3.5">
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#D98276] px-8 py-3 font-display text-base font-semibold text-[#FAF6F0] shadow-[0_10px_24px_rgba(196,107,95,0.28)] transition-all duration-150 hover:bg-[#CE7468] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3D4852] active:scale-[0.98] whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                Play Again
              </button>

              <p className="text-xs text-[#64727E]">
                Press Space or Enter to restart
              </p>

              <a
                href="/calm-dash.html"
                download="calm-dash.html"
                className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#64727E] transition-colors duration-150 hover:text-[#3D4852] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D98276] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download standalone HTML
              </a>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
