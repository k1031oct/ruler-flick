import type { RegisterHitFn } from '../screens/TutorialOverlay';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS, SeriesShell } from '../ui/SeriesShell';

declare const __APP_EDITION__: string | undefined;

export type SeriesBuildEdition = 'WEB_TRIAL' | 'FULL';

export interface StoreBridgeConfig {
  readonly gameId: string;
  readonly gameTitle: string;
  readonly seriesNumber: string; // e.g. '01/06'
  readonly storeBaseUrl: string; // e.g. 'https://k1031oct.itch.io/ruler-flick'
  readonly demoMaxStage: number;
  readonly demoUnlockedByCategory: Readonly<Record<string, ReadonlySet<string>>>;
  readonly fullFeaturesList: ReadonlyArray<string>;
}

let testOverrideEdition: SeriesBuildEdition | null = null;

/**
 * ビルドフラグ `__APP_EDITION__` による WEB試遊版 (`IS_WEB_DEMO`) / Windowsダウンロード本編 (`FULL`) 判定
 */
export function getSeriesBuildEdition(): SeriesBuildEdition {
  if (testOverrideEdition) return testOverrideEdition;
  if (typeof __APP_EDITION__ !== 'undefined' && __APP_EDITION__ === 'FULL') {
    return 'FULL';
  }
  return 'WEB_TRIAL';
}

export function isWebDemoBuild(): boolean {
  return getSeriesBuildEdition() === 'WEB_TRIAL';
}

export function setSeriesEditionOverrideForTest(edition: SeriesBuildEdition | null): void {
  testOverrideEdition = edition;
}

/**
 * 全6作品共通 ストア配信・WEB試遊／無料DL本編／応援寄付（Donate）導線コントローラー
 * (`00_共通開発ルール_デプロイ・リリース運用ガイド` Sec 2 & Sec 4 完全準拠)
 */
export class StoreBridge {
  public constructor(public readonly config: StoreBridgeConfig) {}

  public get IS_WEB_DEMO(): boolean {
    return isWebDemoBuild();
  }

  public getDownloadUrl(): string {
    return `${this.config.storeBaseUrl}#download`;
  }

  public getDonateSupportUrl(): string {
    return `${this.config.storeBaseUrl}/purchase`;
  }

  public isStageAvailable(stageNumber: number): boolean {
    if (!this.IS_WEB_DEMO) return true;
    return stageNumber <= this.config.demoMaxStage;
  }

  public isShopItemAvailable(category: string, itemId: string): boolean {
    if (!this.IS_WEB_DEMO) return true;
    const set = this.config.demoUnlockedByCategory[category];
    return set ? set.has(itemId) : false;
  }

  public openDownloadSection(): boolean {
    return this.openExternal(this.getDownloadUrl());
  }

  public openDonatePage(): boolean {
    return this.openExternal(this.getDonateSupportUrl());
  }

  private openExternal(url: string): boolean {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      const w = window.open(url, '_blank', 'noopener,noreferrer');
      if (w) return true;
    }
    try {
      void navigator?.clipboard?.writeText(url);
    } catch {
      // ignore
    }
    return false;
  }

  /**
   * 黒板スレート共通の「無料ダウンロード本編 ＆ 応援寄付（Donate）案内モーダル」を描画する
   */
  public drawUpgradeAndDonateModal(
    ctx: CanvasRenderingContext2D,
    vw: number,
    vh: number,
    clock: number,
    promptContext: string,
    registerHit: RegisterHitFn
  ): void {
    const mw = Math.min(690, vw - 32);
    const mh = Math.min(486, vh - 40);
    const mx = (vw - mw) * 0.5;
    const my = (vh - mh) * 0.5 + 4;

    ctx.save();
    ctx.fillStyle = SERIES_COLORS.bgBackdrop;
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    SeriesShell.drawChalkPanel(ctx, mx, my, mw, mh, 18, SERIES_COLORS.accentPrimary, SERIES_COLORS.bgSurfaceAlpha);

    // 右上閉じる [✕]
    SeriesShell.drawChalkButton(
      ctx,
      mx + mw - 44,
      my + 12,
      32,
      32,
      '✕',
      { active: false, accent: SERIES_COLORS.accentDanger, fontSize: 14 },
      { type: 'CLOSE_MODAL' },
      registerHit
    );

    // 右上 赤ペン先生の花丸スタンプ装飾
    SeriesShell.drawHanamaruStamp(ctx, mx + mw - 88, my + 54, 25, 1);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.font = `700 11.5px ${SERIES_FONTS.mono}`;
    ctx.fillText(`[SERIES: ${this.config.seriesNumber} — FREE DOWNLOAD & DONATE EDITION]`, mx + mw * 0.5, my + 26);

    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.font = `900 20.5px ${SERIES_FONTS.sans}`;
    ctx.fillText(`${this.config.gameTitle} ダウンロード本編（基本無料 $0）`, mx + mw * 0.5, my + 58);

    if (promptContext) {
      ctx.fillStyle = SERIES_COLORS.accentPhysics;
      ctx.font = `700 12.5px ${SERIES_FONTS.sans}`;
      ctx.fillText(`🔒「${promptContext}」は無料のWindowsダウンロード本編で解放されます`, mx + mw * 0.5, my + 88);
    }

    // 本編の収録コンテンツ一覧黒板ボックス
    const boxX = mx + 32;
    const boxY = my + 108;
    const boxW = mw - 64;
    const boxH = 198;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    ctx.lineWidth = 1.4;
    chalkRoundRect(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `700 12.5px ${SERIES_FONTS.sans}`;
    this.config.fullFeaturesList.slice(0, 5).forEach((ft, idx) => {
      ctx.fillStyle = idx === 4 ? SERIES_COLORS.accentPrimary : SERIES_COLORS.textPrimary;
      ctx.fillText(ft, boxX + 18, boxY + 26 + idx * 35);
    });

    // メインCTAドック：左＝無料ダウンロード本編 (.exe) / 右＝開発応援ドネーション (Donate)
    const pulse = 1 + Math.sin(clock * 4.5) * 0.012;
    const dockY = my + mh - 122;
    const dlBtnW = Math.min(410, mw - 234);
    const donBtnW = 156;
    const startX = mx + (mw - (dlBtnW + 12 + donBtnW)) * 0.5;

    ctx.save();
    ctx.translate(startX + dlBtnW * 0.5, dockY + 26);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.strokeStyle = SERIES_COLORS.textPrimary;
    ctx.lineWidth = 2.0;
    chalkRoundRect(ctx, -dlBtnW * 0.5, -26, dlBtnW, 52, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.font = `900 14.5px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'center';
    ctx.fillText('📥 無料の本編 (.exe) をダウンロード', 0, 1);
    ctx.restore();
    registerHit(startX, dockY, dlBtnW, 52, { type: 'OPEN_DOWNLOAD_URL' });

    SeriesShell.drawChalkButton(
      ctx,
      startX + dlBtnW + 12,
      dockY,
      donBtnW,
      52,
      '☕ 寄付で応援 (Donate)',
      { active: true, accent: SERIES_COLORS.accentDanger, fontSize: 12 },
      { type: 'OPEN_DONATE_URL' },
      registerHit
    );

    SeriesShell.drawChalkButton(
      ctx,
      mx + (mw - 208) * 0.5,
      my + mh - 52,
      208,
      36,
      'WEBテストプレイに戻る',
      { active: false, accent: SERIES_COLORS.textSecondary, fontSize: 12 },
      { type: 'CLOSE_MODAL' },
      registerHit
    );

    ctx.restore();
  }
}
