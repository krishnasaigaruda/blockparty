// Block names built from parts (color x material, stone x shape, wood x
// furniture), so hundreds of building blocks need only a few word lists.
// Returns rows [English, es, fr, pt, de, hi] for build.mjs.

// Color adjectives. es/fr/pt: [m, f, m-plural, f-plural]; de: [m, f, n, plural]
// (no article, so strong endings); hi: [m, f].
const C = {
  White: [['blanco', 'blanca', 'blancos', 'blancas'], ['blanc', 'blanche', 'blancs', 'blanches'], ['branco', 'branca', 'brancos', 'brancas'], ['Weißer', 'Weiße', 'Weißes', 'Weiße'], ['सफ़ेद', 'सफ़ेद']],
  'Light Gray': [['gris claro'], ['gris clair'], ['cinza-claro'], ['Hellgrauer', 'Hellgraue', 'Hellgraues', 'Hellgraue'], ['हल्का स्लेटी', 'हल्की स्लेटी']],
  Gray: [['gris', 'gris', 'grises', 'grises'], ['gris', 'grise', 'gris', 'grises'], ['cinza'], ['Grauer', 'Graue', 'Graues', 'Graue'], ['स्लेटी', 'स्लेटी']],
  Black: [['negro', 'negra', 'negros', 'negras'], ['noir', 'noire', 'noirs', 'noires'], ['preto', 'preta', 'pretos', 'pretas'], ['Schwarzer', 'Schwarze', 'Schwarzes', 'Schwarze'], ['काला', 'काली']],
  Brown: [['marrón', 'marrón', 'marrones', 'marrones'], ['marron'], ['marrom', 'marrom', 'marrons', 'marrons'], ['Brauner', 'Braune', 'Braunes', 'Braune'], ['भूरा', 'भूरी']],
  Red: [['rojo', 'roja', 'rojos', 'rojas'], ['rouge', 'rouge', 'rouges', 'rouges'], ['vermelho', 'vermelha', 'vermelhos', 'vermelhas'], ['Roter', 'Rote', 'Rotes', 'Rote'], ['लाल', 'लाल']],
  Orange: [['naranja'], ['orange'], ['laranja'], ['Oranger', 'Orange', 'Oranges', 'Orange'], ['नारंगी', 'नारंगी']],
  Yellow: [['amarillo', 'amarilla', 'amarillos', 'amarillas'], ['jaune', 'jaune', 'jaunes', 'jaunes'], ['amarelo', 'amarela', 'amarelos', 'amarelas'], ['Gelber', 'Gelbe', 'Gelbes', 'Gelbe'], ['पीला', 'पीली']],
  Lime: [['lima'], ['vert citron'], ['verde-limão'], ['Hellgrüner', 'Hellgrüne', 'Hellgrünes', 'Hellgrüne'], ['नींबू-हरा', 'नींबू-हरी']],
  Green: [['verde', 'verde', 'verdes', 'verdes'], ['vert', 'verte', 'verts', 'vertes'], ['verde', 'verde', 'verdes', 'verdes'], ['Grüner', 'Grüne', 'Grünes', 'Grüne'], ['हरा', 'हरी']],
  Cyan: [['cian'], ['cyan'], ['ciano'], ['Türkiser', 'Türkise', 'Türkises', 'Türkise'], ['फ़िरोज़ी', 'फ़िरोज़ी']],
  'Light Blue': [['azul claro'], ['bleu clair'], ['azul-claro'], ['Hellblauer', 'Hellblaue', 'Hellblaues', 'Hellblaue'], ['हल्का नीला', 'हल्की नीली']],
  Blue: [['azul', 'azul', 'azules', 'azules'], ['bleu', 'bleue', 'bleus', 'bleues'], ['azul', 'azul', 'azuis', 'azuis'], ['Blauer', 'Blaue', 'Blaues', 'Blaue'], ['नीला', 'नीली']],
  Purple: [['morado', 'morada', 'morados', 'moradas'], ['violet', 'violette', 'violets', 'violettes'], ['roxo', 'roxa', 'roxos', 'roxas'], ['Lila'], ['बैंगनी', 'बैंगनी']],
  Magenta: [['magenta'], ['magenta'], ['magenta'], ['Magentafarbener', 'Magentafarbene', 'Magentafarbenes', 'Magentafarbene'], ['मैजेंटा', 'मैजेंटा']],
  Pink: [['rosa'], ['rose', 'rose', 'roses', 'roses'], ['rosa'], ['Rosa'], ['गुलाबी', 'गुलाबी']],
  Aqua: [['aguamarina'], ['turquoise'], ['turquesa'], ['Aquablauer', 'Aquablaue', 'Aquablaues', 'Aquablaue'], ['आसमानी', 'आसमानी']],
};
const FORM = { m: 0, f: 1, mp: 2, fp: 3, n: 2, p: 3 };
const pick = (forms, g) => forms[FORM[g]] ?? forms[g === 'f' || g === 'fp' ? 1 : 0] ?? forms[0];
// Colored things: [es tpl, g], [fr], [pt], [de tpl, m|f|n|p], [hi tpl, m|f]
const COLORED = {
  Fluff: [['Lana {c}', 'f'], ['Laine {c}', 'f'], ['Lã {c}', 'f'], ['{c} Wolle', 'f'], ['{c} ऊन', 'f']],
  'Clay Tile': [['Teja {c}', 'f'], ['Tuile {c}', 'f'], ['Telha {c}', 'f'], ['{c} Dachziegel', 'm'], ['{c} टाइल', 'f']],
  Carpet: [['Alfombra {c}', 'f'], ['Tapis {c}', 'm'], ['Tapete {c}', 'm'], ['{c} Teppich', 'm'], ['{c} कालीन', 'm']],
  Plaster: [['Yeso {c}', 'm'], ['Plâtre {c}', 'm'], ['Gesso {c}', 'm'], ['{c} Putz', 'm'], ['{c} प्लास्टर', 'm']],
  Concrete: [['Hormigón {c}', 'm'], ['Béton {c}', 'm'], ['Concreto {c}', 'm'], ['{c} Beton', 'm'], ['{c} कंक्रीट', 'm']],
  'Concrete Powder': [['Hormigón en polvo {c}', 'm'], ['Poudre de béton {c}', 'f'], ['Concreto em pó {c}', 'm'], ['{c} Betonpulver', 'n'], ['{c} कंक्रीट पाउडर', 'm']],
  'Concrete Slab': [['Losa de hormigón {c}', 'm'], ['Dalle de béton {c}', 'm'], ['Laje de concreto {c}', 'm'], ['{c} Betonplatte', 'f'], ['{c} कंक्रीट स्लैब', 'm']],
  'Concrete Stairs': [['Escaleras de hormigón {c}', 'm'], ['Escalier de béton {c}', 'm'], ['Escada de concreto {c}', 'm'], ['{c} Betontreppe', 'f'], ['{c} कंक्रीट सीढ़ियाँ', 'm']],
  'Stained Glass': [['Vidrio tintado {c}', 'm'], ['Verre teinté {c}', 'm'], ['Vidro tingido {c}', 'm'], ['{c} Buntglas', 'n'], ['{c} रंगीन काँच', 'm']],
  'Glazed Tile': [['Azulejo {c}', 'm'], ['Carreau émaillé {c}', 'm'], ['Azulejo {c}', 'm'], ['{c} Kachel', 'f'], ['{c} चमकदार टाइल', 'f']],
  'Fired Clay': [['Arcilla cocida {c}', 'f'], ['Terre cuite {c}', 'f'], ['Argila cozida {c}', 'f'], ['{c} Ton', 'm'], ['{c} पकी मिट्टी', 'f']],
  Bricks: [['Ladrillos {c}', 'mp'], ['Briques {c}', 'fp'], ['Tijolos {c}', 'mp'], ['{c} Ziegel', 'p'], ['{c} ईंटें', 'f']],
  Mosaic: [['Mosaico {c}', 'm'], ['Mosaïque {c}', 'f'], ['Mosaico {c}', 'm'], ['{c} Mosaik', 'n'], ['{c} मोज़ेक', 'm']],
  'Glow Lamp': [['Lámpara brillante {c}', 'f'], ['Lampe lumineuse {c}', 'f'], ['Lâmpada brilhante {c}', 'f'], ['{c} Leuchtlampe', 'f'], ['{c} चमकता लैंप', 'm']],
  'Glass Pane': [['Panel de vidrio {c}', 'm'], ['Vitre {c}', 'f'], ['Painel de vidro {c}', 'm'], ['{c} Glasscheibe', 'f'], ['{c} काँच पैनल', 'm']],
  Sofa: [['Sofá {c}', 'm'], ['Canapé {c}', 'm'], ['Sofá {c}', 'm'], ['{c} Sofa', 'n'], ['{c} सोफ़ा', 'm']],
  Banner: [['Estandarte {c}', 'm'], ['Bannière {c}', 'f'], ['Estandarte {c}', 'm'], ['{c} Banner', 'n'], ['{c} झंडा', 'm']],
  'Steel Drum': [['Bidón {c}', 'm'], ['Fût {c}', 'm'], ['Tambor de aço {c}', 'm'], ['{c} Stahlfass', 'n'], ['{c} स्टील ड्रम', 'm']],
  'Market Awning': [['Toldo {c}', 'm'], ['Auvent {c}', 'm'], ['Toldo {c}', 'm'], ['{c} Markise', 'f'], ['{c} शामियाना', 'm']],
  'Paper Lantern': [['Farolillo de papel {c}', 'm'], ['Lanterne en papier {c}', 'f'], ['Lanterna de papel {c}', 'f'], ['{c} Papierlaterne', 'f'], ['{c} काग़ज़ी लालटेन', 'f']],
  Mailbox: [['Buzón {c}', 'm'], ['Boîte aux lettres {c}', 'f'], ['Caixa de correio {c}', 'f'], ['{c} Briefkasten', 'm'], ['{c} लेटरबॉक्स', 'm']],
  Flower: [['Flor {c}', 'f'], ['Fleur {c}', 'f'], ['Flor {c}', 'f'], ['{c} Blume', 'f'], ['{c} फूल', 'm']],
  'Cap Block': [['Bloque de seta {c}', 'm'], ['Bloc de chapeau {c}', 'm'], ['Bloco de chapéu {c}', 'm'], ['{c} Pilzhutblock', 'm'], ['{c} कुकुरमुत्ता ब्लॉक', 'm']],
  Dye: [['Tinte {c}', 'm'], ['Teinture {c}', 'f'], ['Corante {c}', 'm'], ['{c} Farbstoff', 'm'], ['{c} रंग', 'm']],
};

