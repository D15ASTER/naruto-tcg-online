#!/usr/bin/env python3
"""One-shot data build: audit/ -> data/. Compares simulator art vs exburst.dev HD art per card
and keeps the higher-resolution file (Collin approved exburst.dev as an art source, Dec 17 2026)."""
import json, os, re, shutil, subprocess, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'audit'); D = os.path.join(ROOT, 'data'); TMP = os.path.join(ROOT, '.tmp', 'exburst')
for p in (os.path.join(D, 'assets', 'cards'), os.path.join(D, 'assets', 'summon-alt-arts'), TMP):
    os.makedirs(p, exist_ok=True)
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'

norm = json.load(open(os.path.join(A, 'cards-normalized.json')))['cards']
ex = json.load(open(os.path.join(A, 'raw', 'exburst', 'exburst_cards_raw.json')))

SIM2OFF = {'N-choji': 'N-002', 'N-naruto-ex': 'N-003', 'K-039': 'N-009', 'N-orochimaru': 'N-017',
           'N-hinata': 'N-018', 'N-sakura': 'N-020', 'C-002': 'PCC0-C-002', 'C-003': 'PCC0-C-003',
           'C-004': 'PCC0-C-004', 'C-005': 'PCC0-C-005', 'S-001-illustrated': 'PCC0-S-001',
           'CP-001-yankees': 'CP-001-YANKEES'}
for i in range(1, 11):
    SIM2OFF['N-reveal-%02d' % i] = 'SAMPLE-%d' % i
EXTRA_PLAYABLE = ['SAMPLE-11', 'SAMPLE-12']
EXTRA_RESOURCE = ['PCC0-C-001', 'CP-001-CON', 'SP-001']
ART_ONLY = ['SAMPLE-19', 'SAMPLE-20', 'SAMPLE-21', 'SAMPLE-22', 'SAMPLE-23', 'SAMPLE-24', 'SAMPLE-25']

def timing_kind(t):
    if not t: return None
    if re.search(r'support activated', t, re.I): return 'response'
    if re.match(r'^\s*quick\s*$', t, re.I): return 'quick'
    if re.search(r"opponent'?s attack", t, re.I): return 'counter'
    if re.search(r'your main', t, re.I): return 'main'
    return 'unknown'

def dims(path):
    try:
        with Image.open(path) as im: return im.size
    except Exception: return None

def fetch_ex(cid):
    e = ex.get(cid)
    if not e or not e.get('image'): return None, None
    out = os.path.join(TMP, cid + '.webp')
    if not os.path.exists(out) or os.path.getsize(out) == 0:
        r = subprocess.run(['curl', '-sfL', '--max-time', '40', '-A', UA, '-H', 'Referer: https://exburst.dev/', '-o', out, e['image']])
        if r.returncode != 0: return None, e['image']
    return out, e['image']

cards, manifest = [], {'generated': 'scripts/build_data.py', 'rule': 'per card, keep the source with the larger pixel area (tie -> simulator)', 'cards': {}, 'summonAltArts': {}}
stats = {'exburst': 0, 'simulator': 0}

def place_art(cid, sim_path, sim_url, dest_dir):
    sd = dims(sim_path) if sim_path and os.path.exists(sim_path) else None
    ep, eurl = fetch_ex(cid)
    ed = dims(ep) if ep else None
    use_ex = ed and (not sd or ed[0] * ed[1] > sd[0] * sd[1])
    src = ep if use_ex else sim_path
    ext = os.path.splitext(src)[1] or '.webp'
    rel = os.path.join('assets', dest_dir, cid + ext)
    shutil.copyfile(src, os.path.join(D, rel))
    entry = {'path': rel, 'source': 'exburst.dev' if use_ex else 'narutocardgamesimulator.com',
             'url': eurl if use_ex else sim_url, 'width': (ed if use_ex else sd)[0], 'height': (ed if use_ex else sd)[1],
             'simulator': {'url': sim_url, 'width': sd[0], 'height': sd[1]} if sd else None,
             'exburst': {'url': eurl, 'width': ed[0], 'height': ed[1]} if ed else None}
    return entry, use_ex

