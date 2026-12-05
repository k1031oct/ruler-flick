import { clamp01, hashString } from './SeededNoise';

/**
 * 【シリーズ共通 FX】コード描画キャラクター・リグ
 *  ・FaceRig  : まばたき／口パク（発言テキストの音節に同期）／表情の切替と驚きの「ビクッ」／呼吸／視線追従
 *  ・HandRig  : 手の位置をバネで追従させる（弾く瞬間の伸び・戻り、王様を守る構え）
 *  ・drawFace / drawHairBack / drawHairFront / drawTorso / drawHand : 画像素材なしの描画部品
 * 机を見下ろす俯瞰構図を前提にしているが、正面寄りの顔アイコンにもそのまま使える。
 */

export type FaceMood = 'calm' | 'happy' | 'smug' | 'shock' | 'panic' | 'cry' | 'focus' | 'angry';

export type HairStyle = 'messy' | 'hime' | 'pompadour' | 'spiky' | 'frizz' | 'slick' | 'labmop' | 'buzz';
export type UniformStyle = 'gakuran' | 'sailor' | 'blazer' | 'labcoat' | 'cardigan' | 'banchou';
export type EyeShape = 'round' | 'sharp' | 'sleepy' | 'sparkle';
export type FaceExtra = 'bandaid' | 'scar' | 'freckles' | 'blush' | 'stubble' | 'mole';

export interface CharacterStyle {
  readonly hair: HairStyle;
  readonly hairHex: string;
  readonly uniform: UniformStyle;
  /** 制服のアクセント（ネクタイ・リボン・腕章） */
  readonly accentHex: string;
  readonly skinHex: string;
  readonly eyes: EyeShape;
  readonly irisHex: string;
  readonly glasses: 'none' | 'round' | 'square';
  readonly bandana: boolean;
  readonly crown: boolean;
  readonly extras: ReadonlyArray<FaceExtra>;
  /** 眉の太さ（0.6〜1.6） */
  readonly browWeight: number;
  /** 平常時の表情 */
  readonly baseMood: FaceMood;
}

export interface AvatarInput {
  readonly bgHex: string;
  readonly hairHex: string;
  readonly hasGlasses?: boolean;
  readonly hasBandana?: boolean;
  readonly hasCrown?: boolean;
  readonly expression?: 'calm' | 'grin' | 'focus' | 'stern';
}

const SKIN_TONES = ['#f1c9a5', '#eec19a', '#f5d2b3', '#e7b48c'];

/** キャラ ID ごとの個性デザイン（無いキャラはアバター情報から自動生成） */
const PRESET_STYLES: Record<string, Partial<CharacterStyle>> = {
  npc_rookie: { hair: 'messy', uniform: 'gakuran', eyes: 'round', extras: ['bandaid'], browWeight: 1.1, baseMood: 'smug' },
  npc_class_rep: { hair: 'hime', uniform: 'sailor', eyes: 'sharp', glasses: 'square', extras: ['mole'], browWeight: 0.7, baseMood: 'calm', accentHex: '#E05A47' },
  npc_comb_weirdo: { hair: 'pompadour', uniform: 'gakuran', eyes: 'sparkle', extras: ['blush'], browWeight: 0.9, baseMood: 'smug' },
  npc_triangle_ace: { hair: 'spiky', uniform: 'gakuran', eyes: 'sharp', extras: ['scar'], browWeight: 1.5, baseMood: 'smug' },
  npc_speed_queen: { hair: 'frizz', uniform: 'sailor', eyes: 'sleepy', extras: ['blush'], browWeight: 0.6, baseMood: 'focus' },
  npc_spin_senpai: { hair: 'slick', uniform: 'cardigan', eyes: 'sleepy', extras: ['stubble'], browWeight: 1.0, baseMood: 'focus' },
  npc_science_doc: { hair: 'labmop', uniform: 'labcoat', eyes: 'round', glasses: 'round', extras: ['freckles'], browWeight: 0.9, baseMood: 'calm' },
  npc_iron_king: { hair: 'buzz', uniform: 'banchou', eyes: 'sharp', extras: ['scar'], browWeight: 1.6, baseMood: 'angry' }
};

const PERSONA_FALLBACK: Record<string, Partial<CharacterStyle>> = {
  balanced: { hair: 'messy', uniform: 'gakuran', eyes: 'round' },
  fortress: { hair: 'hime', uniform: 'blazer', eyes: 'sharp' },
  blitz_spin: { hair: 'spiky', uniform: 'gakuran', eyes: 'sharp' },
  sniper: { hair: 'frizz', uniform: 'sailor', eyes: 'sleepy' },
  tank_boss: { hair: 'buzz', uniform: 'banchou', eyes: 'sharp' }
};

function baseMoodOf(expr: AvatarInput['expression']): FaceMood {
  if (expr === 'grin') return 'smug';
  if (expr === 'focus') return 'focus';
  if (expr === 'stern') return 'angry';
  return 'calm';
}

/** NPC 定義から見た目スタイルを決める */
export function resolveCharacterStyle(id: string, persona: string, avatar: AvatarInput): CharacterStyle {
  const preset = PRESET_STYLES[id] ?? PERSONA_FALLBACK[persona] ?? {};
  const h = hashString(id);
  return {
    hair: preset.hair ?? 'messy',
    hairHex: avatar.hairHex,
    uniform: preset.uniform ?? 'gakuran',
    accentHex: preset.accentHex ?? avatar.bgHex,
    skinHex: SKIN_TONES[h % SKIN_TONES.length],
    eyes: preset.eyes ?? 'round',
    irisHex: preset.irisHex ?? '#2a1d14',
    glasses: preset.glasses ?? (avatar.hasGlasses ? 'round' : 'none'),
    bandana: avatar.hasBandana ?? false,
    crown: avatar.hasCrown ?? false,
    extras: preset.extras ?? [],
    browWeight: preset.browWeight ?? 1,
    baseMood: preset.baseMood ?? baseMoodOf(avatar.expression)
  };
}

