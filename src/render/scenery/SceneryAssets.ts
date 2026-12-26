import camAfternoon from './img/cam_afternoon.webp';
import camMorning from './img/cam_morning.webp';
import camNoon from './img/cam_noon.webp';
import camSunset from './img/cam_sunset.webp';
import deskLab from './img/desk_lab.webp';
import deskLabS from './img/desk_lab_s.webp';
import deskSteel from './img/desk_steel.webp';
import deskSteelS from './img/desk_steel_s.webp';
import deskWood from './img/desk_wood.webp';
import deskWoodS from './img/desk_wood_s.webp';
import droplets from './img/droplets.webp';
import envAfternoon from './img/env_afternoon.webp';
import envMorning from './img/env_morning.webp';
import envNoon from './img/env_noon.webp';
import envSunset from './img/env_sunset.webp';
import space from './img/space.webp';

/**
 * 【写実背景】レイトレーシングで描いた教室と、天板・水滴などの質感画像の遅延読み込み。
 *  画像は scripts/scenery/ のスクリプトで生成したもの（外部素材なし）。
 *  必要になった時に 1 枚ずつ読み込み、届くまでは null を返す（呼び出し側は従来のコード描画で表示する）。
 *  DOM / Image が無い環境（テスト）では常に null。
 */
const URLS = {
  cam_morning: camMorning,
  cam_noon: camNoon,
  cam_afternoon: camAfternoon,
  cam_sunset: camSunset,
  env_morning: envMorning,
  env_noon: envNoon,
  env_afternoon: envAfternoon,
  env_sunset: envSunset,
  desk_wood: deskWood,
  desk_wood_s: deskWoodS,
  desk_steel: deskSteel,
  desk_steel_s: deskSteelS,
  desk_lab: deskLab,
  desk_lab_s: deskLabS,
  droplets,
  space
} as const;

export type SceneryName = keyof typeof URLS;

const cache = new Map<SceneryName, HTMLImageElement | null>();

export function sceneryImage(name: SceneryName): HTMLImageElement | null {
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  cache.set(name, null);
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.onload = () => {
    // 描画中にデコードで引っかからないよう、展開が終わってから使い始める
    const ready = (): void => void cache.set(name, img);
    if (typeof img.decode === 'function') img.decode().then(ready, ready);
    else ready();
  };
  img.src = URLS[name];
  return null;
}

export type DeskMaterialKind = 'wood' | 'steel' | 'lab';

export function deskMaterialKind(theme: string): DeskMaterialKind {
  return theme === 'steel' || theme === 'lab' ? theme : 'wood';
}

/** ステージごとに天板の模様の向きを変える（色と凹凸で同じ向きを使う） */
export function deskFlip(stageNumber: number): { x: boolean; y: boolean } {
  return { x: (stageNumber & 1) === 0, y: (stageNumber & 2) !== 0 };
}