for c in norm:
    sim_id = c['id']; cid = SIM2OFF.get(sim_id, sim_id)
    sim_url = c['image']['en']; sim_path = os.path.join(A, 'sample-cards', 'all', 'en_' + os.path.basename(sim_url))
    entry, use_ex = place_art(cid, sim_path, sim_url, 'cards')
    stats['exburst' if use_ex else 'simulator'] += 1
    manifest['cards'][cid] = entry
    sup = c.get('support')
    cat = 'resource' if c['type'] in ('chakra', 'summon') else ('sample' if cid.startswith('SAMPLE-') else 'playable')
    variant = c.get('variantOf'); variant = SIM2OFF.get(variant, variant) if variant else None
    e = ex.get(cid, {})
    cards.append({
        'id': cid, 'simId': sim_id, 'name': c['name'], 'type': c['type'], 'color': c['color'],
        'rarity': c['rarity'] or (e.get('rarityDisplay') if isinstance(e.get('rarityDisplay'), str) else None),
        'printedRarity': c.get('printedRarityMark'), 'stats': c['stats'], 'traits': c['traits'],
        'skills': c['skills'],
        'support': None if not sup else {'cost': sup['cost'], 'name': sup['name'], 'timing': sup['timing'],
                                         'timingKind': timing_kind(sup['timing']), 'text': sup['text']},
        'keywords': c.get('keywords', []), 'artist': c.get('artist'), 'category': cat, 'variantOf': variant,
        'setCode': e.get('set') or (c.get('referenceSet') or {}).get('code'), 'art': entry['path']})

def ex_card(cid, cat):
    e = ex[cid]; st = e['stats']; typ = e['type'].lower() if isinstance(e['type'], str) else None
    typ = {'character': 'character', 'chakra': 'chakra', 'summon': 'summon'}.get(typ, typ)
    color = e['colors'][0].lower() if e['colors'] else None
    eff = e.get('effect')
    return {'id': cid, 'simId': None, 'name': {'en': e['name'], 'fr': None, 'ja': None}, 'type': typ, 'color': color,
            'rarity': e['rarityDisplay'] if isinstance(e['rarityDisplay'], str) else None, 'printedRarity': None,
            'stats': {'damage': st['dmg'], 'power': st['power'], 'health': st['hp'], 'life': st['life']},
            'traits': e['trait'].split('/') if isinstance(e['trait'], str) else [],
            'skills': [{'labels': [], 'text': {'en': eff, 'fr': None, 'ja': None}}] if eff else [],
            'support': None, 'keywords': [], 'artist': None, 'category': cat,
            'variantOf': {'PCC0-C-001': 'C-001', 'CP-001-CON': 'CP-001', 'SP-001': 'S-001'}.get(cid),
            'setCode': e.get('set'), 'art': None}

for cid in EXTRA_PLAYABLE + EXTRA_RESOURCE:
    card = ex_card(cid, 'sample' if cid in EXTRA_PLAYABLE else 'resource')
    entry, use_ex = place_art(cid, None, None, 'cards')
    stats['exburst'] += 1; manifest['cards'][cid] = entry; card['art'] = entry['path']; cards.append(card)

alt = []
for cid in ART_ONLY:
    entry, _ = place_art(cid, None, None, 'summon-alt-arts')
    e = ex[cid]; entry.update({'name': e['name'], 'origin': e.get('source'), 'appliesTo': 'S-001', 'kind': 'artwork-only promo'})
    manifest['summonAltArts'][cid] = entry; alt.append(cid)
for cid in ('PCC0-S-001', 'SP-001'):  # printed Summon card variants are also selectable Summon arts
    src = manifest['cards'][cid]; rel = os.path.join('assets', 'summon-alt-arts', os.path.basename(src['path']))
    shutil.copyfile(os.path.join(D, src['path']), os.path.join(D, rel))
    manifest['summonAltArts'][cid] = dict(src, path=rel, appliesTo='S-001', kind='printed summon variant')

order = {'leader': 0, 'character': 1, 'ex_character': 2, 'summon': 3, 'chakra': 4}
cards.sort(key=lambda c: (order.get(c['type'], 9), c['id']))
json.dump({'schemaVersion': 1, 'cards': cards}, open(os.path.join(D, 'cards.json'), 'w'), ensure_ascii=False, indent=1)
manifest['summary'] = dict(stats, totalCardArt=len(manifest['cards']), summonAltArts=len(manifest['summonAltArts']))
json.dump(manifest, open(os.path.join(D, 'art-manifest.json'), 'w'), indent=1)