// Stones: es/fr/pt [name, gender]; de compound stem; hi.
const STONES = {
  Rosestone: [['Piedra rosa', 'f'], ['Pierre rose', 'f'], ['Pedra rosa', 'f'], 'Rosenstein', 'गुलाबी पत्थर'],
  Ashstone: [['Piedra ceniza', 'f'], ['Pierre cendrée', 'f'], ['Pedra de cinzas', 'f'], 'Aschestein', 'राख पत्थर'],
  Chalkstone: [['Piedra de tiza', 'f'], ['Pierre de craie', 'f'], ['Pedra de giz', 'f'], 'Kreidestein', 'खड़िया पत्थर'],
  Basalt: [['Basalto', 'm'], ['Basalte', 'm'], ['Basalto', 'm'], 'Basalt', 'बेसाल्ट'],
  Duskstone: [['Piedra del ocaso', 'f'], ['Pierre du crépuscule', 'f'], ['Pedra do crepúsculo', 'f'], 'Dämmerstein', 'सांझ पत्थर'],
  'Red Sandstone': [['Arenisca roja', 'f'], ['Grès rouge', 'm'], ['Arenito vermelho', 'm'], 'Rotsandstein', 'लाल बलुआ पत्थर'],
  Limestone: [['Caliza', 'f'], ['Calcaire', 'm'], ['Calcário', 'm'], 'Kalkstein', 'चूना पत्थर'],
  Marble: [['Mármol', 'm'], ['Marbre', 'm'], ['Mármore', 'm'], 'Marmor', 'संगमरमर'],
  Jadestone: [['Piedra de jade', 'f'], ['Pierre de jade', 'f'], ['Pedra de jade', 'f'], 'Jadestein', 'जेड पत्थर'],
  Sunstone: [['Piedra solar', 'f'], ['Pierre solaire', 'f'], ['Pedra solar', 'f'], 'Sonnenstein', 'सूर्य पत्थर'],
  Gritstone: [['Piedra arenosa', 'f'], ['Pierre granuleuse', 'f'], ['Pedra áspera', 'f'], 'Grobstein', 'खुरदरा पत्थर'],
};
const low = (s) => s[0].toLowerCase() + s.slice(1);
const de = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const frDe = (x) => (/^[aeiouéèêhâîô]/i.test(x) ? `d'${x}` : `de ${x}`);
const adj = (m, f) => (g) => (g === 'f' ? f : m);
// Variants: en tpl -> [es fn, fr fn, pt fn, de fn(stem), hi fn]
const STONE_V = {
  '{s}': [(n) => n[0], (n) => n[0], (n) => n[0], (s) => s, (h) => h],
  'Polished {s}': [([n, g]) => `${n} ${adj('pulido', 'pulida')(g)}`, ([n, g]) => `${n} ${adj('poli', 'polie')(g)}`, ([n, g]) => `${n} ${adj('polido', 'polida')(g)}`, (s) => `Polierter ${s}`, (h) => `पॉलिश ${h}`],
  '{s} Bricks': [([n]) => `Ladrillos de ${low(n)}`, ([n]) => `Briques ${frDe(low(n))}`, ([n]) => `Tijolos de ${low(n)}`, (s) => `${s}ziegel`, (h) => `${h} ईंटें`],
  'Cracked {s} Bricks': [([n]) => `Ladrillos agrietados de ${low(n)}`, ([n]) => `Briques fissurées ${frDe(low(n))}`, ([n]) => `Tijolos rachados de ${low(n)}`, (s) => `Rissige ${s}ziegel`, (h) => `टूटी ${h} ईंटें`],
  'Mossy {s} Bricks': [([n]) => `Ladrillos musgosos de ${low(n)}`, ([n]) => `Briques moussues ${frDe(low(n))}`, ([n]) => `Tijolos musgosos de ${low(n)}`, (s) => `Bemooste ${s}ziegel`, (h) => `काई वाली ${h} ईंटें`],
  'Chiseled {s}': [([n, g]) => `${n} ${adj('cincelado', 'cincelada')(g)}`, ([n, g]) => `${n} ${adj('sculpté', 'sculptée')(g)}`, ([n, g]) => `${n} ${adj('cinzelado', 'cinzelada')(g)}`, (s) => `Gemeißelter ${s}`, (h) => `नक्काशीदार ${h}`],
  '{s} Tiles': [([n]) => `Baldosas de ${low(n)}`, ([n]) => `Carreaux ${frDe(low(n))}`, ([n]) => `Ladrilhos de ${low(n)}`, (s) => `${s}fliesen`, (h) => `${h} टाइलें`],
  '{s} Slab': [([n]) => `Losa de ${low(n)}`, ([n]) => `Dalle ${frDe(low(n))}`, ([n]) => `Laje de ${low(n)}`, (s) => `${s}platte`, (h) => `${h} स्लैब`],
  '{s} Stairs': [([n]) => `Escaleras de ${low(n)}`, ([n]) => `Escalier ${frDe(low(n))}`, ([n]) => `Escada de ${low(n)}`, (s) => `${s}treppe`, (h) => `${h} सीढ़ियाँ`],
  '{s} Brick Slab': [([n]) => `Losa de ladrillo de ${low(n)}`, ([n]) => `Dalle en briques ${frDe(low(n))}`, ([n]) => `Laje de tijolos de ${low(n)}`, (s) => `${s}ziegelplatte`, (h) => `${h} ईंट स्लैब`],
  '{s} Brick Stairs': [([n]) => `Escaleras de ladrillo de ${low(n)}`, ([n]) => `Escalier en briques ${frDe(low(n))}`, ([n]) => `Escada de tijolos de ${low(n)}`, (s) => `${s}ziegeltreppe`, (h) => `${h} ईंट सीढ़ियाँ`],
  '{s} Wall': [([n]) => `Muro de ${low(n)}`, ([n]) => `Muret ${frDe(low(n))}`, ([n]) => `Muro de ${low(n)}`, (s) => `${s}mauer`, (h) => `${h} दीवार`],
};

