/* Homophones : des mots qui se disent pareil et s'écrivent autrement. Banque partagée par l'app et le serveur.
 * Dans chaque phrase, le mot à trouver est entre accolades. Un seul mot du groupe doit convenir.
 * L'identifiant d'une question est son groupe et son rang : on corrige une phrase sur place, on en ajoute à la fin,
 * et on n'en retire pas (l'historique et les parties jouées sans internet s'y retrouvent). */
export const HOMOPHONES = [
  { id: "a", lang: "fr", words: ["a", "à"], tip: "Essaie avec « avait ». Si la phrase marche, c'est « a ». Sinon, c'est « à ».", sentences: [
    "Il {a} faim.", "Je vais {à} l'école.", "Léa {a} un petit chat.", "On joue {à} la balle.",
    "Mon frère {a} perdu son bonnet.", "Mamie habite {à} Lyon.", "Le chien {a} bu toute l'eau.", "Papa pense {à} nous."] },
  { id: "et", lang: "fr", words: ["et", "est"], tip: "Essaie avec « était ». Si la phrase marche, c'est « est ». Sinon, c'est « et ».", sentences: [
    "Le ciel {est} bleu.", "J'ai un chien {et} un chat.", "Ma sœur {est} malade.", "Paul {et} Léa jouent dehors.",
    "La porte {est} ouverte.", "Je mange du pain {et} du fromage.", "Le train {est} en retard.", "Il court {et} il saute."] },
  { id: "on", lang: "fr", words: ["on", "ont"], tip: "Essaie avec « avaient ». Si la phrase marche, c'est « ont ». Sinon, c'est « on ».", sentences: [
    "Les enfants {ont} froid.", "Ce soir, {on} mange des pâtes.", "Mes amis {ont} un ballon.", "Demain, {on} ira à la piscine.",
    "Les oiseaux {ont} des plumes.", "Quand il pleut, {on} reste à la maison.", "Mes parents {ont} acheté du pain.", "À l'école, {on} chante souvent."] },
  { id: "son", lang: "fr", words: ["son", "sont"], tip: "Essaie avec « étaient ». Si la phrase marche, c'est « sont ». Sinon, c'est « son ».", sentences: [
    "Il met {son} manteau.", "Les fleurs {sont} rouges.", "Elle range {son} cartable.", "Les chats {sont} dans le jardin.",
    "Le chien cherche {son} os.", "Mes mains {sont} propres.", "Zoé joue avec {son} frère.", "Mes cousins {sont} partis."] },
  { id: "ou", lang: "fr", words: ["ou", "où"], tip: "Essaie avec « ou bien ». Si la phrase marche, c'est « ou ». Sinon, c'est « où ».", sentences: [
    "Tu veux une pomme {ou} une poire ?", "Dis-moi {où} tu vas.", "On prend le bus {ou} le train ?", "Je ne sais pas {où} est mon livre.",
    "C'est vrai {ou} faux ?", "Voici la maison {où} je dors.", "Tu préfères le bleu {ou} le rouge ?", "Il cherche {où} il a mis ses clés."] },
  { id: "ce", lang: "fr", words: ["ce", "se"], tip: "Devant un nom, c'est « ce » : ce chat. Devant un verbe, c'est « se » : il se lave.", sentences: [
    "Je lis {ce} livre.", "Il {se} lave les mains.", "J'aime bien {ce} jeu.", "Elle {se} cache derrière l'arbre.",
    "Tu connais {ce} garçon ?", "Le chat {se} couche au soleil.", "On part {ce} matin.", "Les enfants {se} tiennent la main."] },
  { id: "mes", lang: "fr", words: ["mes", "mais"], tip: "Si c'est à moi, c'est « mes » : mes jouets. Si on peut dire « pourtant », c'est « mais ».", sentences: [
    "J'ai perdu {mes} clés.", "Il est petit, {mais} il court vite.", "Je range {mes} livres.", "Elle a froid, {mais} elle est contente.",
    "Je joue avec {mes} amis.", "Il pleut, {mais} on sort quand même.", "J'enlève {mes} chaussures.", "C'est difficile, {mais} je vais y arriver."] },
  { id: "la", lang: "fr", words: ["la", "là", "l'a"], tip: "Si on peut dire « ici », c'est « là ». Si on peut dire « l'avait », c'est « l'a ». Sinon, c'est « la ».", sentences: [
    "Je ferme {la} porte.", "Reste {là}, je reviens.", "Mon sac est perdu. Qui {l'a} vu ?", "Elle mange {la} soupe.",
    "Mon livre n'est pas {là}.", "Ce gâteau est bon. Papa {l'a} fait ce matin.", "On regarde {la} lune.", "La tasse est cassée. Le chat {l'a} fait tomber."] },
  { id: "peu", lang: "fr", words: ["peu", "peut"], tip: "Essaie avec « pouvait ». Si la phrase marche, c'est « peut ». Sinon, c'est « peu ».", sentences: [
    "Il {peut} venir demain.", "Je mange un {peu} de pain.", "Elle {peut} porter ce sac.", "Il reste {peu} de temps.",
    "On {peut} jouer dehors.", "Attends un {peu}.", "Le bébé {peut} marcher tout seul.", "Il parle {peu} en classe."] },
  { id: "cest", lang: "fr", words: ["c'est", "s'est"], tip: "Essaie avec « cela est ». Si la phrase marche, c'est « c'est ». Sinon, c'est « s'est ».", sentences: [
    "Je crois que {c'est} mon tour.", "Il {s'est} fait mal au genou.", "Regarde, {c'est} un écureuil !", "Elle {s'est} levée tôt.",
    "Je sais que {c'est} difficile.", "Le chien {s'est} endormi.", "Oui, {c'est} ma maison.", "Mon frère {s'est} trompé de rue."] },
  { id: "to", lang: "en", words: ["to", "too", "two"], tip: "The number 2 is « two ». If you can say « also » or « more than you want », it's « too ». If not, it's « to ».", sentences: [
    "I go {to} school by bus.", "I have {two} cats.", "This bag is {too} heavy.", "She wants {to} play.",
    "A bike has {two} wheels.", "It is {too} hot today.", "We walk {to} the park.", "My brother likes it {too}."] },
  { id: "there", lang: "en", words: ["there", "their", "they're"], tip: "If you can say « they are », it's « they're ». If it belongs to them, it's « their ». If not, it's « there ».", sentences: [
    "The cat is over {there}.", "The children wash {their} hands.", "I think {they're} asleep.", "My friends love {their} dog.",
    "Is {there} any milk left?", "Look, {they're} coming home!", "They lost {their} keys.", "Put the box {there}, please."] },
  { id: "your", lang: "en", words: ["your", "you're"], tip: "Try « you are ». If the sentence works, it's « you're ». If not, it's « your ».", sentences: [
    "Is this {your} coat?", "I think {you're} right.", "Put on {your} shoes.", "Tell me when {you're} ready.",
    "What is {your} name?", "I know {you're} tired.", "Can I use {your} pen?", "Mum says {you're} very kind."] },
  { id: "its", lang: "en", words: ["its", "it's"], tip: "Try « it is ». If the sentence works, it's « it's ». If not, it's « its ».", sentences: [
    "The dog wags {its} tail.", "I think {it's} raining.", "The bird left {its} nest.", "Hurry up, {it's} late!",
    "The cat licks {its} paws.", "Tell me if {it's} cold outside.", "The tree lost {its} leaves.", "Look, {it's} a rainbow!"] },
  { id: "here", lang: "en", words: ["here", "hear"], tip: "You « hear » with your ear. « Here » is a place.", sentences: [
    "Come {here}, please.", "I can {hear} the birds.", "We live {here}.", "Did you {hear} that noise?",
    "Put your bag {here}.", "I {hear} music upstairs.", "Nobody sits {here}.", "Can you {hear} me?"] },
  { id: "where", lang: "en", words: ["where", "wear"], tip: "You « wear » clothes. « Where » is about a place.", sentences: [
    "I {wear} a hat in winter.", "Do you know {where} my book is?", "What will you {wear} today?", "That is the shop {where} we buy bread.",
    "They {wear} boots in the rain.", "Show me {where} it hurts.", "You should {wear} a coat.", "Tell me {where} you live."] },
];

