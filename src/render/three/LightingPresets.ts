/**
 * 【シリーズ共通 3D】教室ライティングのプリセット（時間帯 × テーマ）
 *  朝：青白い蛍光灯＋低い斜光 / 昼：白い天井光 / 放課後：オレンジの夕日と長い影
 */

export type TimeOfDay = 'morning' | 'noon' | 'afternoon' | 'sunset';

export interface LightingPreset {
  readonly time: TimeOfDay;
  /** 天井の蛍光灯（半球光） */
  readonly skyColor: number;
  readonly groundColor: number;
  readonly hemiIntensity: number;
  /** 教室の映り込み（環境マップ）の強さ */
  readonly envIntensity: number;
  /** 窓からの日差し（影を落とす平行光） */
  readonly sunColor: number;
  readonly sunIntensity: number;
  /** 太陽の方位（ラジアン、0 = 画面右から）と仰角。教室の窓は左側なので常に左から差す */
  readonly sunAzimuth: number;
  readonly sunElevation: number;
  /** 後処理のカラーグレード（乗算色） */
  readonly grade: readonly [number, number, number];
  readonly vignette: number;
}

export const LIGHTING_PRESETS: Record<TimeOfDay, LightingPreset> = {
  morning: {
    time: 'morning',
    skyColor: 0xe6f0ff,
    groundColor: 0x3a4a44,
    hemiIntensity: 1.55,
    envIntensity: 1.0,
    sunColor: 0xfff1dc,
    sunIntensity: 1.5,
    sunAzimuth: Math.PI * 0.85,
    sunElevation: 0.95,
    grade: [0.98, 1.0, 1.04],
    vignette: 0.32
  },
  noon: {
    time: 'noon',
    skyColor: 0xfffaf0,
    groundColor: 0x40463c,
    hemiIntensity: 1.7,
    envIntensity: 1.0,
    sunColor: 0xffffff,
    sunIntensity: 1.25,
    sunAzimuth: Math.PI * 0.75,
    sunElevation: 1.2,
    grade: [1.0, 1.0, 1.0],
    vignette: 0.28
  },
  afternoon: {
    time: 'afternoon',
    skyColor: 0xfff0da,
    groundColor: 0x4a3c2c,
    hemiIntensity: 1.45,
    envIntensity: 1.0,
    sunColor: 0xffd9a0,
    sunIntensity: 1.8,
    sunAzimuth: Math.PI * 0.82,
    sunElevation: 0.72,
    grade: [1.04, 1.0, 0.94],
    vignette: 0.36
  },
  sunset: {
    time: 'sunset',
    skyColor: 0xffd2a8,
    groundColor: 0x40261c,
    hemiIntensity: 1.15,
    envIntensity: 1.0,
    sunColor: 0xff9a52,
    sunIntensity: 2.3,
    sunAzimuth: Math.PI * 0.92,
    sunElevation: 0.42,
    grade: [1.1, 0.96, 0.86],
    vignette: 0.44
  }
};

/** ステージ番号とテーマから時間帯を決める（25話を1日の流れに見立てる） */
export function timeOfDayForStage(stageIndex: number, theme: string): TimeOfDay {
  if (theme === 'sunbeam') return 'afternoon';
  if (theme === 'lab' || theme === 'steel') return stageIndex > 18 ? 'sunset' : 'noon';
  if (stageIndex <= 6) return 'morning';
  if (stageIndex <= 13) return 'noon';
  if (stageIndex <= 19) return 'afternoon';
  return 'sunset';
}
