import { PRNG } from '../core/PRNG';
import type { ObstacleKind, Vec2 } from './StationeryCatalog';

export type DeskTheme = 'wood' | 'steel' | 'window' | 'sunbeam' | 'lab';
export const ENV_THEMES: ReadonlyArray<DeskTheme> = ['wood', 'steel', 'window', 'sunbeam', 'lab'];

export interface ScratchLineDef {
  readonly start: Vec2;
  readonly end: Vec2;
  readonly width: number;
  readonly roughness: number;
  /** 彫刻刀で彫られたイニシャル・相合傘モチーフか */
  readonly carvingStyle?: 'v_gouge' | 'initials';
}

export interface SunbeamSpotDef {
  readonly center: Vec2;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly angleRad: number;
  readonly intensity: number;
}

export interface ColdHumiditySourceDef {
  readonly center: Vec2;
  readonly radius: number;
  readonly chillIntensity: number;
  readonly humidityBoost: number;
}

export interface ChemSpotDef {
  readonly center: Vec2;
  readonly radius: number;
}

/** チョークの粉・給食の揚げパンきな粉スリップ層 */
export interface PowderSpotDef {
  readonly center: Vec2;
  readonly radius: number;
  readonly flavor: 'kinako' | 'chalk';
}

export interface StagePlacement {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly position: Vec2;
  readonly yawRad: number;
}

export interface StageConfig {
  readonly stageNumber: number;
  readonly title: string;
  readonly subtitle: string;
  readonly envIndex: number;
  readonly theme: DeskTheme;
  readonly npcId: string;
  readonly aiSkill: number;
  readonly deskWidth: number;
  readonly deskHeight: number;
  readonly baseGloss: number;
  readonly baseRoughness: number;
  readonly edgeWearRoughness: number;
  readonly globalTilt: Vec2;
  readonly baseWind: Vec2;
  readonly ambientHumidity: number;
  readonly ambientTemperature: number;
  readonly playerStart: { readonly position: Vec2; readonly yawRad: number };
  readonly cpuStart: { readonly position: Vec2; readonly yawRad: number };
  readonly scratches: ReadonlyArray<ScratchLineDef>;
  readonly sunbeams: ReadonlyArray<SunbeamSpotDef>;
  readonly coldSources: ReadonlyArray<ColdHumiditySourceDef>;
  readonly chemSpots: ReadonlyArray<ChemSpotDef>;
  readonly powderSpots: ReadonlyArray<PowderSpotDef>;
  readonly obstacles: ReadonlyArray<StagePlacement>;
}

/**
 * 全25ステージのシュール学園 × ブラックジョーク名称＆サブタイトル一覧
 */
