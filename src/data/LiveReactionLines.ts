import type { AiPersonaStyle } from './CharacterCatalog';
import type { LiveSpeechState } from '../viewmodel/GameBattleUiState';

/**
 * 【V3.0】状況連動ライブ発言（リアクション吹き出し）
 * 盤面の状況に応じて、対戦相手キャラクターの性格（ペルソナ）に合ったセリフが飛び出す。
 * ※ ルール説明・操作説明ではなくキャラクターの感情表現のみ（ノンバーバル原則と両立）。
 */
export type LiveReactionEvent =
  | 'SUPER_SHOT' // プレイヤーのスーパーショット炸裂
  | 'NEAR_MISS' // 机の端ギリギリで踏みとどまった
  | 'OWN_GOAL' // 自爆（自分の手番で自分の駒が落ちた）
  | 'OPP_FELL' // 相手（CPU側）の駒が落ちた
  | 'PLAYER_FELL' // プレイヤーの駒が落ちた
  | 'KING_PINCH' // 王様ピンチ
  | 'ZERO_G' // 無重力突入
  | 'GRAVITY_BACK' // 重力復帰
  | 'MATCH_START';

type LineSet = Record<LiveReactionEvent, ReadonlyArray<string>>;

const MOOD: Record<LiveReactionEvent, LiveSpeechState['mood']> = {
  SUPER_SHOT: 'shock',
  NEAR_MISS: 'panic',
  OWN_GOAL: 'panic',
  OPP_FELL: 'shock',
  PLAYER_FELL: 'smug',
  KING_PINCH: 'panic',
  ZERO_G: 'happy',
  GRAVITY_BACK: 'shock',
  MATCH_START: 'calm'
};

const LINES: Record<AiPersonaStyle, LineSet> = {
  balanced: {
    SUPER_SHOT: ['うわっ、今の反則だろ！', 'その弾き方どこで覚えたんだよ…'],
    NEAR_MISS: ['あっぶね〜！セーフセーフ！', '机のフチが味方してくれた！'],
    OWN_GOAL: ['ちょ、自分で落とした！？', '今のナシ！今のナシ！'],
    OPP_FELL: ['うそだろ…俺の定規が…', '床のホコリまみれだ…'],
    PLAYER_FELL: ['よっしゃ落ちた〜！', '宿題写させてくれたら拾ってやるよ'],
    KING_PINCH: ['王様が！王様が落ちる！', 'やめろ、王様には手を出すな！'],
    ZERO_G: ['浮いてる！机が宇宙になった！', 'うおお、定規が飛んでる！'],
    GRAVITY_BACK: ['ドンッ！て心臓止まるわ！', 'あっ重力戻った'],
    MATCH_START: ['手加減しないからな！', 'チャイム鳴る前に終わらせる！']
  },
  fortress: {
    SUPER_SHOT: ['…想定外の出力ね。', '先生に言いつけるわよ、その威力。'],
    NEAR_MISS: ['計算通り。…たぶん。', 'ふう、内申点は守られたわ。'],
    OWN_GOAL: ['い、今のは見なかったことに。', '私が…自分で…？'],
    OPP_FELL: ['私の定規が床に…不潔だわ。', '記録しておくわ。次は負けない。'],
    PLAYER_FELL: ['ルール通りの結果ね。', '机の上の秩序は守られたわ。'],
    KING_PINCH: ['王様は私が守る！', '委員長命令よ、下がって王様！'],
    ZERO_G: ['重力まで校則違反なの！？', '浮くなんて聞いてない！'],
    GRAVITY_BACK: ['ひゃっ…いえ、何でもないわ。', '秩序が戻ったわね。'],
    MATCH_START: ['机の上でも規律は守ってもらうわ。', '正々堂々、いきましょう。']
  },
  blitz_spin: {
    SUPER_SHOT: ['今の回転、俺より上じゃん！', '前髪が乱れた…許さねえ。'],
    NEAR_MISS: ['ギリで残るのがカッコいいんだよ', 'フチで踊るのが俺の流儀'],
    OWN_GOAL: ['道連れにしたの自分だった！', '回りすぎた…'],
    OPP_FELL: ['俺のコームが…前髪が…', 'スピンかけすぎた！'],
    PLAYER_FELL: ['回転の勝利ってやつ？', 'キリキリ舞いで退場〜'],
    KING_PINCH: ['王様回ってる回ってる！', 'ヤバい、王様がキリモミしてる！'],
    ZERO_G: ['無重力スピン最高ッ！', 'うおお回り放題だぜ！'],
    GRAVITY_BACK: ['着地もキマった…はず', 'ドン！で前髪崩れた'],
    MATCH_START: ['回して回して道連れだ！', '俺のスピン見とけよ']
  },
  sniper: {
    SUPER_SHOT: ['…弾道計算が狂った。', 'その一撃、記録させてもらう。'],
    NEAR_MISS: ['誤差0.3ミリ。生存。', '狙い通りの位置で止まった。'],
    OWN_GOAL: ['…跳弾までは読めなかった。', '計算外の反射角だ。'],
    OPP_FELL: ['…撃ち負けたか。', '想定外の変数があった。'],
    PLAYER_FELL: ['命中。', '机の端は射程内だ。'],
    KING_PINCH: ['王様、射線上にいるぞ！', '王を守れ、射線を切れ！'],
    ZERO_G: ['重力ゼロ…弾道が直線になる。', '面白い。狙い放題だ。'],
    GRAVITY_BACK: ['…着弾確認。', '重力補正を再計算。'],
    MATCH_START: ['照準、合わせた。', '一発で終わらせる。']
  },
  tank_boss: {
    SUPER_SHOT: ['ぬう…効いたぞ今のは！', 'この鉄の体が揺らいだだと！？'],
    NEAR_MISS: ['フチなど恐るるに足らん！', 'ガハハ、まだ落ちんわ！'],
    OWN_GOAL: ['ワシが…ワシを押した…？', '重すぎて止まらんかった！'],
    OPP_FELL: ['ワシの鉄定規が…床に…！', 'ぐぬぬ、まさかワシが！'],
    PLAYER_FELL: ['ガハハ！軽い軽い！', '重さこそ正義！'],
    KING_PINCH: ['王を守れぇぇ！', '王様は鉄壁で守るのだ！'],
    ZERO_G: ['ワシの重さが…消えた…？', '重戦車が宙に浮くとは！'],
    GRAVITY_BACK: ['ズシン！これぞワシの世界！', '重さが戻った、ガハハ！'],
    MATCH_START: ['かかってこい、小童！', '押し潰してくれるわ！']
  }
};

export function pickLiveReaction(
  persona: AiPersonaStyle,
  event: LiveReactionEvent,
  variantSeed: number
): { text: string; mood: LiveSpeechState['mood'] } {
  const set = LINES[persona] ?? LINES.balanced;
  const list = set[event];
  const text = list[Math.abs(Math.floor(variantSeed)) % list.length];
  return { text, mood: MOOD[event] };
}