/** Nombres de phrases proposés par mission. */
export const HOMO_COUNTS = [5, 8, 10, 15, 20];
export const homoSets = (lang) => HOMOPHONES.filter((s) => s.lang === lang);
/** « a / à » */
export const homoName = (set) => set.words.join(" / ");

const PREFIX = "phrase:h-";
/** Guillemets et signes doubles restent collés à leur mot en bout de ligne. */
const glue = (s) => s.replace(/« /g, "«\u00a0").replace(/ (?=[»?!:;])/g, "\u00a0");
function question(set, i) {
  const [, before, answer, after] = /^(.*)\{(.+)\}(.*)$/.exec(glue(set.sentences[i]));
  return { id: `${PREFIX}${set.id}-${i}`, text: before + answer + after, before, after, answer, options: set.words, tip: glue(set.tip), lang: set.lang };
}
/** Toutes les questions d'un groupe, dans l'ordre. */
export const homoQuestions = (set) => set.sentences.map((_, i) => question(set, i));
/** La question d'après son identifiant, ou null. */
export function homoQuestion(id) {
  const m = /^phrase:h-([a-z]+)-(\d+)$/.exec(id);
  const set = m && HOMOPHONES.find((s) => s.id === m[1]);
  return set && set.sentences[+m[2]] ? question(set, +m[2]) : null;
}
/** Nombre de phrases d'une mission : celui demandé, ou tout ce qu'il y a dans les groupes choisis. */
export const homoTotal = (sets, count) => Math.min(count, HOMOPHONES.filter((s) => sets.includes(s.id)).reduce((n, s) => n + s.sentences.length, 0));