const SURREAL_STAGE_TITLES: ReadonlyArray<[string, string]> = [
  ['テスト返却直後の気まずい静寂', '赤点を折り曲げて隠した机の上で開幕'],
  ['給食の揚げパンのきな粉が舞う午後', 'きな粉ゾーンでザラザラと横滑りドリフト！'],
  ['卒業式前日、彫刻刀で彫られた元カノのイニシャル', '深いV字彫りの黒歴史で負圧急ブレーキ'],
  ['夏休み最終日、白紙の読書感想文の上', '原稿用紙のマス目だけがツルツル滑る現実逃避'],
  ['席替えで一番ハズレの教卓の真ん前', '先生の視線とチョークの粉が降り注ぐ最前線'],

  ['保健室の体温計が39.8℃を指したままの机', '仮病のはずが本当に冷や汗が止まらないステンレス'],
  ['家庭科室のアルミ流し台・三角コーナー横', '超高速エアクッション！落ちたら生ゴミ行き'],
  ['給食費の封筒を落としたかもしれない廊下側', 'ツルツルの金属面と背筋が凍る焦燥感'],
  ['技術室・ハンダごてで焦げた跡がある作業台', '深い焦げ傷トラップが滑走を突然止める'],
  ['生徒指導室の冷たすぎるスチール机', '反省文を書く代わりに定規を弾く度胸試し'],

  ['職員室に呼び出された後の冷や汗デスク', '冷たい水筒の影にびっしょり結露が発生中'],
  ['春一番と花粉で全員くしゃみ連発の窓際', '猛烈な横風！軽い定規はティッシュと共に飛ぶ'],
  ['誰のか分からない謎の液体が乾いた跡', '水膜の表面張力でピタッと貼り付く危険地帯'],
  ['結露でふやけたプリントが張り付く午後', '無風シェルターに陣取るか、高速突破で乾かすか'],
  ['台風接近中、暴風警報が出そうで出ない4時間目', '午前授業になるかどうかの瀬戸際バトル'],

  ['居残り補習、西日が眩しすぎて黒板が見えない席', '窓サッシの陽だまりで熱反り＆上昇気流ジャンプ！'],
  ['掃除サボってホウキでチャンバラした直後の陽だまり', '舞い上がるホコリと静電気スパークの午後'],
  ['転校していったアイツの空席（花瓶なし）', '暖かい日差しだけが差し込むノスタルジー戦場'],
  ['三者面談の順番待ちで手汗が止まらない廊下脇', '陽だまりサーマルと傷溝が交差する心理戦'],
  ['昼休みが終わる予鈴の2秒前の焦燥デスク', 'チャイムが鳴り終わる前に全てを決着せよ'],

  ['理科室・塩酸をこぼして変色した実験台', '粘着薬品スポットと斜め傾斜が牙を剥く'],
  ['アルコールランプの匂いとチョーク粉まみれ地帯', '粉体スリップでスピンが止まらない狂気リンク'],
  ['美術室の傾いたデッサン台（石膏像の視線付き）', '重力ドリフトで油断すると勝手に滑り落ちる'],
  ['内申点が1足りない現実と向き合う放課後', '全環境ギミックが容赦なく襲いかかる準決勝'],
  ['終業式の放課後、誰もいなくなった教室の最終戦争', '重戦車アルミ番長とのラスト・スクールウォーズ']
];

const NPC_BY_STAGE: ReadonlyArray<string> = [
  'npc_rookie', 'npc_rookie', 'npc_comb_weirdo', 'npc_class_rep', 'npc_triangle_ace',
  'npc_class_rep', 'npc_comb_weirdo', 'npc_speed_queen', 'npc_triangle_ace', 'npc_speed_queen',
  'npc_triangle_ace', 'npc_speed_queen', 'npc_comb_weirdo', 'npc_spin_senpai', 'npc_spin_senpai',
  'npc_speed_queen', 'npc_spin_senpai', 'npc_spin_senpai', 'npc_science_doc', 'npc_science_doc',
  'npc_spin_senpai', 'npc_science_doc', 'npc_science_doc', 'npc_iron_king', 'npc_iron_king'
];

const r1 = (v: number): number => Math.round(v * 10) / 10;