// ---------------------------------------------------------------------------
// FaceRig：表情・まばたき・口パク・呼吸・視線
// ---------------------------------------------------------------------------

export interface FaceRigInput {
  /** 表示したい表情（発言・勝敗由来）。null なら平常 */
  readonly mood: FaceMood | null;
  /** 発言中テキスト（口パク用）と経過秒 */
  readonly speechText: string | null;
  readonly speechAgeSec: number;
  /** 視線の向き（頭中心からの相対ベクトル、正規化不要） */
  readonly lookDir: { x: number; y: number } | null;
  readonly thinking: boolean;
}

export class FaceRig {
  /** 0=開 1=閉 */
  public blink = 0;
  /** 0..1 口の開き */
  public mouthOpen = 0;
  public breathePhase = Math.random() * 6;
  /** 表情切替時の「ビクッ」 0..1 */
  public startle = 0;
  public lookX = 0;
  public lookY = 0.4;
  public mood: FaceMood = 'calm';
  /** 表情が切り替わってからの秒数 */
  public moodAge = 0;

  private blinkTimer = 1.5 + Math.random() * 2;
  private blinkT = -1;
  private doubleBlink = false;

  public update(dt: number, input: FaceRigInput, baseMood: FaceMood): void {
    if (dt <= 0) return;
    this.breathePhase += dt * (input.thinking ? 2.4 : 1.6);

    // 表情の切替（驚き系は ビクッ と跳ねる）
    const target = input.mood ?? (input.thinking ? 'focus' : baseMood);
    if (target !== this.mood) {
      this.mood = target;
      this.moodAge = 0;
      if (target === 'shock' || target === 'panic' || target === 'cry') this.startle = 1;
      else this.startle = Math.max(this.startle, 0.35);
    } else {
      this.moodAge += dt;
    }
    this.startle = Math.max(0, this.startle - dt * 3.2);

    // まばたき（ランダム間隔、たまに二度まばたき。驚き中は目を見開いて止まる）
    const eyesFrozen = this.mood === 'shock' && this.moodAge < 0.8;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const dur = 0.13;
      const p = this.blinkT / dur;
      this.blink = p < 0.5 ? p * 2 : Math.max(0, 2 - p * 2);
      if (this.blinkT >= dur) {
        this.blinkT = -1;
        this.blink = 0;
        if (this.doubleBlink) {
          this.doubleBlink = false;
          this.blinkTimer = 0.09;
        } else {
          this.blinkTimer = 1.6 + Math.random() * 3.4;
        }
      }
    } else if (!eyesFrozen) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkT = 0;
        this.doubleBlink = Math.random() < 0.18;
      }
    }

    // 口パク：発言テキストの1文字ごとに母音の開きを変える
    let targetOpen = 0;
    if (input.speechText && input.speechAgeSec >= 0) {
      const text = input.speechText;
      const perChar = 0.075;
      const talkDur = Math.min(2.2, Math.max(0.45, text.length * perChar));
      if (input.speechAgeSec < talkDur) {
        const idx = Math.floor(input.speechAgeSec / perChar) % Math.max(1, text.length);
        const ch = text.charCodeAt(idx);
        const isPause = /[、。…！？!?\s「」]/.test(text[idx] ?? '');
        const vowel = isPause ? 0.05 : 0.35 + ((ch * 7919) % 100) / 160;
        const within = (input.speechAgeSec % perChar) / perChar;
        targetOpen = vowel * Math.sin(Math.PI * within) * 1.15;
      }
    }
    const k = 1 - Math.exp(-dt * 28);
    this.mouthOpen += (targetOpen - this.mouthOpen) * k;

    // 視線（なめらかに追従）
    let lx = 0;
    let ly = 0.45;
    if (input.lookDir) {
      const len = Math.hypot(input.lookDir.x, input.lookDir.y) || 1;
      lx = input.lookDir.x / len;
      ly = input.lookDir.y / len;
    }
    if (this.mood === 'happy' || this.mood === 'cry') {
      lx *= 0.3;
    }
    const lk = 1 - Math.exp(-dt * 8);
    this.lookX += (lx - this.lookX) * lk;
    this.lookY += (ly - this.lookY) * lk;
  }

  /** 呼吸による上下ゆれ（px 比） */
  public breathe(): number {
    return Math.sin(this.breathePhase);
  }
}

// ---------------------------------------------------------------------------
// HandRig：手の位置をバネで追従
// ---------------------------------------------------------------------------

export class HandRig {
  public x = 0;
  public y = 0;
  private vx = 0;
  private vy = 0;
  private initialized = false;

  public update(dt: number, tx: number, ty: number, stiffness = 90, damping = 14): void {
    if (!this.initialized) {
      this.x = tx;
      this.y = ty;
      this.initialized = true;
      return;
    }
    if (dt <= 0) return;
    const step = Math.min(dt, 1 / 30);
    const ax = (tx - this.x) * stiffness - this.vx * damping;
    const ay = (ty - this.y) * stiffness - this.vy * damping;
    this.vx += ax * step;
    this.vy += ay * step;
    this.x += this.vx * step;
    this.y += this.vy * step;
  }

