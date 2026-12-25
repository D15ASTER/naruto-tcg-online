import type { CardLocalePack } from './types';

const SUMMON_SKILL = ['Vous pouvez mettre cette carte au repos pour invoquer une carte Personnage.'];
const CHAKRA_SKILL = ['Lorsque vous utilisez du Chakra, retournez cette carte face cachée.'];

const pack: CardLocalePack = {
  labels: {
    'Activate: Main': 'Activation : Principale',
    Recovery: 'Récupération',
    'Once Per Turn': 'Une fois par tour',
    'Your Turn': 'Votre tour',
    'On Summon': "À l'invocation",
    'When Attacking': 'En attaquant',
    'Summon Requirements': "Conditions d'invocation",
    Rush: 'Rush',
  },
  timings: {
    Quick: 'Rapide',
    'During Your Main': 'Pendant votre phase principale',
    "During Your Opponent's Attack": "Pendant l'attaque adverse",
    'During Opponents Attack': "Pendant l'attaque adverse",
    'Support Activated': 'Soutien activé',
  },
  traits: {
    Akatsuki: 'Akatsuki',
    'Akatsuki Organization': 'Organisation Akatsuki',
    Earth: 'Terre',
    Fire: 'Feu',
    'Hidden Leaf Village': 'Village caché de la Feuille',
    'Hidden Sand Village': 'Village caché du Sable',
    'Hyuga Clan': 'Clan Hyuga',
    Illusion: 'Illusion',
    Jinchuriki: 'Jinchuriki',
    Lightning: 'Foudre',
    'Mount Myoboku': 'Mont Myoboku',
    Snake: 'Serpent',
    Special: 'Spécial',
    Taijutsu: 'Taijutsu',
    'Team 10': 'Équipe 10',
    'Team 7': 'Équipe 7',
    'Team 8': 'Équipe 8',
    'The Five Kage': 'Les Cinq Kage',
    'The Legendary Sannin': 'Les Sannin Légendaires',
    'The Taka': 'Taka',
    Toad: 'Crapaud',
    'Uchiha Clan': 'Clan Uchiha',
    'Village Hidden in the Sound': 'Village caché du Son',
    Water: 'Eau',
    Wind: 'Vent',
  },
  cards: {
    'N-001': {
      name: 'Naruto Uzumaki',
      skills: [
        'Retournez 1 de vos CHAKRA face cachée et choisissez 1 Personnage : la carte choisie gagne +3 en puissance pendant ce tour.',
        'À partir du deuxième tour, mettez cette carte au repos et retournez tous vos CHAKRA face visible.',
      ],
    },
    'N-012': {
      name: 'Sasuke Uchiha',
      skills: [
        'Piochez 1 carte, puis placez 1 carte de votre main sur le dessus de votre deck.',
        'À partir du deuxième tour, mettez cette carte au repos et retournez tous vos CHAKRA face visible.',
      ],
    },
    'ST03-001': {
      name: 'Gaara',
      skills: [
        "Retournez 1 de vos cartes CHAKRA face cachée : si vous avez 1 Personnage ou moins, redressez votre carte Invocation.",
        'À partir de votre deuxième tour, mettez cette carte au repos et retournez toutes vos cartes CHAKRA face visible.',
      ],
    },
    'N-002': {
      name: 'Choji Akimichi',
      supportName: 'Technique de Multiplication Corporelle',
      supportText: 'Choisissez 1 Personnage : invoquez cette carte, et la puissance de la carte choisie est doublée pendant ce tour.',
    },
    'N-004': {
      name: 'Naruto Uzumaki',
      supportName: 'Rasengan',
      supportText: 'K.O. tous les Personnages.',
    },
    'N-006': {
      name: 'Jiraiya',
      supportName: 'Katon : Bombes de Flammes du Crapaud',
      supportText: 'Choisissez jusqu’à 2 Personnages au repos : K.O. les cartes choisies.',
    },
    'N-007': {
      name: 'Minato Namikaze',
      skills: [
        'Si ce Personnage a 10 de puissance ou plus, il gagne [Rush]. (Cette carte peut attaquer lors du tour où elle est invoquée.)',
      ],
    },
    'N-008': {
      name: 'Shikamaru Nara',
      supportName: "Technique de l'Imitation de l'Ombre",
      supportText: 'Invoquez cette carte et interrompez cette attaque.',
    },
    'N-009': {
      name: 'Kakashi Hatake',
      supportName: 'Raikiri',
      supportText: 'Annulez cette carte. Ensuite, réduisez votre Vie de 2.',
      jf27: {
        supportText: 'Annulez cette carte. Ensuite, réduisez votre Vie de 1.',
      },
    },
    'N-010': {
      name: 'Karin',
      supportName: 'Dépêche-toi de me mordre !',
      supportText: 'Invoquez cette carte et gagnez 2 points de Vie.',
    },
    'N-011': {
      name: 'Ino Yamanaka',
      skills: [
        'Si vous avez [Shikamaru Nara] et [Choji Akimichi] sur le terrain, vos [Ino Yamanaka], [Shikamaru Nara] et [Choji Akimichi] gagnent tous [Rush] et +5 en puissance / +1 en dégâts pendant ce tour. (Cette carte peut attaquer lors du tour où elle est invoquée.)',
      ],
    },
    'N-013': {
      name: 'Itachi Uchiha',
      skills: [
        'Choisissez 1 Leader ou Personnage : révélez la carte du dessus de votre deck, et si la carte révélée a le type {Clan Uchiha}, la carte choisie ne peut pas attaquer pendant le prochain tour de votre adversaire.',
      ],
    },
    'N-015': {
      name: 'Sasuke Uchiha',
      supportName: 'Chidori : Mille Oiseaux',
      supportText: 'K.O. tous les Personnages.',
    },
    'N-016': {
      name: 'Shisui Uchiha',
      supportName: 'Kotoamatsukami',
      supportText: 'Annulez cette carte. Ensuite, de ce tour jusqu’à la fin de la Phase de Fin de votre prochain tour, vous ne pouvez pas retourner vos CHAKRA face visible.',
      jf27: {
        supportText: 'Annulez cette carte. Ensuite, réduisez votre Vie de 1.',
      },
    },
    'N-017': {
      name: 'Orochimaru',
      supportName: "Sen'ei Jashu",
      supportText: 'Choisissez jusqu’à 2 Personnages au repos : K.O. les cartes choisies.',
    },
    'N-018': {
      name: 'Hinata Hyuga',
      supportName: '[8 Trigrammes] Hakke Kûshô',
      supportText: 'Choisissez 1 Personnage non-EX : K.O. la carte choisie.',
    },
    'N-019': {
      name: 'Jugo',
      skills: [
        'Révélez la carte du dessus de votre deck, et si la carte révélée est une carte [Sasuke Uchiha] ou de type {Taka} autre qu’un Personnage EX, invoquez cette carte.',
      ],
    },
    'N-020': {
      name: 'Sakura Haruno',
      supportName: 'Cha !',
      supportText: 'Choisissez 1 Personnage : renvoyez la carte choisie dans la main de son propriétaire.',
    },
    'N-021': {
      name: 'Suigetsu Hozuki',
      supportName: "Technique d'Hydrification",
      supportText: 'Choisissez 1 Personnage : invoquez cette carte, et la carte choisie n’est pas affectée par les effets de Soutien de votre adversaire pendant ce tour.',
      jf27: {
        supportText: 'Invoquez cette carte. Ensuite, regardez la carte du dessus de votre deck et placez-la sur le dessus ou le dessous de votre deck.',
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
        'Cette carte ne peut pas être invoquée normalement.',
        'Placez 1 de vos Personnages et 1 de vos Personnages ayant 10 de puissance ou plus dans votre défausse.',
        '(Cette carte peut attaquer lors du tour où elle est jouée.)',
        'Invoquez jusqu’à 1 [Naruto Uzumaki] depuis votre deck ou votre défausse, ses effets annulés.',
      ],
      jf27: {
        skills: [
          'Cette carte ne peut pas être invoquée normalement.',
          'Placez 2 de vos Personnages ayant 10 de puissance ou plus dans votre défausse.',
          '(Cette carte peut attaquer lors du tour où elle est jouée.)',
          'Invoquez jusqu’à 1 exemplaire de cette carte depuis votre deck ou votre défausse, ses effets annulés.',
        ],
      },
    },
    'N-005': {
      name: 'Gamabunta',
      skills: [
        'Cette carte ne peut pas être invoquée normalement.',
        'Placez 1 de vos Personnages ayant 10 de puissance ou plus dans votre défausse.',
        'Invoquez depuis votre défausse 1 Personnage [Naruto Uzumaki], [Jiraiya] ou [Minato Namikaze] non-EX.',
      ],
      jf27: {
        skills: [
          'Cette carte ne peut pas être invoquée normalement.',
          'Placez 1 de vos Personnages ayant 10 de puissance ou plus dans votre défausse.',
          'Invoquez jusqu’à 1 [Jiraiya] depuis votre deck ou votre défausse.',
        ],
      },
    },
    'N-014': {
      name: 'Sasuke Uchiha',
      skills: [
        'Cette carte ne peut pas être invoquée normalement.',
        'Placez 1 de vos Personnages et 1 de vos Personnages de type {Taka} dans votre défausse.',
        '(Cette carte peut attaquer lors du tour où elle est invoquée.)',
        'Choisissez 1 Personnage : K.O. la carte choisie.',
      ],
      jf27: {
        skills: [
          'Cette carte ne peut pas être invoquée normalement.',
          'Placez 2 de vos Personnages dans votre défausse.',
          '(Cette carte peut attaquer lors du tour où elle est invoquée.)',
          'Choisissez 1 Leader ou Personnage : la carte choisie ne peut pas attaquer pendant le prochain tour de votre adversaire.',
        ],
      },
    },
    'N-022': {
      name: 'Manda',
      skills: [
        'Cette carte ne peut pas être invoquée normalement.',
        'Placez 1 de vos Personnages dans votre défausse.',
        'Révélez la carte du dessus de votre deck, et si la carte révélée est un Personnage non-EX, invoquez cette carte.',
      ],
    },
    'PCC0-S-001': { name: 'Carte Invocation', skills: SUMMON_SKILL },
    'S-001': { name: 'Carte Invocation', skills: SUMMON_SKILL },
    'SP-001': { name: 'Carte Invocation -Jump Festa 2027 Ver.-', skills: SUMMON_SKILL },
    'C-001': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
    'CP-001': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
    'CP-001-CON': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
    'CP-001-YANKEES': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-001': { name: 'Carte Chakra (Naruto Uzumaki)', skills: CHAKRA_SKILL },
    'PCC0-C-002': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-003': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-004': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
    'PCC0-C-005': { name: 'Carte Chakra', skills: CHAKRA_SKILL },
  },
};

export default pack;