// Materials that come as Slab / Stairs / Wall: es, fr, pt (lowercase, after "de"), de [prefix, stem], hi.
const SHAPE_M = {
  Cobble: ['adoquín', 'pavé', 'pedregulho', ['', 'Bruchstein'], 'कंकड़ पत्थर'],
  'Slate Brick': ['ladrillo de pizarra', "brique d'ardoise", 'tijolo de ardósia', ['', 'Schieferziegel'], 'स्लेट ईंट'],
  'Mossy Brick': ['ladrillo musgoso', 'brique moussue', 'tijolo musgoso', ['', 'Moosziegel'], 'काई वाली ईंट'],
  'Red Brick': ['ladrillo rojo', 'brique rouge', 'tijolo vermelho', ['', 'Rotziegel'], 'लाल ईंट'],
  Sandstone: ['arenisca', 'grès', 'arenito', ['', 'Sandstein'], 'बलुआ पत्थर'],
  'Smooth Sandstone': ['arenisca lisa', 'grès lisse', 'arenito liso', ['Glatte ', 'Sandstein'], 'चिकना बलुआ पत्थर'],
  Quartz: ['cuarzo', 'quartz', 'quartzo', ['', 'Quarz'], 'क्वार्ट्ज़'],
  'Dark Brick': ['ladrillo oscuro', 'brique sombre', 'tijolo escuro', ['', 'Dunkelziegel'], 'गहरी ईंट'],
  'Mud Brick': ['ladrillo de barro', 'brique de boue', 'tijolo de barro', ['', 'Lehmziegel'], 'मिट्टी की ईंट'],
  'White Brick': ['ladrillo blanco', 'brique blanche', 'tijolo branco', ['', 'Weißziegel'], 'सफ़ेद ईंट'],
  'Polished Dark Stone': ['piedra oscura pulida', 'pierre sombre polie', 'pedra escura polida', ['Polierte ', 'Dunkelstein'], 'पॉलिश गहरा पत्थर'],
  'Smooth Stone': ['piedra lisa', 'pierre lisse', 'pedra lisa', ['Glatte ', 'Stein'], 'चिकना पत्थर'],
  'Stone Tile': ['baldosa de piedra', 'carreau de pierre', 'ladrilho de pedra', ['', 'Steinfliesen'], 'पत्थर टाइल'],
  'Terracotta Brick': ['ladrillo de terracota', 'brique de terre cuite', 'tijolo de terracota', ['', 'Terrakottaziegel'], 'टेराकोटा ईंट'],
  Stone: ['piedra', 'pierre', 'pedra', ['', 'Stein'], 'पत्थर'],
  Plank: ['madera', 'bois', 'madeira', ['', 'Holz'], 'लकड़ी'],
  'Slate Bricks': null,
};
const SHAPES = {
  Slab: ['Losa de {x}', 'Dalle {dx}', 'Laje de {x}', 'platte', '{x} स्लैब'],
  Stairs: ['Escaleras de {x}', 'Escalier {dx}', 'Escada de {x}', 'treppe', '{x} सीढ़ियाँ'],
  Wall: ['Muro de {x}', 'Muret {dx}', 'Muro de {x}', 'mauer', '{x} दीवार'],
};