  public reset(): void {
    this.initialized = false;
    this.vx = 0;
    this.vy = 0;
  }
}

// ---------------------------------------------------------------------------
// 描画部品（ctx は頭の中心へ translate 済み、r = 頭の半径）
// ---------------------------------------------------------------------------

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  if (!Number.isFinite(n)) return hex;
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (amt >= 0) {
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
  } else {
    r = Math.round(r * (1 + amt));
    g = Math.round(g * (1 + amt));
    b = Math.round(b * (1 + amt));
  }
  return `rgb(${r}, ${g}, ${b})`;
}

export { shade as shadeHex };

/** 後ろ髪（頭より先に描く） */
export function drawHairBack(ctx: CanvasRenderingContext2D, style: CharacterStyle, r: number, clock: number): void {
  ctx.fillStyle = shade(style.hairHex, -0.15);
  if (style.hair === 'hime') {
    ctx.beginPath();
    ctx.moveTo(-r * 1.08, -r * 0.2);
    ctx.lineTo(-r * 1.14, r * 0.85);
    ctx.quadraticCurveTo(-r * 1.14, r * 1.12, -r * 0.85, r * 1.12);
    ctx.lineTo(r * 0.85, r * 1.12);
    ctx.quadraticCurveTo(r * 1.14, r * 1.12, r * 1.14, r * 0.85);
    ctx.lineTo(r * 1.08, -r * 0.2);
    ctx.arc(0, -r * 0.15, r * 1.08, 0, Math.PI, true);
    ctx.fill();
  } else if (style.hair === 'frizz') {
    // 静電気で逆立つロングヘア
    ctx.beginPath();
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * 0.95 + (i / n) * Math.PI * 1.1;
      const spike = 1.35 + 0.18 * Math.sin(i * 2.3 + clock * 6) + (i % 2 ? 0.12 : 0);
      const px = Math.cos(a) * r * spike;
      const py = Math.sin(a) * r * spike - r * 0.1;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineTo(r * 1.2, r * 1.0);
    ctx.lineTo(-r * 1.2, r * 1.0);
    ctx.closePath();
    ctx.fill();
    // パチパチ火花
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.9)';
    ctx.lineWidth = Math.max(1, r * 0.04);
    for (let i = 0; i < 3; i++) {
      const a = Math.PI * 1.1 + i * 0.4 + Math.sin(clock * 3 + i) * 0.2;
      if (Math.sin(clock * 17 + i * 5) < 0.3) continue;
      const bx = Math.cos(a) * r * 1.5;
      const by = Math.sin(a) * r * 1.5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + r * 0.1, by - r * 0.12);
      ctx.lineTo(bx + r * 0.02, by - r * 0.18);
      ctx.lineTo(bx + r * 0.14, by - r * 0.3);
      ctx.stroke();
    }
  } else if (style.hair === 'labmop') {
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i / 8) * Math.PI;
      ctx.moveTo(0, 0);
      ctx.arc(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85 - r * 0.05, r * 0.42, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

/** 前髪・頭頂部（顔のパーツより後、帽子類より前に描く） */
export function drawHairFront(ctx: CanvasRenderingContext2D, style: CharacterStyle, r: number, clock: number): void {
  const base = style.hairHex;
  const hi = shade(base, 0.28);
  ctx.fillStyle = base;
  ctx.lineJoin = 'round';
  switch (style.hair) {
    case 'messy': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.1, r * 1.04, Math.PI * 1.0, Math.PI * 2.0);
      const tufts = 7;
      for (let i = tufts; i >= 0; i--) {
        const x = -r + (i / tufts) * r * 2;
        const y = -r * 0.25 + (i % 2 ? r * 0.18 : -r * 0.02);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      // アホ毛
      ctx.strokeStyle = base;
      ctx.lineWidth = Math.max(1.5, r * 0.08);
      ctx.beginPath();
      ctx.moveTo(r * 0.1, -r * 1.08);
      ctx.quadraticCurveTo(r * 0.45 + Math.sin(clock * 3) * r * 0.06, -r * 1.55, r * 0.55, -r * 1.25);
      ctx.stroke();
      break;
    }
    case 'hime': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 1.06, Math.PI, Math.PI * 2);
      ctx.lineTo(r * 1.06, -r * 0.05);
      ctx.lineTo(-r * 1.06, -r * 0.05);
      ctx.closePath();
      ctx.fill();
      // ぱっつん前髪
      ctx.fillRect(-r * 0.9, -r * 0.5, r * 1.8, r * 0.3);
      // サイドの姫カット
      ctx.fillRect(-r * 1.06, -r * 0.2, r * 0.28, r * 0.75);
      ctx.fillRect(r * 0.78, -r * 0.2, r * 0.28, r * 0.75);
      break;
    }
    case 'pompadour': {
      // 前髪命：俯くと手前（机側）へせり出す巨大なリーゼントのロール
      ctx.beginPath();
      ctx.arc(0, -r * 0.15, r * 1.03, Math.PI * 1.02, Math.PI * 1.98);
      ctx.closePath();
      ctx.fill();
      const sway = Math.sin(clock * 2.2) * r * 0.04;
      ctx.save();
      ctx.translate(sway, 0);
      ctx.fillStyle = shade(base, -0.2);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.3, r * 0.98, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.38, r * 0.92, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      // ロールの巻き（渦のツヤ）
      ctx.strokeStyle = hi;
      ctx.lineWidth = Math.max(1, r * 0.05);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(r * 0.05, -r * 0.4, r * (0.75 - i * 0.2), r * (0.26 - i * 0.07), 0, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'spiky': {
      ctx.beginPath();
      const n = 9;
      ctx.moveTo(-r * 1.05, -r * 0.1);
      for (let i = 0; i <= n; i++) {
        const a = Math.PI + (i / n) * Math.PI;
        const out = i % 2 === 0 ? 1.45 : 0.98;
        ctx.lineTo(Math.cos(a) * r * out, Math.sin(a) * r * out - r * 0.1);
      }
      ctx.lineTo(r * 1.05, -r * 0.1);
      ctx.lineTo(r * 0.6, -r * 0.42);
      ctx.lineTo(r * 0.3, -r * 0.25);
      ctx.lineTo(0, -r * 0.48);
      ctx.lineTo(-r * 0.3, -r * 0.25);
      ctx.lineTo(-r * 0.6, -r * 0.42);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'frizz': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 1.04, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      // 斜め前髪
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, -r * 0.3);
      ctx.quadraticCurveTo(-r * 0.2, -r * 0.65, r * 0.75, -r * 0.15);
      ctx.lineTo(r * 0.9, -r * 0.55);
      ctx.lineTo(-r * 0.9, -r * 0.7);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'slick': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 1.03, Math.PI * 1.03, Math.PI * 1.97);
      ctx.quadraticCurveTo(r * 0.2, -r * 0.62, -r * 1.0, -r * 0.3);
      ctx.fill();
      ctx.strokeStyle = hi;
      ctx.lineWidth = Math.max(1, r * 0.045);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(-r * 0.1, -r * 0.1, r * (0.65 + i * 0.1), Math.PI * 1.15, Math.PI * 1.75);
        ctx.stroke();
      }
      break;
    }
    case 'labmop': {
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const x = -r * 0.85 + (i / 6) * r * 1.7;
        ctx.moveTo(x + r * 0.3, -r * 0.55);
        ctx.arc(x, -r * 0.55 - (i % 2) * r * 0.1, r * 0.3, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    }
    case 'buzz': {
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 1.01, Math.PI * 1.05, Math.PI * 1.95);
      ctx.quadraticCurveTo(0, -r * 0.62, -r * 0.98, -r * 0.35);
      ctx.fill();
      ctx.globalAlpha = 1;
      // そり込み
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(-r * 0.75, -r * 0.58, r * 0.22, r * 0.07);
      ctx.fillRect(r * 0.53, -r * 0.58, r * 0.22, r * 0.07);
      break;
    }
  }
  // 髪のツヤ（天使の輪）
  if (style.hair !== 'buzz' && style.hair !== 'labmop') {
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1.2, r * 0.07);
    ctx.beginPath();
    ctx.arc(0, -r * 0.1, r * 0.82, Math.PI * 1.25, Math.PI * 1.55);
    ctx.stroke();
  }
}

