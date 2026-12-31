export type GamePhase = 'title' | 'playing' | 'gameover';

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  speedMultiplier: number;
  isNewBest: boolean;
  muted: boolean;
  milestoneTick: number;
}

interface Cloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speedFactor: number;
  alpha: number;
  layer: 0 | 1;
}

interface HillDecor {
  x: number;
  size: number;
  kind: 'tree' | 'bush' | 'pine';
}

interface GroundDetail {
  x: number;
  yOffset: number;
  w: number;
  h: number;
  kind: 'pebble' | 'tuft' | 'flower';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  shape: 'circle' | 'ring' | 'streak';
}

interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

type ObstacleKind = 'mound' | 'pillar' | 'twin' | 'spire' | 'kite';

interface Obstacle {
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  bobPhase: number;
  passed: boolean;
}

const STORAGE_HIGH_SCORE = 'calm_dash_high_score_v1';
const STORAGE_MUTED = 'calm_dash_muted_v1';

// Palette tokens matching the Calm Dash pastel aesthetic
const PALETTE = {
  skyTop: '#F7F0E5',
  skyMid: '#FBF7F1',
  skyBottom: '#F5EDE1',
  sun: '#F4DFC8',
  sunHalo: 'rgba(244, 223, 200, 0.34)',
  sunHaloOuter: 'rgba(244, 223, 200, 0.14)',
  cloud: '#FFFDF9',
  cloudShade: '#EEE5D8',
  hillFar: '#DCE3DA',
  hillMid: '#C3D1C3',
  hillNear: '#AFC2B1',
  groundTop: '#9DB5A3',
  groundBody: '#8BA492',
  groundDeep: '#7C9683',
  groundLine: '#728C79',
  pebble: '#7B9482',
  flower: '#FAF5EC',
  flowerCenter: '#E2A396',
  coral: '#D98276',
  coralLight: '#E59B90',
  coralDeep: '#C26A5F',
  coralShadow: 'rgba(92, 114, 98, 0.24)',
  runner: '#3B4854',
  runnerHighlight: '#50606E',
  runnerBelly: '#F5EEE4',
  scarf: '#D98276',
  scarfLight: '#E69F95',
  blush: 'rgba(232, 152, 140, 0.6)',
  eye: '#FAF6F0',
  pupil: '#2B353E',
  shadow: 'rgba(62, 82, 68, 0.22)',
  dust: '#EFE6D9',
  ring: '#FAF6F0',
  gold: '#E7B98A',
} as const;

// Core movement constants (units per second, invariant to monitor refresh rate)
const PHYSICS = {
  baseSpeed: 375,
  maxSpeed: 790,
  gravity: 2180,
  fastFallGravity: 5400,
  fastFallImpulse: 690,
  jumpVel: -765,
  doubleJumpVel: -690,
  jumpCutFactor: 0.52,
  coyoteTime: 0.095,
  jumpBuffer: 0.115,
  groundHeight: 112,
  runnerWidth: 34,
  runnerHeight: 46,
  scoreRate: 11.5, // ~11.5 pts/sec at base speed (1x rate), scales naturally with speed
} as const;

/** Procedural Web Audio synthesizer for soft, warm pastel sound effects */
class CalmAudio {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor(initialMuted: boolean) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore autoplay rejection until next gesture
      });
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    delay = 0
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public jump(): void {
    this.unlock();
    this.playTone(290, 480, 0.14, 0.09, 'triangle');
    this.playTone(580, 740, 0.09, 0.035, 'sine', 0.01);
  }

  public doubleJump(): void {
    this.unlock();
    this.playTone(440, 690, 0.15, 0.085, 'sine');
    this.playTone(660, 990, 0.13, 0.04, 'triangle', 0.02);
  }

  public fastFall(): void {
    this.unlock();
    this.playTone(310, 145, 0.12, 0.055, 'sine');
  }

  public land(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    this.playTone(135, 78, 0.075, 0.045, 'triangle');
  }

  public milestone(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    // Soft pentatonic chime (C5 - E5 - G5)
    this.playTone(523.25, 523.25, 0.24, 0.055, 'sine', 0);
    this.playTone(659.25, 659.25, 0.26, 0.055, 'sine', 0.075);
    this.playTone(783.99, 783.99, 0.36, 0.06, 'sine', 0.15);
  }

  public gameOver(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    // Gentle descending muted interval
    this.playTone(329.63, 277.18, 0.22, 0.065, 'triangle', 0);
    this.playTone(261.63, 196.0, 0.38, 0.075, 'sine', 0.09);
  }

  public start(): void {
    this.unlock();
    this.playTone(392.0, 523.25, 0.16, 0.055, 'sine', 0);
  }
}

