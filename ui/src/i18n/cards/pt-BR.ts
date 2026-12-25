import type { CardLocalePack } from './types';

const SUMMON_SKILL = ['Você pode girar esta carta para invocar uma carta de Personagem.'];
const CHAKRA_SKILL = ['Ao usar Chakra, vire esta carta com a face para baixo.'];

const pack: CardLocalePack = {
  labels: {
    'Activate: Main': 'Ativar: Principal',
    Recovery: 'Recuperação',
    'Once Per Turn': 'Uma vez por turno',
    'Your Turn': 'Seu turno',
    'On Summon': 'Ao invocar',
    'When Attacking': 'Ao atacar',
    'Summon Requirements': 'Requisitos de invocação',
    Rush: 'Rush',
  },
  timings: {
    Quick: 'Rápido',
    'During Your Main': 'Durante sua fase principal',
    "During Your Opponent's Attack": 'Durante o ataque do oponente',
    'During Opponents Attack': 'Durante o ataque do oponente',
    'Support Activated': 'Ao ativar Suporte',
  },
  traits: {
    Akatsuki: 'Akatsuki',
    'Akatsuki Organization': 'Organização Akatsuki',
    Earth: 'Terra',
    Fire: 'Fogo',
    'Hidden Leaf Village': 'Vila Oculta da Folha',
    'Hidden Sand Village': 'Vila Oculta da Areia',
    'Hyuga Clan': 'Clã Hyuga',
    Illusion: 'Ilusão',
    Jinchuriki: 'Jinchuriki',
    Lightning: 'Raio',
    'Mount Myoboku': 'Monte Myoboku',
    Snake: 'Serpente',
    Special: 'Especial',
    Taijutsu: 'Taijutsu',
    'Team 10': 'Time 10',
    'Team 7': 'Time 7',
    'Team 8': 'Time 8',
    'The Five Kage': 'Os Cinco Kage',
    'The Legendary Sannin': 'Os Sannin Lendários',
    'The Taka': 'Taka',
    Toad: 'Sapo',
    'Uchiha Clan': 'Clã Uchiha',
    'Village Hidden in the Sound': 'Vila Oculta do Som',
    Water: 'Água',
    Wind: 'Vento',
  },
  cards: {
    'N-001': {
      name: 'Naruto Uzumaki',
      skills: [
        'Vire 1 dos seus CHAKRA com a face para baixo e escolha 1 Personagem: A carta escolhida recebe +3 de poder durante este turno.',
        'A partir do segundo turno, gire esta carta e vire todos os seus CHAKRA com a face para cima.',
      ],
    },
    'N-012': {
      name: 'Sasuke Uchiha',
      skills: [
        'Compre 1 carta e coloque 1 carta da sua mão no topo do seu deck.',
        'A partir do segundo turno, gire esta carta e vire todos os seus CHAKRA com a face para cima.',
      ],
    },
    'ST03-001': {
      name: 'Gaara',
      skills: [
        'Vire 1 das suas cartas de CHAKRA com a face para baixo: Se você tiver 1 ou menos Personagens, deixe sua carta de Invocação ativa.',
        'A partir do seu segundo turno, gire esta carta e vire todas as suas cartas de CHAKRA com a face para cima.',
      ],
    },
    'N-002': {
      name: 'Choji Akimichi',
      supportName: 'Jutsu de Expansão',
      supportText: 'Escolha 1 Personagem: Invoque esta carta, e o poder da carta escolhida é dobrado durante este turno.',
    },
    'N-004': {
      name: 'Naruto Uzumaki',
      supportName: 'Rasengan',
      supportText: 'Nocauteie todos os Personagens.',
    },
    'N-006': {
      name: 'Jiraiya',
      supportName: 'Estilo Fogo: Bombas de Chama do Sapo',
      supportText: 'Escolha até 2 Personagens girados: Nocauteie as cartas escolhidas.',
    },
    'N-007': {
      name: 'Minato Namikaze',
      skills: [
        'Se este Personagem tiver 10 ou mais de poder, ele ganha [Rush]. (Esta carta pode atacar no turno em que é invocada.)',
      ],
    },
    'N-008': {
      name: 'Shikamaru Nara',
      supportName: 'Jutsu Possessão das Sombras',
      supportText: 'Invoque esta carta e interrompa esse ataque.',
    },
    'N-009': {
      name: 'Kakashi Hatake',
      supportName: 'Corte Relâmpago',
      supportText: 'Negue essa carta. Depois, reduza sua Vida em 2.',
      jf27: {
        supportText: 'Negue essa carta. Depois, reduza sua Vida em 1.',
      },
    },
    'N-010': {
      name: 'Karin',
      supportName: 'Anda logo e me morda!',
      supportText: 'Invoque esta carta e você ganha 2 de Vida.',
    },
    'N-011': {
      name: 'Ino Yamanaka',
      skills: [
        'Se você tiver [Shikamaru Nara] e [Choji Akimichi] em campo, seus [Ino Yamanaka], [Shikamaru Nara] e [Choji Akimichi] ganham [Rush] e +5 de poder/+1 de dano durante este turno. (Esta carta pode atacar no turno em que é invocada.)',
      ],
    },
    'N-013': {
      name: 'Itachi Uchiha',
      skills: [
        'Escolha 1 Líder ou Personagem: Revele a carta do topo do seu deck; se a carta revelada tiver o tipo {Clã Uchiha}, a carta escolhida não poderá atacar durante o próximo turno do seu oponente.',
      ],
    },
    'N-015': {
      name: 'Sasuke Uchiha',
      supportName: 'Chidori: Mil Pássaros',
      supportText: 'Nocauteie todos os Personagens.',
    },
    'N-016': {
      name: 'Shisui Uchiha',
      supportName: 'Kotoamatsukami',
      supportText: 'Negue essa carta. Depois, deste turno até o fim da Fase Final do seu próximo turno, você não pode virar seus CHAKRA com a face para cima.',
      jf27: {
        supportText: 'Negue essa carta. Depois, reduza sua Vida em 1.',
      },
    },
    'N-017': {
      name: 'Orochimaru',
      supportName: 'Mãos de Serpentes Ocultas nas Sombras',
      supportText: 'Escolha até 2 Personagens girados: Nocauteie as cartas escolhidas.',
    },
    'N-018': {
      name: 'Hinata Hyuga',
      supportName: '[8 Trigramas] Palma Aérea',
      supportText: 'Escolha 1 Personagem não-EX: Nocauteie a carta escolhida.',
    },
    'N-019': {
      name: 'Jugo',
      skills: [
        'Revele a carta do topo do seu deck; se a carta revelada for um [Sasuke Uchiha] ou uma carta do tipo {Taka} que não seja um Personagem EX, invoque essa carta.',
      ],
    },
    'N-020': {
      name: 'Sakura Haruno',
      supportName: 'Shannaro!',
      supportText: 'Escolha 1 Personagem: Devolva a carta escolhida para a mão do dono.',
    },
    'N-021': {
      name: 'Suigetsu Hozuki',
      supportName: 'Jutsu de Hidratação',
      supportText: 'Escolha 1 Personagem: Invoque esta carta, e a carta escolhida não será afetada pelos efeitos de Suporte do seu oponente durante este turno.',
      jf27: {
        supportText: 'Invoque esta carta. Depois, olhe a carta do topo do seu deck e coloque-a no topo ou no fundo do seu deck.',
      },
    },
    'SAMPLE-1': { name: 'Orochimaru' },
    'SAMPLE-2': { name: 'Boruto Uzumaki' },
    'SAMPLE-3': { name: 'Sasuke Uchiha' },
    'SAMPLE-4': { name: 'Naruto Uzumaki' },
    'SAMPLE-5': { name: 'Jiraiya' },
    'SAMPLE-6': { name: 'Itachi Uchiha' },
    'SAMPLE-7': { name: 'Sasuke Uchiha' },
    'SAMPLE-8': { name: 'Naruto Uzumaki' },
    'SAMPLE-9': { name: 'Sakura Haruno' },
    'SAMPLE-10': { name: 'Tsunade' },
    'SAMPLE-11': { name: 'Sasuke Uchiha' },
    'SAMPLE-12': { name: 'Naruto Uzumaki' },
    'N-003': {
      name: 'Naruto Uzumaki',
      skills: [
        'Não pode ser invocado normalmente.',
        'Coloque 1 dos seus Personagens e 1 dos seus Personagens com 10 ou mais de poder no seu descarte.',
        '(Esta carta pode atacar no turno em que é jogada.)',
        'Invoque até 1 [Naruto Uzumaki] do seu deck ou descarte com os efeitos negados.',
      ],
      jf27: {
        skills: [
          'Não pode ser invocado normalmente.',
          'Coloque 2 dos seus Personagens com 10 ou mais de poder no seu descarte.',
          '(Esta carta pode atacar no turno em que é jogada.)',
          'Invoque até 1 cópia desta carta do seu deck ou descarte com os efeitos negados.',
        ],
      },
    },
    'N-005': {
      name: 'Gamabunta',
      skills: [
        'Não pode ser invocado normalmente.',
        'Coloque 1 dos seus Personagens com 10 ou mais de poder no seu descarte.',
        'Invoque 1 Personagem [Naruto Uzumaki], [Jiraiya] ou [Minato Namikaze] não-EX do seu descarte.',
      ],
      jf27: {
        skills: [
          'Não pode ser invocado normalmente.',
          'Coloque 1 dos seus Personagens com 10 ou mais de poder no seu descarte.',
          'Invoque até 1 [Jiraiya] do seu deck ou descarte.',
        ],
      },
    },
    'N-014': {
      name: 'Sasuke Uchiha',
      skills: [
        'Não pode ser invocado normalmente.',
        'Coloque 1 dos seus Personagens e 1 dos seus Personagens do tipo {Taka} no seu descarte.',
        '(Esta carta pode atacar no turno em que é invocada.)',
        'Escolha 1 Personagem: Nocauteie a carta escolhida.',
      ],
      jf27: {
        skills: [
          'Não pode ser invocado normalmente.',
          'Coloque 2 dos seus Personagens no seu descarte.',
          '(Esta carta pode atacar no turno em que é invocada.)',
          'Escolha 1 Líder ou Personagem: A carta escolhida não poderá atacar durante o próximo turno do seu oponente.',
        ],
      },
    },
    'N-022': {
      name: 'Manda',
      skills: [
        'Não pode ser invocado normalmente.',
        'Coloque 1 dos seus Personagens no seu descarte.',
        'Revele a carta do topo do seu deck; se a carta revelada for um Personagem não-EX, invoque essa carta.',
      ],
    },
    'PCC0-S-001': { name: 'Carta de Invocação', skills: SUMMON_SKILL },
    'S-001': { name: 'Carta de Invocação', skills: SUMMON_SKILL },
    'SP-001': { name: 'Carta de Invocação -Jump Festa 2027 Ver.-', skills: SUMMON_SKILL },
    'C-001': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
    'CP-001': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
    'CP-001-CON': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
    'CP-001-YANKEES': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-001': { name: 'Carta de Chakra (Naruto Uzumaki)', skills: CHAKRA_SKILL },
    'PCC0-C-002': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-003': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-004': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-005': { name: 'Carta de Chakra', skills: CHAKRA_SKILL },
  },
};

export default pack;
