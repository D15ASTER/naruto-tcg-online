import type { CardLocalePack } from './types';

const SUMMON_SKILL = ['Puedes girar esta carta para invocar una carta de Personaje.'];
const CHAKRA_SKILL = ['Cuando uses Chakra, voltea esta carta boca abajo.'];

const pack: CardLocalePack = {
  labels: {
    'Activate: Main': 'Activar: Principal',
    Recovery: 'Recuperación',
    'Once Per Turn': 'Una vez por turno',
    'Your Turn': 'Tu turno',
    'On Summon': 'Al invocar',
    'When Attacking': 'Al atacar',
    'Summon Requirements': 'Requisitos de invocación',
    Rush: 'Rush',
  },
  timings: {
    Quick: 'Rápido',
    'During Your Main': 'Durante tu fase principal',
    "During Your Opponent's Attack": 'Durante el ataque rival',
    'During Opponents Attack': 'Durante el ataque rival',
    'Support Activated': 'Al activar un Apoyo',
  },
  traits: {
    Akatsuki: 'Akatsuki',
    'Akatsuki Organization': 'Organización Akatsuki',
    Earth: 'Tierra',
    Fire: 'Fuego',
    'Hidden Leaf Village': 'Aldea Oculta de la Hoja',
    'Hidden Sand Village': 'Aldea Oculta de la Arena',
    'Hyuga Clan': 'Clan Hyuga',
    Illusion: 'Ilusión',
    Jinchuriki: 'Jinchuriki',
    Lightning: 'Rayo',
    'Mount Myoboku': 'Monte Myoboku',
    Snake: 'Serpiente',
    Special: 'Especial',
    Taijutsu: 'Taijutsu',
    'Team 10': 'Equipo 10',
    'Team 7': 'Equipo 7',
    'Team 8': 'Equipo 8',
    'The Five Kage': 'Los Cinco Kage',
    'The Legendary Sannin': 'Los Sannin Legendarios',
    'The Taka': 'Taka',
    Toad: 'Sapo',
    'Uchiha Clan': 'Clan Uchiha',
    'Village Hidden in the Sound': 'Aldea Oculta del Sonido',
    Water: 'Agua',
    Wind: 'Viento',
  },
  cards: {
    'N-001': {
      name: 'Naruto Uzumaki',
      skills: [
        'Voltea 1 de tus CHAKRA boca abajo y elige 1 Personaje: La carta elegida obtiene +3 de poder durante este turno.',
        'Si es el segundo turno o posterior, gira esta carta y voltea todos tus CHAKRA boca arriba.',
      ],
    },
    'N-012': {
      name: 'Sasuke Uchiha',
      skills: [
        'Roba 1 carta y coloca 1 carta de tu mano en la parte superior de tu mazo.',
        'Si es el segundo turno o posterior, gira esta carta y voltea todos tus CHAKRA boca arriba.',
      ],
    },
    'ST03-001': {
      name: 'Gaara',
      skills: [
        'Voltea 1 de tus cartas de CHAKRA boca abajo: Si tienes 1 Personaje o menos, pon tu carta de Invocación como activa.',
        'A partir de tu segundo turno, gira esta carta y voltea todas tus cartas de CHAKRA boca arriba.',
      ],
    },
    'N-002': {
      name: 'Choji Akimichi',
      supportName: 'Jutsu de Expansión',
      supportText: 'Elige 1 Personaje: Invoca esta carta, y el poder de la carta elegida se duplica durante este turno.',
    },
    'N-004': {
      name: 'Naruto Uzumaki',
      supportName: 'Rasengan',
      supportText: 'Deja K.O. a todos los Personajes.',
    },
    'N-006': {
      name: 'Jiraiya',
      supportName: 'Elemento Fuego: Bomba de Fuego de Sapo',
      supportText: 'Elige hasta 2 Personajes girados: Deja K.O. a las cartas elegidas.',
    },
    'N-007': {
      name: 'Minato Namikaze',
      skills: [
        'Si este Personaje tiene 10 o más de poder, obtiene [Rush]. (Esta carta puede atacar en el turno en que es invocada.)',
      ],
    },
    'N-008': {
      name: 'Shikamaru Nara',
      supportName: 'Jutsu de Posesión de Sombra',
      supportText: 'Invoca esta carta e interrumpe ese ataque.',
    },
    'N-009': {
      name: 'Kakashi Hatake',
      supportName: 'Cuchilla Relámpago',
      supportText: 'Niega esa carta. Luego, reduce tu Vida en 2.',
      jf27: {
        supportText: 'Niega esa carta. Luego, reduce tu Vida en 1.',
      },
    },
    'N-010': {
      name: 'Karin',
      supportName: '¡Date prisa y muérdeme!',
      supportText: 'Invoca esta carta y ganas 2 de Vida.',
    },
    'N-011': {
      name: 'Ino Yamanaka',
      skills: [
        'Si tienes a [Shikamaru Nara] y [Choji Akimichi] en el campo, tus [Ino Yamanaka], [Shikamaru Nara] y [Choji Akimichi] obtienen [Rush] y +5 de poder/+1 de daño durante este turno. (Esta carta puede atacar en el turno en que es invocada.)',
      ],
    },
    'N-013': {
      name: 'Itachi Uchiha',
      skills: [
        'Elige 1 Líder o Personaje: Revela la carta superior de tu mazo; si la carta revelada tiene el tipo {Clan Uchiha}, la carta elegida no puede atacar durante el próximo turno de tu rival.',
      ],
    },
    'N-015': {
      name: 'Sasuke Uchiha',
      supportName: 'Chidori: Mil Pájaros',
      supportText: 'Deja K.O. a todos los Personajes.',
    },
    'N-016': {
      name: 'Shisui Uchiha',
      supportName: 'Kotoamatsukami',
      supportText: 'Niega esa carta. Luego, desde este turno hasta el final de la Fase Final de tu próximo turno, no puedes voltear tus CHAKRA boca arriba.',
      jf27: {
        supportText: 'Niega esa carta. Luego, reduce tu Vida en 1.',
      },
    },
    'N-017': {
      name: 'Orochimaru',
      supportName: 'Manos de Serpiente Oculta',
      supportText: 'Elige hasta 2 Personajes girados: Deja K.O. a las cartas elegidas.',
    },
    'N-018': {
      name: 'Hinata Hyuga',
      supportName: '[8 Trigramas] Palma de Aire',
      supportText: 'Elige 1 Personaje que no sea EX: Deja K.O. a la carta elegida.',
    },
    'N-019': {
      name: 'Jugo',
      skills: [
        'Revela la carta superior de tu mazo; si la carta revelada es un [Sasuke Uchiha] o una carta de tipo {Taka} que no sea un Personaje EX, invoca esa carta.',
      ],
    },
    'N-020': {
      name: 'Sakura Haruno',
      supportName: '¡Shannaro!',
      supportText: 'Elige 1 Personaje: Devuelve la carta elegida a la mano de su propietario.',
    },
    'N-021': {
      name: 'Suigetsu Hozuki',
      supportName: 'Jutsu de Hidratación',
      supportText: 'Elige 1 Personaje: Invoca esta carta, y la carta elegida no se verá afectada por los efectos de Apoyo de tu rival durante este turno.',
      jf27: {
        supportText: 'Invoca esta carta. Luego, mira la carta superior de tu mazo y colócala en la parte superior o inferior de tu mazo.',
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
        'No puede ser invocado normalmente.',
        'Coloca 1 de tus Personajes y 1 de tus Personajes con 10 o más de poder en tu descarte.',
        '(Esta carta puede atacar en el turno en que es jugada.)',
        'Invoca hasta 1 [Naruto Uzumaki] desde tu mazo o descarte con sus efectos negados.',
      ],
      jf27: {
        skills: [
          'No puede ser invocado normalmente.',
          'Coloca 2 de tus Personajes con 10 o más de poder en tu descarte.',
          '(Esta carta puede atacar en el turno en que es jugada.)',
          'Invoca hasta 1 copia de esta carta desde tu mazo o descarte con sus efectos negados.',
        ],
      },
    },
    'N-005': {
      name: 'Gamabunta',
      skills: [
        'No puede ser invocado normalmente.',
        'Coloca 1 de tus Personajes con 10 o más de poder en tu descarte.',
        'Invoca 1 Personaje [Naruto Uzumaki], [Jiraiya] o [Minato Namikaze] que no sea EX desde tu descarte.',
      ],
      jf27: {
        skills: [
          'No puede ser invocado normalmente.',
          'Coloca 1 de tus Personajes con 10 o más de poder en tu descarte.',
          'Invoca hasta 1 [Jiraiya] desde tu mazo o descarte.',
        ],
      },
    },
    'N-014': {
      name: 'Sasuke Uchiha',
      skills: [
        'No puede ser invocado normalmente.',
        'Coloca 1 de tus Personajes y 1 de tus Personajes de tipo {Taka} en tu descarte.',
        '(Esta carta puede atacar en el turno en que es invocada.)',
        'Elige 1 Personaje: Deja K.O. a la carta elegida.',
      ],
      jf27: {
        skills: [
          'No puede ser invocado normalmente.',
          'Coloca 2 de tus Personajes en tu descarte.',
          '(Esta carta puede atacar en el turno en que es invocada.)',
          'Elige 1 Líder o Personaje: La carta elegida no puede atacar durante el próximo turno de tu rival.',
        ],
      },
    },
    'N-022': {
      name: 'Manda',
      skills: [
        'No puede ser invocado normalmente.',
        'Coloca 1 de tus Personajes en tu descarte.',
        'Revela la carta superior de tu mazo; si la carta revelada es un Personaje que no sea EX, invoca esa carta.',
      ],
    },
    'PCC0-S-001': { name: 'Carta de Invocación', skills: SUMMON_SKILL },
    'S-001': { name: 'Carta de Invocación', skills: SUMMON_SKILL },
    'SP-001': { name: 'Carta de Invocación -Jump Festa 2027 Ver.-', skills: SUMMON_SKILL },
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