function readStoredNumber(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function readStoredBool(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export class CalmDashEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudChange: (snapshot: HudSnapshot) => void;
  private audio: CalmAudio;
  private reducedMotion: boolean;

  private rafId: number | null = null;
  private lastTimestamp = 0;

  // Logical coordinate system dimensions (updated on resize)
  private viewW = 960;
  private viewH = 540;
  private worldW = 960;
  private worldH = 540;
  private scale = 1;
  private groundY = 428;

  // Core game state
  private phase: GamePhase = 'title';
  private score = 0;
  private highScore = readStoredNumber(STORAGE_HIGH_SCORE);
  private isNewBest = false;
  private lastMilestone = 0;
  private milestoneTick = 0;
  private lastReportedScore = -1;
  private lastReportedSpeed = -1;

  // Progression & scrolling
  private distance = 0;
  private speed: number = PHYSICS.baseSpeed;
  private elapsedTime = 0;
  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;

  // Runner physics & visual state
  private runnerX = 180;
  private runnerY = 0;
  private runnerVy = 0;
  private jumpsRemaining = 2;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private fastFalling = false;
  private jumpHeld = false;
  private stridePhase = 0;
  private spinAngle = 0;
  private spinning = false;
  private squashX = 1;
  private squashY = 1;
  private blinkTimer = 2.6;
  private isBlinking = false;
  private dustTimer = 0;
  private scarfPoints: Array<{ x: number; y: number }> = [];

  // World entities
  private clouds: Cloud[] = [];
  private hillDecor: HillDecor[] = [];
  private groundDetails: GroundDetail[] = [];
  private obstacles: Obstacle[] = [];
  private particles: Particle[] = [];
  private motes: Mote[] = [];
  private nextSpawnDistance = 420;
  private lastObstacleKind: ObstacleKind | null = null;

  constructor(canvas: HTMLCanvasElement, onHudChange: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onHudChange = onHudChange;
    this.audio = new CalmAudio(readStoredBool(STORAGE_MUTED));
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    this.resize();
    this.seedWorld();
    this.resetRunner();
    this.emitHud(true);
    this.startLoop();
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(320, rect.height || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Responsive framing: ensure generous forward sightline on narrow mobile viewports
    // while keeping lush panoramic scale on wide desktop screens
    const targetScale = w < 720 ? Math.min(w / 540, h / 460) : h / 540;
    this.scale = Math.max(0.58, Math.min(1.85, targetScale));
    this.worldW = w / this.scale;
    this.worldH = h / this.scale;
    this.groundY = this.worldH - PHYSICS.groundHeight;
    this.runnerX = Math.max(88, Math.min(220, this.worldW * 0.21));

    if (this.grounded) {
      this.runnerY = this.groundY;
    } else {
      this.runnerY = Math.min(this.runnerY, this.groundY);
    }
  }

  public getSnapshot(): HudSnapshot {
    return {
      phase: this.phase,
      score: Math.floor(this.score),
      highScore: this.highScore,
      speedMultiplier: this.getSpeedMultiplier(),
      isNewBest: this.isNewBest,
      muted: this.audio.isMuted(),
      milestoneTick: this.milestoneTick,
    };
  }

  private getSpeedMultiplier(): number {
    return Math.round((this.speed / PHYSICS.baseSpeed) * 10) / 10;
  }

  public toggleMute(): void {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    writeStorage(STORAGE_MUTED, String(next));
    if (!next) {
      this.audio.unlock();
      this.audio.jump();
    }
    this.emitHud(true);
  }

  public startGame(): void {
    this.phase = 'playing';
    this.score = 0;
    this.distance = 0;
    this.speed = PHYSICS.baseSpeed;
    this.isNewBest = false;
    this.lastMilestone = 0;
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.obstacles = [];
    this.particles = [];
    this.lastObstacleKind = null;
    this.nextSpawnDistance = Math.max(380, this.worldW * 0.55);
    this.resetRunner();
    this.audio.start();
    this.emitHud(true);
  }

  public triggerJumpDown(): void {
    this.audio.unlock();
    if (this.phase === 'title' || this.phase === 'gameover') {
      this.startGame();
      return;
    }
    this.jumpHeld = true;
    this.jumpBufferTimer = PHYSICS.jumpBuffer;
  }

  public triggerJumpUp(): void {
    this.jumpHeld = false;
    // Variable jump height: gently cap upward velocity when releasing jump early
    if (this.phase === 'playing' && this.runnerVy < -240 && !this.fastFalling) {
      this.runnerVy *= PHYSICS.jumpCutFactor;
    }
  }

  public triggerFastFall(): void {
    if (this.phase !== 'playing') return;
    if (!this.grounded && !this.fastFalling) {
      this.fastFalling = true;
      this.runnerVy = Math.max(this.runnerVy, PHYSICS.fastFallImpulse);
      this.squashX = 0.78;
      this.squashY = 1.28;
      this.audio.fastFall();
      for (let i = 0; i < 4; i++) {
        this.particles.push({
          x: this.runnerX + (Math.random() - 0.5) * 24,
          y: this.runnerY - PHYSICS.runnerHeight * (0.4 + Math.random() * 0.6),
          vx: -this.speed * 0.15,
          vy: -140 - Math.random() * 90,
          size: 3,
          alpha: 0.7,
          life: 0,
          maxLife: 0.22 + Math.random() * 0.1,
          color: PALETTE.ring,
          shape: 'streak',
        });
      }
    } else if (this.grounded) {
      // Subtle grounded dip feedback when tapping Down on the ground
      this.squashX = 1.12;
      this.squashY = 0.88;
    }
  }

  private resetRunner(): void {
    this.runnerY = this.groundY;
    this.runnerVy = 0;
    this.grounded = true;
    this.jumpsRemaining = 2;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.fastFalling = false;
    this.jumpHeld = false;
    this.spinning = false;
    this.spinAngle = 0;
    this.squashX = 1;
    this.squashY = 1;
    this.scarfPoints = [];
    for (let i = 0; i < 6; i++) {
      this.scarfPoints.push({
        x: this.runnerX - 10 - i * 8,
        y: this.runnerY - 30,
      });
    }
  }

  private seedWorld(): void {
    this.clouds = [];
    const cloudCount = 8;
    for (let i = 0; i < cloudCount; i++) {
      const layer: 0 | 1 = i % 2 === 0 ? 0 : 1;
      this.clouds.push({
        x: (this.worldW / cloudCount) * i + Math.random() * 140,
        y: layer === 0 ? 55 + Math.random() * 95 : 100 + Math.random() * 95,
        w: layer === 0 ? 92 + Math.random() * 58 : 68 + Math.random() * 44,
        h: layer === 0 ? 28 + Math.random() * 14 : 22 + Math.random() * 10,
        speedFactor: layer === 0 ? 0.09 : 0.16,
        alpha: layer === 0 ? 0.72 : 0.9,
        layer,
      });
    }

    this.hillDecor = [];
    for (let x = -40; x < Math.max(1800, this.worldW + 600); x += 88 + Math.random() * 95) {
      const r = Math.random();
      this.hillDecor.push({
        x,
        size: 0.8 + Math.random() * 0.55,
        kind: r < 0.45 ? 'tree' : r < 0.78 ? 'bush' : 'pine',
      });
    }

    this.groundDetails = [];
    for (let x = 0; x < Math.max(1800, this.worldW + 400); x += 38 + Math.random() * 56) {
      const r = Math.random();
      this.groundDetails.push({
        x,
        yOffset: r < 0.5 ? 20 + Math.random() * 68 : 2,
        w: 6 + Math.random() * 10,
        h: 3 + Math.random() * 4,
        kind: r < 0.5 ? 'pebble' : r < 0.84 ? 'tuft' : 'flower',
      });
    }

    this.motes = [];
    const moteCount = this.reducedMotion ? 8 : 20;
    for (let i = 0; i < moteCount; i++) {
      this.motes.push({
        x: Math.random() * Math.max(1200, this.worldW),
        y: 40 + Math.random() * (this.groundY - 70),
        r: 1.5 + Math.random() * 2.4,
        vx: -14 - Math.random() * 22,
        vy: -4 + Math.random() * 8,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.25 + Math.random() * 0.35,
      });
    }
  }

  private startLoop(): void {
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      // Clamp dt to protect physics against tab-switching spikes
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.elapsedTime += dt;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateParticles(dt * 0.35);
      return;
    }

    // Idle gentle cruise speed during title screen, static gentle drift on game over
    const activeScrollSpeed =
      this.phase === 'playing'
        ? this.speed
        : this.phase === 'title'
          ? 120
          : 26;

    this.distance += activeScrollSpeed * dt;
    this.updateParallax(dt, activeScrollSpeed);
    this.updateMotes(dt, activeScrollSpeed);
    this.updateParticles(dt);

    // Blink animation
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      if (this.isBlinking) {
        this.isBlinking = false;
        this.blinkTimer = 2.1 + Math.random() * 3.4;
      } else {
        this.isBlinking = true;
        this.blinkTimer = 0.12;
      }
    }

    if (this.phase === 'title') {
      // Peaceful idle jog on the start screen
      this.stridePhase += dt * 7.8;
      this.runnerY = this.groundY;
      this.squashX += (1 - this.squashX) * Math.min(1, dt * 14);
      this.squashY += (1 - this.squashY) * Math.min(1, dt * 14);
      this.updateScarf(dt, 145);
      return;
    }

    if (this.phase === 'gameover') {
      this.updateScarf(dt, 45);
      return;
    }

    // --- Active gameplay ---
    // Smooth asymptotic speed progression: exciting and fair across long runs
    this.speed =
      PHYSICS.baseSpeed +
      (PHYSICS.maxSpeed - PHYSICS.baseSpeed) * (1 - Math.exp(-this.distance / 5200));

    this.score += (this.speed / PHYSICS.baseSpeed) * PHYSICS.scoreRate * dt;
    const intScore = Math.floor(this.score);

    // Milestone chime every 100 points
    const currentMilestone = Math.floor(intScore / 100);
    if (currentMilestone > this.lastMilestone && currentMilestone > 0) {
      this.lastMilestone = currentMilestone;
      this.milestoneTick += 1;
      this.audio.milestone();
      this.spawnMilestoneShimmer();
    }

    if (intScore > this.highScore) {
      this.highScore = intScore;
      this.isNewBest = true;
      writeStorage(STORAGE_HIGH_SCORE, String(this.highScore));
    }

    this.updateRunnerPhysics(dt);
    this.updateScarf(dt, this.speed);
    this.updateObstacles(dt);

    // Emit HUD snapshot only when integer score or speed changes
    const speedMult = this.getSpeedMultiplier();
    if (intScore !== this.lastReportedScore || speedMult !== this.lastReportedSpeed) {
      this.emitHud(false);
    }
  }

  private updateRunnerPhysics(dt: number): void {
    // Decrement coyote & jump buffer timers
    if (this.grounded) {
      this.coyoteTimer = PHYSICS.coyoteTime;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // Consume buffered jump when allowed (ground / coyote / double-jump)
    if (this.jumpBufferTimer > 0) {
      if (this.coyoteTimer > 0) {
        this.performJump(false);
      } else if (this.jumpsRemaining > 0) {
        this.performJump(true);
      }
    }

    // Gravity integration
    if (!this.grounded) {
      const g = this.fastFalling ? PHYSICS.fastFallGravity : PHYSICS.gravity;
      // Slightly floatier peak if holding jump near apex for ultra-responsive feel
      const apexAssist =
        !this.fastFalling && this.jumpHeld && Math.abs(this.runnerVy) < 110 ? 0.8 : 1;
      this.runnerVy += g * apexAssist * dt;
      this.runnerY += this.runnerVy * dt;

      if (this.spinning) {
        this.spinAngle += dt * 15.5;
        if (this.spinAngle >= Math.PI * 2) {
          this.spinAngle = 0;
          this.spinning = false;
        }
      }

      if (this.runnerY >= this.groundY) {
        this.runnerY = this.groundY;
        const impactVy = this.runnerVy;
        this.runnerVy = 0;
        this.grounded = true;
        this.jumpsRemaining = 2;
        this.spinning = false;
        this.spinAngle = 0;

        // Impact squash proportional to landing speed
        const intensity = Math.min(1, impactVy / 900);
        this.squashX = 1 + 0.24 * intensity;
        this.squashY = 1 - 0.2 * intensity;
        this.fastFalling = false;
        this.audio.land();
        this.spawnLandingDust(intensity > 0.7 ? 7 : 4);
      }
    } else {
      // Stride cadence tracks current runner speed
      this.stridePhase += dt * (11.5 * (this.speed / PHYSICS.baseSpeed));
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.14 + Math.random() * 0.08;
        this.particles.push({
          x: this.runnerX - 10,
          y: this.groundY - 2,
          vx: -this.speed * 0.26 - Math.random() * 40,
          vy: -18 - Math.random() * 35,
          size: 3 + Math.random() * 3.5,
          alpha: 0.62,
          life: 0,
          maxLife: 0.34 + Math.random() * 0.14,
          color: PALETTE.dust,
          shape: 'circle',
        });
      }
    }

    // Spring squash/stretch back toward (1, 1)
    const recover = Math.min(1, dt * 14);
    this.squashX += (1 - this.squashX) * recover;
    this.squashY += (1 - this.squashY) * recover;
  }

  private performJump(isDouble: boolean): void {
    this.jumpBufferTimer = 0;
    this.grounded = false;
    this.fastFalling = false;

    if (!isDouble) {
      this.coyoteTimer = 0;
      this.jumpsRemaining = 1;
      this.runnerVy = PHYSICS.jumpVel;
      this.squashX = 0.8;
      this.squashY = 1.24;
      this.audio.jump();
      this.spawnLandingDust(5);
    } else {
      this.jumpsRemaining = 0;
      this.runnerVy = PHYSICS.doubleJumpVel;
      this.squashX = 0.84;
      this.squashY = 1.18;
      this.spinning = !this.reducedMotion;
      this.spinAngle = 0;
      this.audio.doubleJump();
      // Crisp expanding ring at the runner's feet for double-jump clarity
      this.particles.push({
        x: this.runnerX,
        y: this.runnerY - 4,
        vx: -this.speed * 0.12,
        vy: 0,
        size: 12,
        alpha: 0.85,
        life: 0,
        maxLife: 0.32,
        color: PALETTE.ring,
        shape: 'ring',
      });
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6;
        this.particles.push({
          x: this.runnerX,
          y: this.runnerY - 6,
          vx: Math.cos(ang) * 70 - this.speed * 0.15,
          vy: Math.sin(ang) * 40,
          size: 3.2,
          alpha: 0.78,
          life: 0,
          maxLife: 0.28,
          color: PALETTE.scarfLight,
          shape: 'circle',
        });
      }
    }
  }

  private spawnLandingDust(count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: this.runnerX + (Math.random() - 0.5) * 18,
        y: this.groundY - 2,
        vx: -this.speed * 0.18 + (Math.random() - 0.5) * 110,
        vy: -30 - Math.random() * 75,
        size: 3.5 + Math.random() * 4,
        alpha: 0.65,
        life: 0,
        maxLife: 0.3 + Math.random() * 0.18,
        color: PALETTE.dust,
        shape: 'circle',
      });
    }
  }

  private spawnMilestoneShimmer(): void {
    for (let i = 0; i < 10; i++) {
      this.particles.push({
        x: this.runnerX + (Math.random() - 0.5) * 42,
        y: this.runnerY - 12 - Math.random() * 34,
        vx: -this.speed * 0.12 + (Math.random() - 0.5) * 90,
        vy: -90 - Math.random() * 110,
        size: 3 + Math.random() * 3.5,
        alpha: 0.9,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
        color: i % 2 === 0 ? PALETTE.gold : PALETTE.ring,
        shape: 'circle',
      });
    }
  }

  private spawnCrashBurst(): void {
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 240;
      this.particles.push({
        x: this.runnerX,
        y: this.runnerY - PHYSICS.runnerHeight * 0.45,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: 4 + Math.random() * 5,
        alpha: 0.9,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.25,
        color: i % 3 === 0 ? PALETTE.coral : i % 3 === 1 ? PALETTE.coralLight : PALETTE.dust,
        shape: 'circle',
      });
    }
  }

  private updateScarf(dt: number, windSpeed: number): void {
    if (this.scarfPoints.length === 0) return;
    // Anchor at runner's neck
    const bob = this.grounded ? Math.sin(this.stridePhase * 2) * 2.5 : 0;
    this.scarfPoints[0].x = this.runnerX - 10;
    this.scarfPoints[0].y = this.runnerY - 28 + bob;

    const segLen = 7.5;
    for (let i = 1; i < this.scarfPoints.length; i++) {
      const prev = this.scarfPoints[i - 1];
      const curr = this.scarfPoints[i];
      curr.x -= windSpeed * dt * 0.35;
      curr.y += Math.sin(this.elapsedTime * 12 + i * 0.95) * (windSpeed / 380) * 58 * dt;
      // Gently trail upward when falling fast, downward when rising
      curr.y += -this.runnerVy * 0.014 * dt * 10;

      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      curr.x = prev.x + (dx / dist) * segLen;
      curr.y = prev.y + (dy / dist) * segLen;
    }
  }

  private updateParallax(dt: number, scrollSpeed: number): void {
    for (const c of this.clouds) {
      c.x -= (scrollSpeed * c.speedFactor + 8) * dt;
      if (c.x + c.w < -60) {
        c.x = this.worldW + 60 + Math.random() * 140;
        c.y = c.layer === 0 ? 50 + Math.random() * 90 : 95 + Math.random() * 95;
      }
    }

    let maxDecorX = 0;
    for (const d of this.hillDecor) {
      d.x -= scrollSpeed * 0.28 * dt;
      if (d.x > maxDecorX) maxDecorX = d.x;
    }
    for (const d of this.hillDecor) {
      if (d.x < -80) {
        d.x = Math.max(this.worldW + 80, maxDecorX + 85 + Math.random() * 95);
        maxDecorX = d.x;
      }
    }

    let maxGroundX = 0;
    for (const g of this.groundDetails) {
      g.x -= scrollSpeed * dt;
      if (g.x > maxGroundX) maxGroundX = g.x;
    }
    for (const g of this.groundDetails) {
      if (g.x < -40) {
        g.x = Math.max(this.worldW + 20, maxGroundX + 36 + Math.random() * 54);
        maxGroundX = g.x;
      }
    }
  }

  private updateMotes(dt: number, scrollSpeed: number): void {
    for (const m of this.motes) {
      m.x += (m.vx - scrollSpeed * 0.14) * dt;
      m.y += Math.sin(this.elapsedTime * 1.4 + m.phase) * 9 * dt;
      if (m.x < -20) {
        m.x = this.worldW + 20 + Math.random() * 120;
        m.y = 40 + Math.random() * (this.groundY - 70);
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.shape === 'circle') {
        p.vy += 320 * dt;
      }
      if (p.shape === 'ring') {
        p.size += 115 * dt;
      }
    }
  }

  private updateObstacles(dt: number): void {
    this.nextSpawnDistance -= this.speed * dt;
    if (this.nextSpawnDistance <= 0) {
      this.spawnObstacle();
    }

    // Runner hitbox inset generously for fair, exhilarating near-misses
    const rx = this.runnerX - 11;
    const ry = this.runnerY - 38;
    const rw = 22;
    const rh = 34;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.x -= this.speed * dt;

      if (ob.kind === 'kite') {
        ob.bobPhase += dt * 4.2;
      }

      if (ob.x + ob.w < -100) {
        this.obstacles.splice(i, 1);
        continue;
      }

      // Compute obstacle visual Y
      const obY = ob.kind === 'kite' ? ob.y + Math.sin(ob.bobPhase) * 9 : ob.y;

      // Forgiving inset hitbox per obstacle shape
      const padX = ob.kind === 'kite' ? 7 : 6;
      const padTop = ob.kind === 'mound' ? 9 : 6;
      const ox = ob.x + padX;
      const oy = obY + padTop;
      const ow = ob.w - padX * 2;
      const oh = ob.h - padTop;

      if (rx < ox + ow && rx + rw > ox && ry < oy + oh && ry + rh > oy) {
        this.triggerGameOver();
        return;
      }
    }
  }

  private spawnObstacle(): void {
    const score = Math.floor(this.score);
    const pool: ObstacleKind[] = ['mound', 'pillar'];
    if (score >= 35) pool.push('twin');
    if (score >= 100) pool.push('spire');
    if (score >= 180) pool.push('kite');

    // Avoid repeating identical tall/kite obstacle twice in a row for varied rhythm
    let kind = pool[Math.floor(Math.random() * pool.length)];
    if (kind === this.lastObstacleKind && (kind === 'kite' || kind === 'spire')) {
      kind = pool[0];
    }
    this.lastObstacleKind = kind;

    const spawnX = this.worldW + 70;
    let ob: Obstacle;

    switch (kind) {
      case 'mound': {
        const w = 52 + Math.random() * 14;
        const h = 38 + Math.random() * 10;
        ob = { kind, x: spawnX, y: this.groundY - h, w, h, bobPhase: 0, passed: false };
        break;
      }
      case 'pillar': {
        const w = 34 + Math.random() * 10;
        const h = 56 + Math.random() * 18;
        ob = { kind, x: spawnX, y: this.groundY - h, w, h, bobPhase: 0, passed: false };
        break;
      }
      case 'twin': {
        const w = 68;
        const h = 50 + Math.random() * 10;
        ob = { kind, x: spawnX, y: this.groundY - h, w, h, bobPhase: 0, passed: false };
        break;
      }
      case 'spire': {
        const w = 32;
        const h = 84 + Math.random() * 14;
        ob = { kind, x: spawnX, y: this.groundY - h, w, h, bobPhase: 0, passed: false };
        break;
      }
      case 'kite': {
        const w = 48;
        const h = 32;
        // Hover at a comfortable height: pass underneath easily or double-jump over
        const altitude = 66 + Math.random() * 34;
        ob = {
          kind,
          x: spawnX,
          y: this.groundY - altitude - h,
          w,
          h,
          bobPhase: Math.random() * Math.PI * 2,
          passed: false,
        };
        break;
      }
    }

    this.obstacles.push(ob);

    // Distance until next obstacle scales fairly with current speed
    const baseGap = 250 + this.speed * 0.44;
    const variance = 110 + Math.random() * Math.min(260, this.speed * 0.34);
    this.nextSpawnDistance = baseGap + variance;
  }

  private triggerGameOver(): void {
    this.phase = 'gameover';
    this.hitstopTimer = this.reducedMotion ? 0 : 0.065;
    this.shakeTimer = this.reducedMotion ? 0 : 0.28;
    this.shakeIntensity = 7;
    this.audio.gameOver();
    this.spawnCrashBurst();
    const finalScore = Math.floor(this.score);
    if (finalScore > this.highScore) {
      this.highScore = finalScore;
      this.isNewBest = true;
      writeStorage(STORAGE_HIGH_SCORE, String(this.highScore));
    }
    this.emitHud(true);
  }

  private emitHud(force: boolean): void {
    const intScore = Math.floor(this.score);
    const speedMult = this.getSpeedMultiplier();
    if (!force && intScore === this.lastReportedScore && speedMult === this.lastReportedSpeed) {
      return;
    }
    this.lastReportedScore = intScore;
    this.lastReportedSpeed = speedMult;
    this.onHudChange(this.getSnapshot());
  }

  // ============================================================
  // Rendering
  // ============================================================

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    // Scale virtual world coordinates cleanly into CSS pixels
    ctx.scale(this.scale, this.scale);

    // Micro camera shake on collision
    if (this.shakeTimer > 0) {
      const mag = this.shakeIntensity * (this.shakeTimer / 0.28);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    this.drawSkyAndSun(ctx);
    this.drawClouds(ctx, 0);
    this.drawHills(ctx, PALETTE.hillFar, 0.11, 108, 36, 0.0028, 0.6);
    this.drawClouds(ctx, 1);
    this.drawHillsWithDecor(ctx);
    this.drawHills(ctx, PALETTE.hillNear, 0.48, 34, 15, 0.0052, 2.4);
    this.drawMotes(ctx);
    this.drawGround(ctx);
    this.drawObstacles(ctx);
    this.drawParticles(ctx, 'behind');
    this.drawRunner(ctx);
    this.drawParticles(ctx, 'front');

    ctx.restore();
  }

  private drawSkyAndSun(ctx: CanvasRenderingContext2D): void {
    const grad = ctx.createLinearGradient(0, 0, 0, this.groundY);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.58, PALETTE.skyMid);
    grad.addColorStop(1, PALETTE.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(-20, -20, this.worldW + 40, this.worldH + 40);

    // Minimal breathing sun disc
    const sunX = this.worldW * 0.78;
    const sunY = Math.min(148, this.groundY * 0.34);
    const pulse = this.reducedMotion ? 0 : Math.sin(this.elapsedTime * 0.9) * 5;

    ctx.fillStyle = PALETTE.sunHaloOuter;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 96 + pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.sunHalo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 68 + pulse * 0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawClouds(ctx: CanvasRenderingContext2D, layer: 0 | 1): void {
    for (const c of this.clouds) {
      if (c.layer !== layer) continue;
      ctx.save();
      ctx.globalAlpha = c.alpha;
      const r = c.h / 2;

      // Subtle flat underside shade
      ctx.fillStyle = PALETTE.cloudShade;
      this.roundRect(ctx, c.x, c.y + 3, c.w, c.h, r);
      ctx.fill();

      // Main cloud capsule
      ctx.fillStyle = PALETTE.cloud;
      this.roundRect(ctx, c.x, c.y, c.w, c.h, r);
      ctx.fill();

      // Gentle upper puff dome
      ctx.beginPath();
      ctx.arc(c.x + c.w * 0.36, c.y + c.h * 0.14, c.h * 0.56, Math.PI, 0, false);
      ctx.arc(c.x + c.w * 0.62, c.y + c.h * 0.18, c.h * 0.44, Math.PI, 0, false);
      ctx.fill();

      ctx.restore();
    }
  }

  private hillHeightAt(
    worldX: number,
    baseOffset: number,
    amplitude: number,
    freq: number,
    phase: number
  ): number {
    return (
      this.groundY -
      baseOffset -
      (Math.sin(worldX * freq + phase) * 0.62 +
        Math.sin(worldX * freq * 1.9 + phase * 1.7) * 0.38) *
        amplitude
    );
  }

  private drawHills(
    ctx: CanvasRenderingContext2D,
    color: string,
    speedFactor: number,
    baseOffset: number,
    amplitude: number,
    freq: number,
    phase: number
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-20, this.groundY + 12);
    const step = 28;
    const scroll = this.distance * speedFactor;
    for (let x = -20; x <= this.worldW + 40; x += step) {
      const y = this.hillHeightAt(x + scroll, baseOffset, amplitude, freq, phase);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(this.worldW + 40, this.groundY + 12);
    ctx.closePath();
    ctx.fill();
  }

  private drawHillsWithDecor(ctx: CanvasRenderingContext2D): void {
    const speedFactor = 0.28;
    const baseOffset = 68;
    const amplitude = 26;
    const freq = 0.0038;
    const phase = 1.25;
    const scroll = this.distance * speedFactor;

    this.drawHills(ctx, PALETTE.hillMid, speedFactor, baseOffset, amplitude, freq, phase);

    // Subtle minimalist trees & bushes anchored smoothly to the midground ridge
    for (const d of this.hillDecor) {
      if (d.x < -50 || d.x > this.worldW + 60) continue;
      const y = this.hillHeightAt(d.x + scroll, baseOffset, amplitude, freq, phase) + 4;
      const s = d.size;

      if (d.kind === 'bush') {
        ctx.fillStyle = '#AEC0B0';
        ctx.beginPath();
        ctx.arc(d.x, y, 11 * s, Math.PI, 0);
        ctx.arc(d.x + 11 * s, y + 1, 8.5 * s, Math.PI, 0);
        ctx.fill();
      } else if (d.kind === 'tree') {
        // Trunk
        ctx.fillStyle = '#8FA492';
        this.roundRect(ctx, d.x - 2 * s, y - 16 * s, 4 * s, 20 * s, 2);
        ctx.fill();
        // Rounded lollipop canopy
        ctx.fillStyle = '#A8BCAA';
        ctx.beginPath();
        ctx.arc(d.x, y - 22 * s, 11 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Minimal rounded pine
        ctx.fillStyle = '#9FB5A2';
        ctx.beginPath();
        ctx.moveTo(d.x, y - 30 * s);
        ctx.quadraticCurveTo(d.x + 10 * s, y - 12 * s, d.x + 9 * s, y);
        ctx.lineTo(d.x - 9 * s, y);
        ctx.quadraticCurveTo(d.x - 10 * s, y - 12 * s, d.x, y - 30 * s);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawMotes(ctx: CanvasRenderingContext2D): void {
    for (const m of this.motes) {
      ctx.fillStyle = PALETTE.cloud;
      ctx.globalAlpha = m.alpha;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawGround(ctx: CanvasRenderingContext2D): void {
    // Upper crisp sage turf strip
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(-20, this.groundY, this.worldW + 40, 18);

    // Subtle soft horizon edge line
    ctx.fillStyle = PALETTE.groundLine;
    ctx.fillRect(-20, this.groundY, this.worldW + 40, 2.5);

    // Main muted sage earth body
    ctx.fillStyle = PALETTE.groundBody;
    ctx.fillRect(-20, this.groundY + 18, this.worldW + 40, this.worldH - this.groundY + 30);

    // Soft deeper lower band for visual weight
    ctx.fillStyle = PALETTE.groundDeep;
    ctx.fillRect(-20, this.groundY + 72, this.worldW + 40, this.worldH - this.groundY);

    // Scrolling surface details (pebbles, tiny grass blades, minimal cream blossoms)
    for (const g of this.groundDetails) {
      if (g.x < -20 || g.x > this.worldW + 20) continue;
      if (g.kind === 'pebble') {
        ctx.fillStyle = PALETTE.pebble;
        ctx.globalAlpha = 0.42;
        this.roundRect(ctx, g.x, this.groundY + g.yOffset, g.w, g.h, g.h / 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (g.kind === 'tuft') {
        ctx.fillStyle = PALETTE.groundTop;
        ctx.beginPath();
        ctx.ellipse(g.x, this.groundY - 1, 2.2, 5.5, -0.25, 0, Math.PI * 2);
        ctx.ellipse(g.x + 4.5, this.groundY - 0.5, 2, 4.5, 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = PALETTE.groundLine;
        ctx.fillRect(g.x - 0.7, this.groundY - 9, 1.4, 9);
        ctx.fillStyle = PALETTE.flower;
        ctx.beginPath();
        ctx.arc(g.x, this.groundY - 10, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.flowerCenter;
        ctx.beginPath();
        ctx.arc(g.x, this.groundY - 10, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawObstacles(ctx: CanvasRenderingContext2D): void {
    for (const ob of this.obstacles) {
      const y = ob.kind === 'kite' ? ob.y + Math.sin(ob.bobPhase) * 9 : ob.y;

      // Ground contact shadow
      ctx.fillStyle = PALETTE.coralShadow;
      ctx.beginPath();
      if (ob.kind === 'kite') {
        const altitude = Math.max(0, this.groundY - (y + ob.h));
        const shadowScale = Math.max(0.45, 1 - altitude / 220);
        ctx.ellipse(ob.x + ob.w / 2, this.groundY + 5, ob.w * 0.44 * shadowScale, 4.2 * shadowScale, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(ob.x + ob.w / 2, this.groundY + 5, ob.w * 0.52, 5, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      if (ob.kind === 'mound') {
        // Smooth rounded dome boulder
        ctx.fillStyle = PALETTE.coral;
        ctx.beginPath();
        ctx.moveTo(ob.x, this.groundY + 2);
        ctx.quadraticCurveTo(ob.x + ob.w * 0.14, y, ob.x + ob.w * 0.5, y);
        ctx.quadraticCurveTo(ob.x + ob.w * 0.86, y, ob.x + ob.w, this.groundY + 2);
        ctx.closePath();
        ctx.fill();

        // Sunlit top-left highlight arc
        ctx.fillStyle = PALETTE.coralLight;
        ctx.beginPath();
        ctx.ellipse(ob.x + ob.w * 0.36, y + ob.h * 0.36, ob.w * 0.16, ob.h * 0.2, -0.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (ob.kind === 'twin') {
        const leftW = 30;
        const leftH = ob.h * 0.76;
        const rightW = 30;
        const rightH = ob.h;
        this.drawCoralPillar(ctx, ob.x, this.groundY - leftH, leftW, leftH, 13);
        this.drawCoralPillar(ctx, ob.x + ob.w - rightW, this.groundY - rightH, rightW, rightH, 13);
      } else if (ob.kind === 'pillar') {
        this.drawCoralPillar(ctx, ob.x, y, ob.w, ob.h, 14);
      } else if (ob.kind === 'spire') {
        this.drawCoralPillar(ctx, ob.x, y, ob.w, ob.h, 14);
        // Subtle minimalist ring accent band near top
        ctx.fillStyle = PALETTE.skyMid;
        ctx.globalAlpha = 0.65;
        this.roundRect(ctx, ob.x + 6, y + 18, ob.w - 12, 4, 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (ob.kind === 'kite') {
        // Gentle floating pastel kite / glider
        const cx = ob.x + ob.w / 2;
        const cy = y + ob.h / 2;
        const wingFlap = Math.sin(this.elapsedTime * 7.5 + ob.bobPhase) * 4;

        // Soft trailing tail ribbon
        ctx.strokeStyle = PALETTE.coralLight;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ob.x + ob.w - 8, cy);
        ctx.quadraticCurveTo(
          ob.x + ob.w + 8,
          cy + wingFlap * 1.1,
          ob.x + ob.w + 20,
          cy - wingFlap * 0.4
        );
        ctx.stroke();

        // Rounded sleek body
        ctx.fillStyle = PALETTE.coral;
        ctx.beginPath();
        ctx.moveTo(ob.x, cy);
        ctx.quadraticCurveTo(cx - 4, y - wingFlap * 0.6, ob.x + ob.w, cy);
        ctx.quadraticCurveTo(cx - 4, y + ob.h + wingFlap * 0.6, ob.x, cy);
        ctx.closePath();
        ctx.fill();

        // Inner highlight
        ctx.fillStyle = PALETTE.coralLight;
        ctx.beginPath();
        ctx.ellipse(cx - 5, cy - 3, 10, 4.5, -0.1, 0, Math.PI * 2);
        ctx.fill();

        // Tiny cream eye dot on front
        ctx.fillStyle = PALETTE.skyMid;
        ctx.beginPath();
        ctx.arc(ob.x + 12, cy - 1, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawCoralPillar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number
  ): void {
    // Deep right bevel
    ctx.fillStyle = PALETTE.coralDeep;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h + 4, [radius, radius, 4, 4]);
    ctx.fill();

    // Main dusty coral face
    ctx.fillStyle = PALETTE.coral;
    ctx.beginPath();
    ctx.roundRect(x, y, w - 4, h + 4, [radius, radius, 4, 4]);
    ctx.fill();

    // Soft cream-coral highlight strip on left edge
    ctx.fillStyle = PALETTE.coralLight;
    this.roundRect(ctx, x + 5, y + 8, Math.max(4, w * 0.19), Math.max(10, h - 18), 4);
    ctx.fill();
  }

  private drawRunner(ctx: CanvasRenderingContext2D): void {
    // Dynamic ground contact shadow
    const heightAboveGround = Math.max(0, this.groundY - this.runnerY);
    const shadowScale = Math.max(0.32, 1 - heightAboveGround / 230);
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(
      this.runnerX,
      this.groundY + 5,
      19 * shadowScale * this.squashX,
      4.5 * shadowScale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Draw fluttering dusty-coral scarf behind the runner
    if (this.scarfPoints.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = PALETTE.scarf;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(this.scarfPoints[0].x, this.scarfPoints[0].y);
      for (let i = 1; i < this.scarfPoints.length - 1; i++) {
        const xc = (this.scarfPoints[i].x + this.scarfPoints[i + 1].x) / 2;
        const yc = (this.scarfPoints[i].y + this.scarfPoints[i + 1].y) / 2;
        ctx.quadraticCurveTo(this.scarfPoints[i].x, this.scarfPoints[i].y, xc, yc);
      }
      const last = this.scarfPoints[this.scarfPoints.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();

      // Lighter inner stripe for depth
      ctx.strokeStyle = PALETTE.scarfLight;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    // Body transform with squash & stretch, forward lean, and double-jump flip
    const runBob = this.grounded ? Math.abs(Math.sin(this.stridePhase)) * -3.5 : 0;
    const pivotY = this.runnerY - 22 + runBob;

    ctx.save();
    ctx.translate(this.runnerX, pivotY);

    let lean = 0.08;
    if (this.phase === 'gameover') {
      lean = -0.22;
    } else if (!this.grounded) {
      lean = this.fastFalling ? 0.24 : Math.max(-0.14, Math.min(0.22, this.runnerVy / 2200));
    }
    ctx.rotate(lean + this.spinAngle);
    ctx.scale(this.squashX, this.squashY);

    // Animated rounded legs
    const swing = this.grounded
      ? Math.sin(this.stridePhase) * 9
      : this.runnerVy < 0
        ? 5
        : -4;
    const liftA = this.grounded ? Math.max(0, Math.cos(this.stridePhase)) * -5 : -4;
    const liftB = this.grounded ? Math.max(0, -Math.cos(this.stridePhase)) * -5 : -2;

    // Back leg
    ctx.strokeStyle = '#2E3A44';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, 11);
    ctx.lineTo(-4 - swing, 20 + liftB);
    ctx.stroke();

    // Front leg
    ctx.strokeStyle = PALETTE.runner;
    ctx.beginPath();
    ctx.moveTo(4, 11);
    ctx.lineTo(4 + swing, 20 + liftA);
    ctx.stroke();

    // Sleek rounded capsule torso/head silhouette
    ctx.fillStyle = PALETTE.runner;
    this.roundRect(ctx, -15, -24, 30, 39, 15);
    ctx.fill();

    // Soft slate back highlight
    ctx.fillStyle = PALETTE.runnerHighlight;
    ctx.beginPath();
    ctx.ellipse(-6, -11, 5.5, 11, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Warm cream chest patch
    ctx.fillStyle = PALETTE.runnerBelly;
    ctx.beginPath();
    ctx.ellipse(6.5, 1, 6.2, 10.5, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Tiny scarf collar wrap
    ctx.fillStyle = PALETTE.scarf;
    this.roundRect(ctx, -14, -4, 28, 7.5, 3.8);
    ctx.fill();

    // Soft blush cheek
    ctx.fillStyle = PALETTE.blush;
    ctx.beginPath();
    ctx.ellipse(6, -10.5, 3.2, 1.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive eye (blinks gently while running, wide-surprised on game over)
    if (this.phase === 'gameover') {
      ctx.strokeStyle = PALETTE.eye;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4.5, -16.5);
      ctx.lineTo(9.5, -12.5);
      ctx.moveTo(9.5, -16.5);
      ctx.lineTo(4.5, -12.5);
      ctx.stroke();
    } else if (this.isBlinking) {
      ctx.strokeStyle = PALETTE.eye;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4.5, -14.5);
      ctx.lineTo(10.5, -14.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = PALETTE.eye;
      ctx.beginPath();
      ctx.arc(7.5, -14.5, 4.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = PALETTE.pupil;
      ctx.beginPath();
      ctx.arc(8.8, -14.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, pass: 'behind' | 'front'): void {
    for (const p of this.particles) {
      const isBehind = p.shape === 'ring';
      if ((pass === 'behind') !== isBehind) continue;

      const t = p.life / p.maxLife;
      const alpha = p.alpha * (1 - t);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);

      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 3.8 * (1 - t));
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size, p.size * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'streak') {
        ctx.fillStyle = p.color;
        this.roundRect(ctx, p.x - 1.2, p.y - 10, 2.4, 20, 1.2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.size * (1 - t * 0.35)), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const cr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + cr, y);
    ctx.arcTo(x + w, y, x + w, y + h, cr);
    ctx.arcTo(x + w, y + h, x, y + h, cr);
    ctx.arcTo(x, y + h, x, y, cr);
    ctx.arcTo(x, y, x + w, y, cr);
    ctx.closePath();
  }
}