function buildStage(n: number): StageConfig {
  const env = Math.floor((n - 1) / 5);
  const k = (n - 1) % 5;
  const rng = new PRNG(0x5eed0000 + n * 7919);

  const deskWidth = r1(82 + env * 1.6 + k * 0.4);
  const deskHeight = r1(52 + Math.min(6, env * 1.2 + k * 0.3));
  const hw = deskWidth / 2;
  const hh = deskHeight / 2;

  let baseGloss = 0.8;
  let baseRoughness = 0.13;
  let edgeWear = 0.3;
  let tilt: Vec2 = { x: 0, y: 0 };
  let wind: Vec2 = { x: 0, y: 0 };
  let humidity = 0.35;
  let temperature = 0.45;

  const scratches: ScratchLineDef[] = [];
  const sunbeams: SunbeamSpotDef[] = [];
  const coldSources: ColdHumiditySourceDef[] = [];
  const chemSpots: ChemSpotDef[] = [];
  const powderSpots: PowderSpotDef[] = [];
  const obstacles: StagePlacement[] = [];

  const addScratches = (count: number, rough: number, forceInitials = false): void => {
    for (let i = 0; i < count; i++) {
      const cx = rng.range(-hw + 13, hw - 13);
      const cy = rng.range(-hh * 0.4, hh * 0.4);
      const ang = rng.range(-0.45, 0.45);
      const len = rng.range(11, 19);
      const dx = (Math.cos(ang) * len) / 2;
      const dy = (Math.sin(ang) * len) / 2;
      scratches.push({
        start: { x: r1(cx - dx), y: r1(cy - dy) },
        end: { x: r1(cx + dx), y: r1(cy + dy) },
        width: r1(rng.range(1.1, 1.5)),
        roughness: rough,
        carvingStyle: forceInitials && i === 0 ? 'initials' : 'v_gouge'
      });
    }
  };

  const addSunbeam = (intensity: number): void => {
    sunbeams.push({
      center: { x: r1(rng.range(-hw * 0.36, hw * 0.36)), y: r1(rng.range(-5, 5)) },
      radiusX: r1(rng.range(13, 17)),
      radiusY: r1(rng.range(8, 10.5)),
      angleRad: -0.32,
      intensity
    });
  };

  const addBottle = (): void => {
    const windSign = wind.x >= 0 ? 1 : -1;
    const bx = r1(-windSign * rng.range(12, 18));
    const by = r1(rng.range(-3, 3));
    obstacles.push({ id: `fix_bottle_${obstacles.length}`, kind: 'water_bottle', position: { x: bx, y: by }, yawRad: 0 });
    coldSources.push({ center: { x: r1(bx + windSign * 4.5), y: by }, radius: 14.5, chillIntensity: 0.88, humidityBoost: 0.95 });
  };

  switch (env) {
    case 0: {
      baseGloss = 0.78 + k * 0.025;
      baseRoughness = 0.14;
      edgeWear = 0.34;
      addScratches(1 + Math.floor(k / 2), 0.82, n === 3);
      if (n === 2) {
        powderSpots.push({ center: { x: 0, y: 0 }, radius: 11.5, flavor: 'kinako' });
      }
      if (n === 5) {
        powderSpots.push({ center: { x: -12, y: 4 }, radius: 8.5, flavor: 'chalk' });
        powderSpots.push({ center: { x: 12, y: -4 }, radius: 8.5, flavor: 'chalk' });
      }
      break;
    }
    case 1: {
      baseGloss = 0.95;
      baseRoughness = 0.04;
      edgeWear = 0.1;
      tilt = { x: r1(rng.range(-0.03, 0.03) * 10) / 10, y: 0 };
      addScratches(2 + Math.floor(k / 2), 0.95);
      break;
    }
    case 2: {
      const sign = rng.next() < 0.5 ? -1 : 1;
      wind = { x: r1(sign * (0.85 + k * 0.28)), y: r1(rng.range(-0.15, 0.15)) };
      humidity = 0.72;
      temperature = 0.36;
      addBottle();
      if (k >= 2) addScratches(1, 0.84);
      break;
    }
    case 3: {
      wind = { x: r1(rng.range(-0.3, 0.3)), y: r1(rng.range(-0.1, 0.1)) };
      humidity = 0.26; // 乾燥して静電気が起きやすい放課後
      temperature = 0.54;
      addSunbeam(0.94);
      if (k >= 2) addSunbeam(0.82);
      addScratches(1 + (k >= 3 ? 1 : 0), 0.84, k === 2);
      break;
    }
    default: {
      baseGloss = 0.88;
      baseRoughness = 0.1;
      edgeWear = 0.24;
      const ts = rng.next() < 0.5 ? -1 : 1;
      tilt = { x: Math.round(ts * (0.05 + k * 0.015) * 1000) / 1000, y: Math.round(rng.range(-0.03, 0.03) * 1000) / 1000 };
      humidity = 0.38;
      const chemCount = 2 + Math.floor(k / 2);
      for (let i = 0; i < chemCount; i++) {
        chemSpots.push({ center: { x: r1(rng.range(-hw + 10, hw - 10)), y: r1(rng.range(-9, 9)) }, radius: r1(rng.range(3, 4.5)) });
      }
      if (n === 22 || n === 25) {
        powderSpots.push({ center: { x: r1(rng.range(-10, 10)), y: 0 }, radius: 10.0, flavor: 'chalk' });
      }
      if (k >= 1) {
        const sign = rng.next() < 0.5 ? -1 : 1;
        wind = { x: r1(sign * (0.6 + k * 0.25)), y: 0 };
        humidity = 0.62;
        temperature = 0.4;
        addBottle();
      }
      if (k >= 2) addSunbeam(0.88);
      if (k >= 3) addScratches(2, 0.9, true);
      break;
    }
  }

  const [title, subtitle] = SURREAL_STAGE_TITLES[n - 1] ?? [`第${n}時限目`, '放課後の教室'];

  return {
    stageNumber: n,
    title,
    subtitle,
    envIndex: env,
    theme: ENV_THEMES[env],
    npcId: NPC_BY_STAGE[n - 1],
    aiSkill: Math.min(0.96, 0.42 + (n - 1) * 0.022),
    deskWidth,
    deskHeight,
    baseGloss,
    baseRoughness,
    edgeWearRoughness: edgeWear,
    globalTilt: tilt,
    baseWind: wind,
    ambientHumidity: humidity,
    ambientTemperature: temperature,
    playerStart: { position: { x: r1(rng.range(-6, 6)), y: r1(-hh + 8.5) }, yawRad: Math.round(rng.range(-0.08, 0.08) * 1000) / 1000 },
    cpuStart: { position: { x: r1(rng.range(-6, 6)), y: r1(hh - 8.5) }, yawRad: Math.round(rng.range(-0.08, 0.08) * 1000) / 1000 },
    scratches,
    sunbeams,
    coldSources,
    chemSpots,
    powderSpots,
    obstacles
  };
}