/**
 * 顔（肌・陰影・目・眉・口・ほお・メガネ・小物）を描く
 */
export function drawFace(ctx: CanvasRenderingContext2D, rig: FaceRig, style: CharacterStyle, r: number, clock: number, skipBase = false): void {
  const mood = rig.mood;
  const line = '#2a1d14';

  if (!skipBase) {
  // 耳
  ctx.fillStyle = shade(style.skinHex, -0.06);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * r * 0.98, r * 0.08, r * 0.16, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 肌（左上からの教室の蛍光灯光源で陰影）
  const skin = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.05);
  skin.addColorStop(0, shade(style.skinHex, 0.12));
  skin.addColorStop(0.7, style.skinHex);
  skin.addColorStop(1, shade(style.skinHex, -0.14));
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70, 40, 25, 0.35)';
  ctx.lineWidth = Math.max(1, r * 0.035);
  ctx.stroke();
  }

  // ショック時は顔に縦線（青ざめ）
  if (mood === 'panic' || mood === 'cry') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(70, 110, 190, 0.18)';
    ctx.fillRect(-r, -r, r * 2, r * 0.9);
    ctx.strokeStyle = 'rgba(40, 60, 140, 0.45)';
    ctx.lineWidth = Math.max(1, r * 0.035);
    for (let i = 0; i < 5; i++) {
      const x = -r * 0.5 + i * r * 0.25;
      ctx.beginPath();
      ctx.moveTo(x, -r * 0.9);
      ctx.lineTo(x, -r * 0.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ほお
  const blushA = style.extras.includes('blush') || mood === 'happy' || mood === 'smug' ? 0.4 : 0.18;
  ctx.fillStyle = `rgba(240, 120, 110, ${blushA})`;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * r * 0.55, r * 0.36, r * 0.17, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 目
  const eyeY = r * 0.12;
  const eyeX = r * 0.38;
  const lookOx = rig.lookX * r * 0.07;
  const lookOy = rig.lookY * r * 0.05;
  const eyeW = style.eyes === 'round' || style.eyes === 'sparkle' ? r * 0.17 : r * 0.15;
  let eyeH = style.eyes === 'round' || style.eyes === 'sparkle' ? r * 0.19 : r * 0.13;
  if (mood === 'shock' || mood === 'panic') eyeH *= 1.3;
  if (mood === 'focus') eyeH *= 0.7;
  const blinkScale = 1 - rig.blink * 0.92;

  const closedArc = mood === 'happy' || mood === 'cry';
  for (const s of [-1, 1]) {
    const ex = s * eyeX;
    ctx.save();
    ctx.translate(ex, eyeY);
    if (closedArc) {
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(1.6, r * 0.07);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (mood === 'happy') ctx.arc(0, eyeH * 0.4, eyeW * 0.9, Math.PI * 1.15, Math.PI * 1.85);
      else ctx.arc(0, -eyeH * 0.2, eyeW * 0.9, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    } else {
      ctx.scale(1, Math.max(0.08, blinkScale));
      // 白目
      ctx.fillStyle = '#fffdf8';
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeW, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
      // 黒目（視線方向へ）
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeW, eyeH, 0, 0, Math.PI * 2);
      ctx.clip();
      const irisR = mood === 'shock' || mood === 'panic' ? eyeW * 0.42 : eyeW * 0.72;
      ctx.fillStyle = style.irisHex;
      ctx.beginPath();
      ctx.ellipse(lookOx, lookOy + eyeH * 0.08, irisR, irisR * 1.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0d0907';
      ctx.beginPath();
      ctx.arc(lookOx, lookOy + eyeH * 0.08, irisR * 0.5, 0, Math.PI * 2);
      ctx.fill();
      // ハイライト
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(lookOx - irisR * 0.35, lookOy - irisR * 0.3, Math.max(1, irisR * 0.3), 0, Math.PI * 2);
      ctx.fill();
      if (style.eyes === 'sparkle') {
        ctx.beginPath();
        ctx.arc(lookOx + irisR * 0.35, lookOy + irisR * 0.35, Math.max(0.8, irisR * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }
      // 上まぶた（眠そう／鋭い目つき）
      if (style.eyes === 'sleepy' || mood === 'smug') {
        ctx.fillStyle = shade(style.skinHex, -0.08);
        ctx.fillRect(-eyeW * 1.2, -eyeH * 1.2, eyeW * 2.4, eyeH * (style.eyes === 'sleepy' ? 0.95 : 0.7));
      }
      ctx.restore();
      // まつげ・上まぶたの線
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(1.4, r * 0.06);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (style.eyes === 'sharp') {
        ctx.moveTo(-eyeW * 1.1 * s, -eyeH * 0.1);
        ctx.lineTo(eyeW * 1.05 * s, -eyeH * 0.75);
      } else {
        const lidTop = style.eyes === 'sleepy' ? -eyeH * 0.25 : -eyeH * 0.95;
        ctx.ellipse(0, 0, eyeW * 1.05, Math.abs(lidTop) + 0.1, 0, Math.PI * 1.1, Math.PI * 1.9);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 眉（表情で角度が変わる）
  const browY = eyeY - r * 0.33 - (mood === 'shock' ? r * 0.08 : 0);
  let tilt = 0;
  if (mood === 'angry' || mood === 'focus') tilt = 0.32;
  else if (mood === 'panic' || mood === 'cry') tilt = -0.35;
  else if (mood === 'smug') tilt = 0.12;
  ctx.strokeStyle = shade(style.hairHex, -0.2);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.5, r * 0.07 * style.browWeight);
  for (const s of [-1, 1]) {
    const lift = mood === 'smug' && s > 0 ? -r * 0.07 : 0;
    ctx.beginPath();
    ctx.moveTo(s * eyeX - s * r * 0.17, browY + lift + tilt * r * 0.18 * -1 * -1);
    ctx.lineTo(s * eyeX + s * r * 0.17, browY + lift - tilt * r * 0.18 * -1 * -1 - (tilt !== 0 ? 0 : r * 0.02));
    ctx.stroke();
  }

  // 鼻
  ctx.strokeStyle = 'rgba(120, 70, 45, 0.5)';
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.beginPath();
  ctx.moveTo(r * 0.02, r * 0.28);
  ctx.lineTo(-r * 0.04, r * 0.36);
  ctx.stroke();

  // 口（表情 × 口パク）
  const mouthY = r * 0.56;
  const open = Math.max(rig.mouthOpen, mood === 'shock' ? 0.7 : mood === 'panic' ? 0.4 : 0);
  ctx.lineWidth = Math.max(1.4, r * 0.06);
  ctx.strokeStyle = '#6e2a1e';
  if (open > 0.06) {
    const mw = r * (mood === 'shock' ? 0.16 : 0.22);
    const mh = r * 0.04 + open * r * 0.22;
    ctx.fillStyle = '#5a1c14';
    ctx.beginPath();
    if (mood === 'happy' || mood === 'smug') {
      ctx.moveTo(-mw, mouthY - mh * 0.2);
      ctx.quadraticCurveTo(0, mouthY - mh * 0.35, mw, mouthY - mh * 0.2);
      ctx.quadraticCurveTo(0, mouthY + mh * 1.4, -mw, mouthY - mh * 0.2);
    } else {
      ctx.ellipse(0, mouthY, mw, mh, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    // 舌
    ctx.fillStyle = '#d9675a';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + mh * 0.45, mw * 0.55, mh * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    if (mood === 'happy') {
      ctx.arc(0, mouthY - r * 0.12, r * 0.22, Math.PI * 0.18, Math.PI * 0.82);
    } else if (mood === 'smug') {
      ctx.moveTo(-r * 0.18, mouthY);
      ctx.quadraticCurveTo(r * 0.05, mouthY + r * 0.06, r * 0.22, mouthY - r * 0.08);
    } else if (mood === 'angry') {
      ctx.moveTo(-r * 0.2, mouthY + r * 0.04);
      ctx.quadraticCurveTo(0, mouthY - r * 0.06, r * 0.2, mouthY + r * 0.04);
    } else if (mood === 'cry') {
      ctx.moveTo(-r * 0.22, mouthY + r * 0.06);
      for (let i = 1; i <= 4; i++) ctx.lineTo(-r * 0.22 + i * r * 0.11, mouthY + (i % 2 ? -r * 0.02 : r * 0.06));
    } else if (mood === 'focus') {
      ctx.moveTo(-r * 0.1, mouthY);
      ctx.lineTo(r * 0.12, mouthY + r * 0.01);
    } else {
      ctx.moveTo(-r * 0.16, mouthY);
      ctx.quadraticCurveTo(0, mouthY + r * 0.05, r * 0.16, mouthY);
    }
    ctx.stroke();
  }

  // 小物
  for (const ex of style.extras) {
    if (ex === 'bandaid') {
      ctx.save();
      ctx.translate(r * 0.55, r * 0.5);
      ctx.rotate(-0.4);
      ctx.fillStyle = '#f3d3a8';
      ctx.fillRect(-r * 0.2, -r * 0.07, r * 0.4, r * 0.14);
      ctx.fillStyle = '#e2b98c';
      ctx.fillRect(-r * 0.07, -r * 0.07, r * 0.14, r * 0.14);
      ctx.restore();
    } else if (ex === 'scar') {
      ctx.strokeStyle = 'rgba(150, 60, 50, 0.7)';
      ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, -r * 0.15);
      ctx.lineTo(-r * 0.38, r * 0.3);
      for (let i = 0; i < 3; i++) {
        const t = 0.25 + i * 0.25;
        const x = -r * 0.62 + r * 0.24 * t;
        const y = -r * 0.15 + r * 0.45 * t;
        ctx.moveTo(x - r * 0.07, y + r * 0.02);
        ctx.lineTo(x + r * 0.07, y - r * 0.02);
      }
      ctx.stroke();
    } else if (ex === 'freckles') {
      ctx.fillStyle = 'rgba(160, 90, 50, 0.55)';
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(s * (r * 0.45 + (i % 2) * r * 0.1), r * 0.3 + Math.floor(i / 2) * r * 0.08, Math.max(0.7, r * 0.025), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (ex === 'stubble') {
      ctx.fillStyle = 'rgba(60, 50, 50, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.68, r * 0.5, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (ex === 'mole') {
      ctx.fillStyle = '#3a2a20';
      ctx.beginPath();
      ctx.arc(r * 0.3, r * 0.68, Math.max(0.8, r * 0.03), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // メガネ（レンズの反射つき）
  if (style.glasses !== 'none') {
    ctx.strokeStyle = style.glasses === 'square' ? '#2f2f3a' : '#a8b2b2';
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      if (style.glasses === 'square') {
        ctx.rect(s * eyeX - r * 0.24, eyeY - r * 0.17, r * 0.48, r * 0.32);
      } else {
        ctx.arc(s * eyeX, eyeY, r * 0.24, 0, Math.PI * 2);
      }
      ctx.stroke();
      // 反射（キラッ）
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.25 * Math.max(0, Math.sin(clock * 0.9 + s));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.beginPath();
      ctx.moveTo(s * eyeX - r * 0.12, eyeY - r * 0.02);
      ctx.lineTo(s * eyeX - r * 0.02, eyeY - r * 0.12);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(-eyeX + r * 0.24, eyeY);
    ctx.lineTo(eyeX - r * 0.24, eyeY);
    ctx.stroke();
  }

  // 涙・汗
  if (mood === 'cry') {
    ctx.fillStyle = 'rgba(120, 200, 255, 0.85)';
    for (const s of [-1, 1]) {
      const flow = (clock * 1.6 + (s > 0 ? 0.5 : 0)) % 1;
      ctx.fillRect(s * eyeX - r * 0.05, eyeY + r * 0.08, r * 0.1, r * 0.25 + flow * r * 0.5);
      ctx.beginPath();
      ctx.arc(s * eyeX, eyeY + r * 0.35 + flow * r * 0.5, r * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (mood === 'panic' || mood === 'shock') {
    ctx.fillStyle = 'rgba(140, 215, 255, 0.9)';
    const drip = (clock * 0.9) % 1;
    ctx.beginPath();
    ctx.ellipse(r * 0.85, -r * 0.2 + drip * r * 0.4, r * 0.07, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** バンダナ・王冠など頭の小物（髪の上） */
export function drawHeadwear(ctx: CanvasRenderingContext2D, style: CharacterStyle, r: number, clock: number): void {
  if (style.bandana) {
    ctx.fillStyle = '#E05A47';
    ctx.beginPath();
    ctx.moveTo(-r * 1.02, -r * 0.42);
    ctx.quadraticCurveTo(0, -r * 0.72, r * 1.02, -r * 0.42);
    ctx.lineTo(r * 1.02, -r * 0.24);
    ctx.quadraticCurveTo(0, -r * 0.52, -r * 1.02, -r * 0.24);
    ctx.closePath();
    ctx.fill();
    // 結び目のたなびき
    const flap = Math.sin(clock * 5) * r * 0.08;
    ctx.beginPath();
    ctx.moveTo(r * 0.98, -r * 0.35);
    ctx.lineTo(r * 1.45, -r * 0.5 + flap);
    ctx.lineTo(r * 1.4, -r * 0.25 + flap);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(-r * 0.6 + i * r * 0.4, -r * 0.43 - Math.sin((i / 3) * Math.PI) * r * 0.1, Math.max(0.8, r * 0.035), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (style.crown) {
    ctx.fillStyle = '#F2B705';
    ctx.strokeStyle = '#8a6400';
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.92);
    ctx.lineTo(-r * 0.5, -r * 1.32);
    ctx.lineTo(-r * 0.2, -r * 1.1);
    ctx.lineTo(0, -r * 1.45);
    ctx.lineTo(r * 0.2, -r * 1.1);
    ctx.lineTo(r * 0.5, -r * 1.32);
    ctx.lineTo(r * 0.5, -r * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E05A47';
    ctx.beginPath();
    ctx.arc(0, -r * 1.05, Math.max(1.2, r * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 制服の色（袖・胴） */
export function uniformColors(u: UniformStyle): { body: string; sleeve: string; trim: string } {
  switch (u) {
    case 'sailor':
      return { body: '#1f2a44', sleeve: '#1f2a44', trim: '#f4f1ea' };
    case 'blazer':
      return { body: '#2c3446', sleeve: '#2c3446', trim: '#c9a227' };
    case 'labcoat':
      return { body: '#eef1f0', sleeve: '#e3e8e6', trim: '#9fb0ad' };
    case 'cardigan':
      return { body: '#b89c74', sleeve: '#a88c64', trim: '#f4f1ea' };
    case 'banchou':
      return { body: '#141821', sleeve: '#141821', trim: '#F2B705' };
    default:
      return { body: '#1f2a44', sleeve: '#1f2a44', trim: '#c9a227' };
  }
}

/**
 * 上半身（肩・襟・ネクタイ等）。ctx は首の付け根中心、r は頭の半径。
 */
export function drawTorso(ctx: CanvasRenderingContext2D, style: CharacterStyle, r: number, breathe: number): void {
  const col = uniformColors(style.uniform);
  const sw = r * 2.1 * (1 + breathe * 0.012);
  ctx.save();
  ctx.scale(1, 1 + breathe * 0.02);
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.moveTo(-sw, r * 0.55);
  ctx.quadraticCurveTo(-sw * 0.92, -r * 0.5, -r * 0.45, -r * 0.3);
  ctx.lineTo(r * 0.45, -r * 0.3);
  ctx.quadraticCurveTo(sw * 0.92, -r * 0.5, sw, r * 0.55);
  ctx.closePath();
  ctx.fill();
  // 肩の陰影
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.beginPath();
  ctx.ellipse(-sw * 0.55, -r * 0.2, sw * 0.35, r * 0.18, -0.15, 0, Math.PI * 2);
  ctx.fill();

  switch (style.uniform) {
    case 'gakuran':
    case 'banchou': {
      // 詰襟＋金ボタン
      ctx.fillStyle = shade(col.body, -0.25);
      ctx.fillRect(-r * 0.42, -r * 0.34, r * 0.84, r * 0.22);
      ctx.fillStyle = col.trim;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.arc(0, r * 0.05 + i * r * 0.32, Math.max(1.5, r * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
      if (style.uniform === 'banchou') {
        // 長ラン：裏地の刺繍ライン
        ctx.strokeStyle = 'rgba(242, 183, 5, 0.55)';
        ctx.lineWidth = Math.max(1, r * 0.05);
        ctx.beginPath();
        ctx.moveTo(-sw * 0.7, r * 0.4);
        ctx.quadraticCurveTo(-sw * 0.6, -r * 0.2, -r * 0.4, -r * 0.2);
        ctx.moveTo(sw * 0.7, r * 0.4);
        ctx.quadraticCurveTo(sw * 0.6, -r * 0.2, r * 0.4, -r * 0.2);
        ctx.stroke();
      }
      break;
    }
    case 'sailor': {
      // セーラー襟（白ライン）＋スカーフ
      ctx.fillStyle = '#25345a';
      ctx.beginPath();
      ctx.moveTo(-r * 1.2, -r * 0.35);
      ctx.lineTo(r * 1.2, -r * 0.35);
      ctx.lineTo(r * 0.9, r * 0.2);
      ctx.lineTo(0, r * 0.45);
      ctx.lineTo(-r * 0.9, r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = col.trim;
      ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.beginPath();
      ctx.moveTo(-r * 1.08, -r * 0.28);
      ctx.lineTo(-r * 0.8, r * 0.14);
      ctx.moveTo(r * 1.08, -r * 0.28);
      ctx.lineTo(r * 0.8, r * 0.14);
      ctx.stroke();
      ctx.fillStyle = style.accentHex;
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, r * 0.2);
      ctx.lineTo(r * 0.25, r * 0.2);
      ctx.lineTo(0, r * 0.5);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'blazer':
    case 'cardigan': {
      ctx.fillStyle = '#f4f1ea';
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.32);
      ctx.lineTo(r * 0.42, -r * 0.32);
      ctx.lineTo(0, r * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = style.accentHex;
      ctx.beginPath();
      ctx.moveTo(-r * 0.09, -r * 0.28);
      ctx.lineTo(r * 0.09, -r * 0.28);
      ctx.lineTo(r * 0.13, r * 0.3);
      ctx.lineTo(0, r * 0.4);
      ctx.lineTo(-r * 0.13, r * 0.3);
      ctx.closePath();
      ctx.fill();
      if (style.uniform === 'cardigan') {
        // ゆるいネクタイ（留年感）
        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.lineWidth = Math.max(1, r * 0.03);
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath();
          ctx.moveTo(i * r * 0.3 - r * 0.1, -r * 0.2);
          ctx.lineTo(i * r * 0.3, r * 0.5);
          ctx.stroke();
        }
      }
      break;
    }
    case 'labcoat': {
      // 白衣の襟と給食のシミ
      ctx.fillStyle = '#dfe5e3';
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.33);
      ctx.lineTo(-r * 0.1, r * 0.4);
      ctx.lineTo(-r * 0.35, r * 0.45);
      ctx.lineTo(-r * 0.9, -r * 0.2);
      ctx.closePath();
      ctx.moveTo(r * 0.6, -r * 0.33);
      ctx.lineTo(r * 0.1, r * 0.4);
      ctx.lineTo(r * 0.35, r * 0.45);
      ctx.lineTo(r * 0.9, -r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(190, 140, 60, 0.45)';
      ctx.beginPath();
      ctx.ellipse(-sw * 0.5, r * 0.2, r * 0.16, r * 0.1, 0.4, 0, Math.PI * 2);
      ctx.ellipse(sw * 0.4, r * 0.32, r * 0.09, r * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

export type HandPose = 'rest' | 'pinch' | 'flick' | 'guard' | 'fist' | 'wave';

/**
 * 俯瞰の手（手の甲側）。angle は指先が向く方向（ラジアン、0=右）。size は手のひら半径。
 * @param curl 0..1 指の曲げ（pinch / flick の溜め）
 */
export function drawHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  pose: HandPose,
  skinHex: string,
  curl = 0,
  mirror = 1
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, mirror);
  const skin = skinHex;
  const dark = shade(skinHex, -0.18);
  const outline = 'rgba(90, 50, 30, 0.45)';
  ctx.lineCap = 'round';

  if (pose === 'guard') {
    // 手刀を立てた「守りの壁」：小指側の側面が見える細長いシルエット
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(size * 0.4, 0, size * 1.45, size * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(size * 0.35, -size * 0.08, size * 1.35, size * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(size * (0.6 + i * 0.3), -size * 0.3);
      ctx.lineTo(size * (0.6 + i * 0.3), size * 0.1);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (pose === 'fist') {
    // にぎりこぶし（指の付け根の山が見える）
    ctx.fillStyle = skin;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(size * 0.1, 0, size * 0.95, size * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 66, 40, 0.45)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(size * 0.78, -size * 0.5 + i * size * 0.33, size * 0.18, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // ミトン型の手（手の甲＋そろえた指）：小さく描いても「手」と読める形
  const back = -size * 0.8;
  const halfW = size * 0.62;
  const len =
    pose === 'rest' ? size * 1.7 : pose === 'wave' ? size * 1.8 : pose === 'pinch' ? size * (1.35 - curl * 0.2) : size * 1.3;
  const tip = back + len;
  const capsule = (x0: number, y0: number, l: number, w: number, a: number): void => {
    ctx.save();
    ctx.translate(x0, y0);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -w * 0.5);
    ctx.lineTo(l - w * 0.5, -w * 0.5);
    ctx.arc(l - w * 0.5, 0, w * 0.5, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.lineTo(0, w * 0.5);
    ctx.arc(0, 0, w * 0.5, Math.PI * 0.5, Math.PI * 1.5);
    ctx.closePath();
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // 爪
    ctx.fillStyle = 'rgba(255, 236, 226, 0.9)';
    ctx.beginPath();
    ctx.ellipse(l - w * 0.55, 0, w * 0.26, w * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // 親指（手の甲の下に回り込む）
  const thumbA = pose === 'pinch' ? -0.25 : pose === 'flick' ? -0.4 : -0.5;
  const thumbL = pose === 'pinch' ? size * 1.05 : size * 0.85;
  capsule(-size * 0.25, -halfW * 0.7, thumbL, size * 0.46, thumbA);

  // 手の甲＋指
  const r = halfW;
  ctx.beginPath();
  ctx.moveTo(back + r, -halfW);
  ctx.lineTo(tip - r * 0.9, -halfW);
  ctx.quadraticCurveTo(tip, -halfW, tip, 0);
  ctx.quadraticCurveTo(tip, halfW, tip - r * 0.9, halfW);
  ctx.lineTo(back + r, halfW);
  ctx.arc(back + r, 0, halfW, Math.PI * 0.5, Math.PI * 1.5);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -halfW, 0, halfW);
  g.addColorStop(0, shade(skinHex, 0.1));
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 指の分かれ目と関節
  ctx.strokeStyle = 'rgba(120, 66, 40, 0.42)';
  ctx.lineWidth = 1.1;
  const splitFrom = tip - Math.min(len * 0.45, size * 0.75);
  for (const fy of [-halfW * 0.5, 0, halfW * 0.5]) {
    ctx.beginPath();
    ctx.moveTo(splitFrom, fy);
    ctx.lineTo(tip - size * 0.04, fy * 1.05);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(120, 66, 40, 0.18)';
  ctx.beginPath();
  ctx.moveTo(splitFrom - size * 0.05, -halfW * 0.8);
  ctx.quadraticCurveTo(splitFrom - size * 0.15, 0, splitFrom - size * 0.05, halfW * 0.8);
  ctx.stroke();

  // 弾く：人差し指だけが伸びる＋モーション線
  if (pose === 'flick') {
    capsule(tip - size * 0.35, -halfW * 0.6, size * 1.0, size * 0.38, -0.15);
    ctx.strokeStyle = 'rgba(244, 241, 234, 0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(tip - size * 0.3, -halfW * 0.6, size * (1.1 + i * 0.28), -0.75, -0.05);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 0..1 の値をなめらかにする補助 */
export function smoothToward(cur: number, target: number, dt: number, rate: number): number {
  return cur + (target - cur) * clamp01(1 - Math.exp(-dt * rate));
}
