/* Idées de mots intégrées : listes par son, par thème et mots outils, rangées par niveau.
   Gratuit et hors ligne. Entre parenthèses : les lettres muettes, déjà marquées (ex. « cha(t) »).
   Le « e » final n'est pas marqué : le parent peut toucher une lettre pour la griser ou non. */

export const LEVELS_ORDER = ["CP", "CE1", "CE2", "CM"];

export const WORD_LISTS = [
  // --- Les sons ---------------------------------------------------------------
  { id: "son-ou", name: "Le son « ou »", kind: "Sons", level: "CP", words: [
    "lou(p)", "hibou", "genou", "chou", "roue", "poule", "bouche", "soupe", "route", "souri(s)", "jour", "four",
    "nou(s)", "vou(s)", "tou(t)", "sou(s)", "douze", "rouge", "cou", "boue", "mouton", "tour"] },
  { id: "son-on", name: "Le son « on »", kind: "Sons", level: "CP", words: [
    "bonbon", "maison", "mouton", "ballon", "pon(t)", "ron(d)", "lon(g)", "melon", "crayon", "savon", "poisson",
    "garçon", "ombre", "nombre", "pompie(r)", "concombre", "monde", "onze", "bonjour", "oncle", "tombe(r)"] },
  { id: "son-an", name: "Le son « an / en »", kind: "Sons", level: "CP", words: [
    "maman", "enfan(t)", "éléphan(t)", "den(t)", "ven(t)", "chambre", "jambe", "lampe", "tante", "ban(c)",
    "blan(c)", "gran(d)", "dimanche", "orange", "mange(r)", "pantalon", "tem(p)(s)", "trente", "cen(t)",
    "ensemble", "souven(t)", "vendredi", "encore"] },
  { id: "son-in", name: "Le son « in / ain / ein »", kind: "Sons", level: "CE1", words: [
    "lapin", "sapin", "matin", "jardin", "chemin", "lundi", "pain", "main", "bain", "train", "demain",
    "peinture", "plein", "frein", "timbre", "simple", "juin", "moin(s)", "loin", "coin", "copain"] },
  { id: "son-oi", name: "Le son « oi »", kind: "Sons", level: "CP", words: [
    "roi", "moi", "toi", "noir", "poire", "voiture", "étoile", "oiseau", "boîte", "moi(s)", "troi(s)",
    "froi(d)", "doi(g)(t)", "boi(s)", "soir", "poisson", "voisin", "foi(s)", "mouchoir", "armoire"] },
  { id: "son-ch", name: "Le son « ch »", kind: "Sons", level: "CP", words: [
    "cha(t)", "cheval", "chien", "chocola(t)", "chaise", "chemise", "chapeau", "vache", "mouche", "cloche",
    "bouche", "riche", "chau(d)", "achete(r)", "dimanche", "marche(r)", "chanson", "chaussure", "niche"] },
  { id: "son-gn", name: "Le son « gn »", kind: "Sons", level: "CE1", words: [
    "montagne", "campagne", "araignée", "champignon", "ligne", "signe", "gagne(r)", "peigne", "cygne",
    "agneau", "baignoire", "mignon", "poignée", "grignote(r)", "signal", "magnifique"] },
  { id: "son-o", name: "Le son « o » : au, eau", kind: "Sons", level: "CE1", words: [
    "bateau", "gâteau", "château", "chapeau", "oiseau", "cadeau", "eau", "beau", "peau", "seau", "auto",
    "jaune", "chau(d)", "(h)au(t)", "saute(r)", "pauvre", "aussi", "autre", "chaussette", "manteau"] },
  { id: "son-e-ouvert", name: "Le son « è » : è, ê, ai, ei", kind: "Sons", level: "CE1", words: [
    "lai(t)", "fraise", "neige", "reine", "baleine", "mère", "père", "frère", "fête", "tête", "forê(t)",
    "chaise", "semaine", "aime(r)", "treize", "seize", "balai", "lumière", "rivière", "fenêtre"] },
  { id: "son-e-ferme", name: "Le son « é » : é, er, ez", kind: "Sons", level: "CE1", words: [
    "école", "été", "bébé", "café", "épée", "ne(z)", "asse(z)", "che(z)", "parle(r)", "joue(r)", "dîne(r)",
    "clé", "pie(d)", "lége(r)", "premie(r)", "écrire", "télé", "cahie(r)", "boulange(r)", "dé"] },
  { id: "son-s", name: "Le son « s » : s, ss, c, ç", kind: "Sons", level: "CE1", words: [
    "soleil", "poisson", "glace", "garçon", "leçon", "maçon", "citron", "cerise", "ciel", "cinéma", "tasse",
    "classe", "sucre", "police", "place", "reçu", "françai(s)", "balançoire", "trousse", "souven(t)"] },
  { id: "son-g", name: "Les sons « g » et « j » : g, gu, ge", kind: "Sons", level: "CE1", words: [
    "gare", "gomme", "guitare", "guêpe", "bague", "langue", "fatigue", "girafe", "genou", "plage", "nageur",
    "pigeon", "orange", "bougie", "gile(t)", "gâteau", "gorge", "mange(r)"] },
  { id: "son-ill", name: "Le son « ill » : ill, eil, ail", kind: "Sons", level: "CE2", words: [
    "fille", "famille", "feuille", "abeille", "oreille", "soleil", "réveil", "paille", "bouteille",
    "grenouille", "travail", "maillo(t)", "papillon", "bille(t)", "gentille", "fauteuil", "écureuil"] },

  // --- Mots outils (invariables) -------------------------------------------------
  { id: "outils-1", name: "Mots outils (1)", kind: "Mots outils", level: "CE1", words: [
    "avec", "dan(s)", "mai(s)", "pour", "san(s)", "che(z)", "trè(s)", "toujour(s)", "jamai(s)", "beaucou(p)",
    "aujourd'(h)ui", "demain", "hier", "aprè(s)", "avan(t)", "quan(d)", "alor(s)", "aussi", "encore", "déjà"] },
  { id: "outils-2", name: "Mots outils (2)", kind: "Mots outils", level: "CE2", words: [
    "depui(s)", "pendan(t)", "souven(t)", "ensuite", "bientô(t)", "maintenan(t)", "commen(t)", "pourquoi",
    "tro(p)", "ver(s)", "de(h)or(s)", "dessou(s)", "dessu(s)", "parce que", "longtem(p)(s)", "presque",
    "pui(s)", "partou(t)", "d'abor(d)", "enfin"] },
  { id: "outils-3", name: "Mots outils (3)", kind: "Mots outils", level: "CM", words: [
    "cependant", "certainemen(t)", "autrefoi(s)", "quelquefoi(s)", "plusieur(s)", "tellemen(t)", "vraimen(t)",
    "ailleur(s)", "autour", "malgré", "parmi", "environ", "lorsque", "néanmoin(s)", "aussitô(t)", "désormai(s)",
    "volontier(s)", "davantage", "soudain", "pourtan(t)"] },

  // --- Thèmes -------------------------------------------------------------------------
  { id: "animaux", name: "Les animaux", kind: "Thèmes", level: "CP", words: [
    "cha(t)", "chien", "lapin", "cheval", "vache", "cochon", "mouton", "poule", "canar(d)", "souri(s)", "lou(p)",
    "renar(d)", "lion", "tigre", "éléphan(t)", "girafe", "singe", "serpen(t)", "oiseau", "poisson", "tortue",
    "escargo(t)", "papillon", "abeille", "grenouille"] },
  { id: "couleurs", name: "Les couleurs", kind: "Thèmes", level: "CP", words: [
    "rouge", "bleu", "ver(t)", "jaune", "blan(c)", "noir", "gri(s)", "rose", "orange", "viole(t)", "marron", "beige"] },
  { id: "famille", name: "La famille", kind: "Thèmes", level: "CP", words: [
    "maman", "papa", "frère", "sœur", "bébé", "oncle", "tante", "cousin", "cousine", "gran(d)-mère",
    "gran(d)-père", "paren(t)(s)", "enfan(t)", "fille", "garçon", "famille"] },
  { id: "corps", name: "Le corps", kind: "Thèmes", level: "CP", words: [
    "tête", "bra(s)", "main", "pie(d)", "jambe", "ventre", "do(s)", "ne(z)", "bouche", "oreille", "œil",
    "den(t)", "genou", "doi(g)(t)", "cou", "cheveu", "épaule", "coude", "cœur"] },
  { id: "nombres", name: "Les nombres", kind: "Thèmes", level: "CP", words: [
    "un", "deu(x)", "troi(s)", "quatre", "cinq", "six", "se(p)t", "(h)uit", "neuf", "dix", "onze", "douze",
    "treize", "quatorze", "quinze", "seize", "vin(g)(t)", "trente", "cen(t)", "mille"] },
  { id: "ecole", name: "L'école", kind: "Thèmes", level: "CE1", words: [
    "école", "classe", "cartable", "ca(h)ie(r)", "crayon", "stylo", "gomme", "règle", "trousse", "livre",
    "tableau", "maîtresse", "élève", "récréation", "cantine", "leçon", "dictée", "colle", "ciseau(x)", "feutre"] },
  { id: "maison", name: "La maison", kind: "Thèmes", level: "CE1", words: [
    "maison", "porte", "fenêtre", "cuisine", "chambre", "salon", "toi(t)", "mur", "li(t)", "table", "chaise",
    "lampe", "escalie(r)", "jardin", "garage", "salle de bain", "armoire", "tapi(s)", "fauteuil"] },
  { id: "nourriture", name: "La nourriture", kind: "Thèmes", level: "CE1", words: [
    "pain", "lai(t)", "beurre", "fromage", "pomme", "poire", "banane", "fraise", "cerise", "carotte", "tomate",
    "salade", "soupe", "gâteau", "chocola(t)", "ri(z)", "sucre", "confiture", "(h)arico(t)", "ju(s)", "poule(t)"] },
  { id: "temps", name: "Les jours et les mois", kind: "Thèmes", level: "CE1", words: [
    "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche", "janvie(r)", "févrie(r)", "mars",
    "avril", "mai", "juin", "juille(t)", "septembre", "octobre", "novembre", "décembre"] },
  { id: "nature", name: "La nature et la météo", kind: "Thèmes", level: "CE2", words: [
    "soleil", "pluie", "nuage", "neige", "ven(t)", "orage", "arbre", "fleur", "forê(t)", "montagne", "rivière",
    "mer", "plage", "ciel", "étoile", "lune", "(h)erbe", "(h)iver", "printem(p)(s)", "auto(m)ne", "été"] },
];

/** « cha(t) » -> { text: "chat", silent: [3] } (positions comptées en caractères). */
export function parseIdea(raw) {
  const silent = [];
  let text = "";
  let open = false;
  for (const ch of Array.from(raw)) {
    if (ch === "(") { open = true; continue; }
    if (ch === ")") { open = false; continue; }
    if (open) silent.push(Array.from(text).length);
    text += ch;
  }
  return { text, silent };
}