// Woods: es, fr, pt (after "de"), de stem, hi.
const WOODS = {
  Oak: ['roble', 'chêne', 'carvalho', 'Eichen', 'ओक'],
  Dark: ['madera oscura', 'bois sombre', 'madeira escura', 'Dunkelholz', 'डार्क'],
  Cherry: ['cerezo', 'cerisier', 'cerejeira', 'Kirsch', 'चेरी'],
  Acacia: ['acacia', 'acacia', 'acácia', 'Akazien', 'बबूल'],
  Mangrove: ['mangle', 'palétuvier', 'mangue', 'Mangroven', 'मैंग्रोव'],
  Bamboo: ['bambú', 'bambou', 'bambu', 'Bambus', 'बाँस'],
  Pine: ['pino', 'pin', 'pinho', 'Kiefern', 'चीड़'],
  Walnut: ['nogal', 'noyer', 'nogueira', 'Walnuss', 'अखरोट'],
  Ashwood: ['fresno', 'frêne', 'freixo', 'Eschen', 'ऐश'],
};
const WOOD_P = {
  Log: ['Tronco de {w}', 'Bûche {dw}', 'Tronco de {w}', 'stamm', '{w} लट्ठा'],
  Planks: ['Tablones de {w}', 'Planches {dw}', 'Tábuas de {w}', 'bretter', '{w} तख़्ते'],
  Leaves: ['Hojas de {w}', 'Feuilles {dw}', 'Folhas de {w}', 'laub', '{w} पत्तियाँ'],
  Slab: ['Losa de {w}', 'Dalle {dw}', 'Laje de {w}', 'platte', '{w} स्लैब'],
  Stairs: ['Escaleras de {w}', 'Escalier {dw}', 'Escada de {w}', 'treppe', '{w} सीढ़ियाँ'],
  Fence: ['Valla de {w}', 'Clôture {dw}', 'Cerca de {w}', 'zaun', '{w} बाड़'],
  Chair: ['Silla de {w}', 'Chaise en {w}', 'Cadeira de {w}', 'stuhl', '{w} कुर्सी'],
  Table: ['Mesa de {w}', 'Table en {w}', 'Mesa de {w}', 'tisch', '{w} मेज़'],
  Bench: ['Banco de {w}', 'Banc en {w}', 'Banco de {w}', 'bank', '{w} बेंच'],
  Stool: ['Taburete de {w}', 'Tabouret en {w}', 'Banqueta de {w}', 'hocker', '{w} स्टूल'],
  Cupboard: ['Alacena de {w}', 'Placard en {w}', 'Armário de {w}', 'schrank', '{w} कपबोर्ड'],
  'Door Panel': ['Puerta de {w}', 'Porte en {w}', 'Porta de {w}', 'tür', '{w} दरवाज़ा'],
  Barrel: ['Barril de {w}', 'Tonneau {dw}', 'Barril de {w}', 'fass', '{w} पीपा'],
  Crate: ['Caja de {w}', 'Caisse {dw}', 'Caixote de {w}', 'kiste', '{w} पेटी'],
};