# Starter decks: the simulator's 4 prebuilt Standard decks + its 2 Classic demo decks (3x each effect card per color)
PREBUILT = [
 ('teamTen', 'Team 10', 'N-001', {'N-011':4,'N-008':4,'N-choji':4,'N-004':4,'K-039':4,'N-hinata':4,'N-006':4,'N-007':4,'N-005':3,'N-naruto-ex':3,'N-reveal-09':4,'N-reveal-04':4,'N-reveal-02':4}),
 ('mountMyoboku', 'Mount Myoboku', 'N-001', {'N-005':4,'N-naruto-ex':4,'N-004':4,'N-006':4,'N-007':4,'K-039':4,'N-008':4,'N-011':4,'N-choji':3,'N-hinata':3,'N-reveal-08':4,'N-reveal-05':4,'N-reveal-04':4}),
 ('theTaka', 'The Taka', 'N-012', {'N-010':4,'N-019':4,'N-021':4,'N-014':4,'N-015':4,'N-013':4,'N-016':4,'N-sakura':4,'N-orochimaru':3,'N-022':3,'N-reveal-07':4,'N-reveal-03':4,'N-reveal-01':4}),
 ('uchihaIllusion', 'Uchiha Illusion', 'N-012', {'N-013':4,'N-016':4,'N-015':4,'N-014':4,'N-orochimaru':4,'N-sakura':4,'N-022':4,'N-010':4,'N-019':3,'N-021':3,'N-reveal-06':4,'N-reveal-03':4,'N-reveal-01':4}),
]
decks = []
for key, name, leader, counts in PREBUILT:
    decks.append({'key': key, 'name': name, 'format': 'standard', 'leaderId': leader, 'summonCardId': 'S-001',
                  'chakraIds': ['C-001'] * 5, 'counts': {SIM2OFF.get(k, k): v for k, v in counts.items()}})
for color, leader in (('red', 'N-001'), ('blue', 'N-012')):
    ids = sorted(c['id'] for c in cards if c['color'] == color and c['type'] in ('character', 'ex_character')
                 and c['category'] == 'playable' and (c['skills'] or c['support']))
    decks.append({'key': 'classic-' + color, 'name': 'Classic ' + color.title(), 'format': 'classic', 'leaderId': leader,
                  'summonCardId': 'S-001', 'chakraIds': ['C-001'] * 5, 'counts': {i: 3 for i in ids}})
json.dump({'decks': decks}, open(os.path.join(D, 'starter-decks.json'), 'w'), indent=1)

# Design tokens: orange primary accent grounded in official Chakra orange + sampled card hexes/fonts
sampled = json.load(open(os.path.join(A, 'design-tokens.json')))
tokens = {
 'brand': {'primary': '#eb6101', 'primaryStrong': '#d76422', 'primaryDeep': '#c16303', 'primaryHighlight': '#f48d22',
           'primarySoft': '#fe8b25', 'gold': '#ffd86a', 'goldDeep': '#fabf4d',
           'note': 'Orange primary accent (Collin). #d76422 = official Chakra card orange (CP-001); #eb6101 = simulator accent; #f48d22/#fe8b25 = Support label orange.'},
 'surface': {'bg': '#120c08', 'bgElevated': '#1c140e', 'panel': '#241910', 'ink': '#1c0b00', 'paper': '#f6f2ff',
             'textPrimary': '#fff6ec', 'textSecondary': '#d9c4ae', 'textMuted': '#8f7a66', 'divider': 'rgba(255,214,170,0.12)'},
 'cardColors': {'red': {'frame': '#e33b7a', 'nameplates': ['#f6619f','#f68ab1','#f67dad','#d74572','#dd5d6b','#c63542','#cc676c','#e35453']},
                'blue': {'frame': '#01ceeb', 'nameplates': ['#6fcbe1','#00d2e4','#22bdd6','#00afd8','#13a7c4','#22a3b7','#00a2bd','#2e9fa6']},
                'green': {'frame': '#199b8c'}, 'exBorder': ['#070803','#2c1c19','#0e0a15'],
                'chakra': ['#ffd86a','#fabf4d','#c16303','#d76422','#e96b00'], 'supportLabel': ['#f48d22','#fe8b25']},
 'state': {'life': '#e33b7a', 'damage': '#ff4d3d', 'power': '#ffd86a', 'health': '#3ddc97', 'rested': '#6b5a4c', 'target': '#eb6101'},
 'fonts': {'display': 'Fira Sans ExtraBold', 'displayAlt': 'Barlow Semi Condensed Bold', 'body': 'Poppins', 'jp': 'Noto Sans JP',
           'note': 'Card fonts are raster; Fira Sans ExtraBold / Barlow Semi Condensed Bold are closest measured matches.'},
 'radius': {'card': 10, 'panel': 16, 'button': 12}, 'cardAspect': 0.716,
 'sampledFromAudit': sampled,
}
json.dump(tokens, open(os.path.join(D, 'design-tokens.json'), 'w'), indent=1)
print(json.dumps({'cards': len(cards), 'byCategory': {k: sum(1 for c in cards if c['category'] == k) for k in ('playable','sample','resource')},
                  'art': manifest['summary'], 'decks': [(d['key'], sum(d['counts'].values())) for d in decks]}))
