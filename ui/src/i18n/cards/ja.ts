import type { CardLocalePack } from './types';

const SUMMON_SKILL = ['このカードをレストにすることで、キャラカード1枚を召喚できる。'];
const CHAKRA_SKILL = ['チャクラを使用する際、このカードを裏向きにする。'];

const pack: CardLocalePack = {
  labels: {
    'Activate: Main': '起動メイン',
    Recovery: 'リカバリー',
    'Once Per Turn': 'ターン1回',
    'Your Turn': '自分のターン中',
    'On Summon': '登場時',
    'When Attacking': 'アタック時',
    'Summon Requirements': '召喚条件',
    Rush: 'Rush',
  },
  timings: {
    Quick: 'クイック',
    'During Your Main': '自分のメインフェイズ中',
    "During Your Opponent's Attack": '相手のアタック時',
    'During Opponents Attack': '相手のアタック時',
    'Support Activated': 'サポート発動時',
  },
  traits: {
    Akatsuki: '暁',
    'Akatsuki Organization': '暁',
    Earth: '土',
    Fire: '火',
    'Hidden Leaf Village': '木ノ葉隠れの里',
    'Hidden Sand Village': '砂隠れの里',
    'Hyuga Clan': '日向一族',
    Illusion: '幻術',
    Jinchuriki: '人柱力',
    Lightning: '雷',
    'Mount Myoboku': '妙木山',
    Snake: '蛇',
    Special: '特殊',
    Taijutsu: '体術',
    'Team 10': '第十班',
    'Team 7': '第七班',
    'Team 8': '第八班',
    'The Five Kage': '五影',
    'The Legendary Sannin': '伝説の三忍',
    'The Taka': '鷹',
    Toad: '蝦蟇',
    'Uchiha Clan': 'うちは一族',
    'Village Hidden in the Sound': '音隠れの里',
    Water: '水',
    Wind: '風',
  },
  cards: {
    'N-001': {
      name: 'うずまきナルト',
      skills: [
        '自分のチャクラ1枚を裏向きにし、キャラ1枚を選ぶ：選んだカードを、このターン中、パワー+3。',
        '第2ターン以降、このカードをレストにし、自分のチャクラすべてを表向きにする。',
      ],
    },
    'N-012': {
      name: 'うちはサスケ',
      skills: [
        'カード1枚を引き、自分の手札1枚を自分のデッキの上に置く。',
        '第2ターン以降、このカードをレストにし、自分のチャクラすべてを表向きにする。',
      ],
    },
    'ST03-001': {
      name: '我愛羅',
      skills: [
        '自分のチャクラカード1枚を裏向きにする：自分のキャラが1枚以下なら、自分の召喚カードをアクティブにする。',
        '自分の第2ターン以降、このカードをレストにし、自分のチャクラカードすべてを表向きにする。',
      ],
    },
    'N-002': {
      name: '秋道チョウジ',
      supportName: '倍化の術',
      supportText: 'キャラ1枚を選ぶ：このカードを登場させ、選んだカードのパワーを、このターン中、2倍にする。',
    },
    'N-004': {
      name: 'うずまきナルト',
      supportName: '螺旋丸',
      supportText: 'キャラすべてをKOする。',
    },
    'N-006': {
      name: '自来也',
      supportName: '火遁・蝦蟇油炎弾',
      supportText: 'レスト状態のキャラを2枚まで選ぶ：選んだカードをKOする。',
    },
    'N-007': {
      name: '波風ミナト',
      skills: [
        'このキャラのパワーが10以上なら、このキャラは[Rush]を得る。（このカードは登場したターンにアタックできる。）',
      ],
    },
    'N-008': {
      name: '奈良シカマル',
      supportName: '影真似の術',
      supportText: 'このカードを登場させ、そのアタックを中止させる。',
    },
    'N-009': {
      name: 'はたけカカシ',
      supportName: '雷切',
      supportText: 'そのカードを無効にする。その後、自分のライフを2減らす。',
      jf27: {
        supportText: 'そのカードを無効にする。その後、自分のライフを1減らす。',
      },
    },
    'N-010': {
      name: '香燐',
      supportName: '早く噛みなさいよ！',
      supportText: 'このカードを登場させ、自分のライフを2回復する。',
    },
    'N-011': {
      name: '山中いの',
      skills: [
        '自分の「奈良シカマル」と「秋道チョウジ」が場にいる場合、自分の「山中いの」「奈良シカマル」「秋道チョウジ」は、このターン中、[Rush]を得て、パワー+5/ダメージ+1。（このカードは登場したターンにアタックできる。）',
      ],
    },
    'N-013': {
      name: 'うちはイタチ',
      skills: [
        'リーダーかキャラ1枚を選ぶ：自分のデッキの上から1枚を公開し、公開したカードが{うちは一族}タイプなら、選んだカードは相手の次のターン中アタックできない。',
      ],
    },
    'N-015': {
      name: 'うちはサスケ',
      supportName: '千鳥',
      supportText: 'キャラすべてをKOする。',
    },
    'N-016': {
      name: 'うちはシスイ',
      supportName: '別天神',
      supportText: 'そのカードを無効にする。その後、このターンから自分の次のターンのエンドフェイズ終了時まで、自分のチャクラを表向きにできない。',
      jf27: {
        supportText: 'そのカードを無効にする。その後、自分のライフを1減らす。',
      },
    },
    'N-017': {
      name: '大蛇丸',
      supportName: '潜影蛇手',
      supportText: 'レスト状態のキャラを2枚まで選ぶ：選んだカードをKOする。',
    },
    'N-018': {
      name: '日向ヒナタ',
      supportName: '八卦空掌',
      supportText: 'EXキャラ以外のキャラ1枚を選ぶ：選んだカードをKOする。',
    },
    'N-019': {
      name: '重吾',
      skills: [
        '自分のデッキの上から1枚を公開し、公開したカードがEXキャラ以外の「うちはサスケ」か{鷹}タイプのカードなら、そのカードを登場させる。',
      ],
    },
    'N-020': {
      name: '春野サクラ',
      supportName: 'しゃーんなろー！',
      supportText: 'キャラ1枚を選ぶ：選んだカードを持ち主の手札に戻す。',
    },
    'N-021': {
      name: '水月',
      supportName: '水化の術',
      supportText: 'キャラ1枚を選ぶ：このカードを登場させ、選んだカードは、このターン中、相手のサポートの効果を受けない。',
      jf27: {
        supportText: 'このカードを登場させる。その後、自分のデッキの上から1枚を見て、デッキの上か下に置く。',
      },
    },
    'SAMPLE-1': { name: '大蛇丸' },
    'SAMPLE-2': { name: 'うずまきボルト' },
    'SAMPLE-3': { name: 'うちはサスケ' },
    'SAMPLE-4': { name: 'うずまきナルト' },
    'SAMPLE-5': { name: '自来也' },
    'SAMPLE-6': { name: 'うちはイタチ' },
    'SAMPLE-7': { name: 'うちはサスケ' },
    'SAMPLE-8': { name: 'うずまきナルト' },
    'SAMPLE-9': { name: '春野サクラ' },
    'SAMPLE-10': { name: '綱手' },
    'SAMPLE-11': { name: 'うちはサスケ' },
    'SAMPLE-12': { name: 'うずまきナルト' },
    'N-003': {
      name: 'うずまきナルト',
      skills: [
        'このカードは通常プレイできない。',
        '自分のキャラ1枚と自分のパワー10以上のキャラ1枚をトラッシュに置く。',
        '（このカードはプレイしたターンにアタックできる。）',
        '自分のデッキかトラッシュから「うずまきナルト」を1枚まで、効果を無効にして登場させる。',
      ],
      jf27: {
        skills: [
          'このカードは通常プレイできない。',
          '自分のパワー10以上のキャラ2枚をトラッシュに置く。',
          '（このカードはプレイしたターンにアタックできる。）',
          '自分のデッキかトラッシュからこのカードと同名のカードを1枚まで、効果を無効にして登場させる。',
        ],
      },
    },
    'N-005': {
      name: 'ガマ文太',
      skills: [
        'このカードは通常プレイできない。',
        '自分のパワー10以上のキャラ1枚をトラッシュに置く。',
        '自分のトラッシュからEXキャラ以外の「うずまきナルト」か「自来也」か「波風ミナト」1枚を登場させる。',
      ],
      jf27: {
        skills: [
          'このカードは通常プレイできない。',
          '自分のパワー10以上のキャラ1枚をトラッシュに置く。',
          '自分のデッキかトラッシュから「自来也」を1枚まで登場させる。',
        ],
      },
    },
    'N-014': {
      name: 'うちはサスケ',
      skills: [
        'このカードは通常プレイできない。',
        '自分のキャラ1枚と自分の{鷹}タイプのキャラ1枚をトラッシュに置く。',
        '（このカードは登場したターンにアタックできる。）',
        'キャラ1枚を選ぶ：選んだカードをKOする。',
      ],
      jf27: {
        skills: [
          'このカードは通常プレイできない。',
          '自分のキャラ2枚をトラッシュに置く。',
          '（このカードは登場したターンにアタックできる。）',
          'リーダーかキャラ1枚を選ぶ：選んだカードは相手の次のターン中アタックできない。',
        ],
      },
    },
    'N-022': {
      name: 'マンダ',
      skills: [
        'このカードは通常プレイできない。',
        '自分のキャラ1枚をトラッシュに置く。',
        '自分のデッキの上から1枚を公開し、公開したカードがEXキャラ以外のキャラなら、そのカードを登場させる。',
      ],
    },
    'PCC0-S-001': { name: '召喚カード', skills: SUMMON_SKILL },
    'S-001': { name: '召喚カード', skills: SUMMON_SKILL },
    'SP-001': { name: '召喚カード -Jump Festa 2027 Ver.-', skills: SUMMON_SKILL },
    'C-001': { name: 'チャクラカード', skills: CHAKRA_SKILL },
    'CP-001': { name: 'チャクラカード', skills: CHAKRA_SKILL },
    'CP-001-CON': { name: 'チャクラカード', skills: CHAKRA_SKILL },
    'CP-001-YANKEES': { name: 'チャクラカード', skills: CHAKRA_SKILL },
    'PCC0-C-001': { name: 'チャクラカード（うずまきナルト）', skills: CHAKRA_SKILL },
    'PCC0-C-002': { name: 'チャクラカード', skills: CHAKRA_SKILL },
    'PCC0-C-003': { name: 'チャクラカード', skills: CHAKRA_SKILL },
    'PCC0-C-004': { name: 'チャクラカード', skills: CHAKRA_SKILL },
    'PCC0-C-005': { name: 'チャクラカード', skills: CHAKRA_SKILL },
  },
};

export default pack;