export default function rows() {
  const out = [];
  for (const [cn, cf] of Object.entries(C)) {
    for (const [what, L] of Object.entries(COLORED)) {
      if (!L) continue;
      out.push([`${cn} ${what}`, ...L.map(([tpl, g], i) => {
        const c = pick(cf[i], g);
        return tpl.replace('{c}', c);
      })]);
    }
  }
  for (const [sn, S] of Object.entries(STONES)) {
    for (const [tpl, F] of Object.entries(STONE_V)) {
      if (tpl === '{s}') continue;
      out.push([tpl.replace('{s}', sn), F[0](S[0]), F[1](S[1]), F[2](S[2]), F[3](S[3]), F[4](S[4])]);
    }
    out.push([sn, S[0][0], S[1][0], S[2][0], S[3], S[4]]);
  }
  for (const [mn, M] of Object.entries(SHAPE_M)) {
    if (!M) continue;
    for (const [sh, T] of Object.entries(SHAPES)) {
      out.push([`${mn} ${sh}`, T[0].replace('{x}', M[0]), T[1].replace('{dx}', frDe(M[1])), T[2].replace('{x}', M[2]), M[3][0] + M[3][1] + T[3], T[4].replace('{x}', M[4])]);
    }
  }
  for (const [wn, W] of Object.entries(WOODS)) {
    for (const [p, T] of Object.entries(WOOD_P)) {
      out.push([`${wn} ${p}`, T[0].replace('{w}', W[0]), T[1].replace('{dw}', frDe(W[1])).replace('{w}', W[1]), T[2].replace('{w}', W[2]), de(W[3] + T[3]), T[4].replace('{w}', W[4])]);
    }
  }
  return out;
}