export const TOTAL_STAGES = 25;
export const STAGE_CONFIGS: ReadonlyArray<StageConfig> = Array.from({ length: TOTAL_STAGES }, (_v, i) => buildStage(i + 1));

export const HOME_STAGE: StageConfig = {
  stageNumber: 0,
  title: '放課後のマイデスク',
  subtitle: '自由に弾いてマイセットの感触を確かめよう',
  envIndex: 0,
  theme: 'wood',
  npcId: 'npc_rookie',
  aiSkill: 0.4,
  deskWidth: 74,
  deskHeight: 46,
  baseGloss: 0.84,
  baseRoughness: 0.12,
  edgeWearRoughness: 0.3,
  globalTilt: { x: 0, y: 0 },
  baseWind: { x: 0, y: 0 },
  ambientHumidity: 0.32,
  ambientTemperature: 0.46,
  playerStart: { position: { x: -6, y: -9 }, yawRad: 0.1 },
  cpuStart: { position: { x: 100, y: 100 }, yawRad: 0 },
  scratches: [{ start: { x: -24, y: 4 }, end: { x: -10, y: 8 }, width: 1.3, roughness: 0.88, carvingStyle: 'initials' }],
  sunbeams: [{ center: { x: 18, y: 5 }, radiusX: 13, radiusY: 8.5, angleRad: -0.3, intensity: 0.92 }],
  coldSources: [],
  chemSpots: [],
  powderSpots: [{ center: { x: -4, y: 7 }, radius: 6.5, flavor: 'kinako' }],
  obstacles: [{ id: 'home_eraser', kind: 'mono_eraser', position: { x: 10, y: -4 }, yawRad: 0.25 }]
};
