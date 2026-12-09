/* Mots intégrés : listes par son, par thème et mots outils, rangées par niveau.
   Ils sont ajoutés aux mots de chaque parent, avec leurs tags (niveau + son ou thème).
   Ce fichier est partagé par le Worker (src/index.js) et la page. Entre parenthèses : les lettres muettes, déjà marquées (ex. « cha(t) »).
   Le « e » final n'est pas marqué : le parent peut toucher une lettre pour la griser ou non.
   Les noms ont leur article (« la girafe ») : dans le jeu, l'article est affiché tout fait. */

export const LEVELS_ORDER = ["CP", "CE1", "CE2", "CM"];

export const WORD_LISTS = [
  // --- Les sons ---------------------------------------------------------------
  { id: "son-ou", tag: "son ou", name: "Le son « ou »", kind: "Sons", level: "CP", words: [
    "le lou(p)", "le hibou", "le genou", "le chou", "la roue", "la poule", "la bouche", "la soupe", "la route",
    "la souri(s)", "le jour", "le four", "nou(s)", "vou(s)", "tou(t)", "sou(s)", "douze", "rouge", "le cou",
    "la boue", "le mouton", "la tour"] },
  { id: "son-on", tag: "son on", name: "Le son « on »", kind: "Sons", level: "CP", words: [
    "le bonbon", "la maison", "le mouton", "le ballon", "le pon(t)", "ron(d)", "lon(g)", "le melon", "le crayon",
    "le savon", "le poisson", "le garçon", "l'ombre", "le nombre", "le pompie(r)", "le concombre", "le monde",
    "onze", "bonjour", "l'oncle", "tombe(r)"] },
  { id: "son-an", tag: "son an/en", name: "Le son « an / en »", kind: "Sons", level: "CP", words: [
    "la maman", "l'enfan(t)", "l'éléphan(t)", "la den(t)", "le ven(t)", "la chambre", "la jambe", "la lampe",
    "la tante", "le ban(c)", "blan(c)", "gran(d)", "le dimanche", "l'orange", "mange(r)", "le pantalon",
    "le tem(p)(s)", "trente", "cen(t)", "ensemble", "souven(t)", "le vendredi", "encore"] },
  { id: "son-in", tag: "son in", name: "Le son « in / ain / ein »", kind: "Sons", level: "CE1", words: [
    "le lapin", "le sapin", "le matin", "le jardin", "le chemin", "le lundi", "le pain", "la main", "le bain",
    "le train", "demain", "la peinture", "plein", "le frein", "le timbre", "simple", "juin", "moin(s)", "loin",
    "le coin", "le copain"] },
  { id: "son-oi", tag: "son oi", name: "Le son « oi »", kind: "Sons", level: "CP", words: [
    "le roi", "moi", "toi", "noir", "la poire", "la voiture", "l'étoile", "l'oiseau", "la boîte", "le moi(s)",
    "troi(s)", "froi(d)", "le doi(g)(t)", "le boi(s)", "le soir", "le poisson", "le voisin", "une foi(s)",
    "le mouchoir", "l'armoire"] },
  { id: "son-ch", tag: "son ch", name: "Le son « ch »", kind: "Sons", level: "CP", words: [
    "le cha(t)", "le cheval", "le chien", "le chocola(t)", "la chaise", "la chemise", "le chapeau", "la vache",
    "la mouche", "la cloche", "la bouche", "riche", "chau(d)", "achete(r)", "le dimanche", "marche(r)",
    "la chanson", "la chaussure", "la niche"] },
  { id: "son-gn", tag: "son gn", name: "Le son « gn »", kind: "Sons", level: "CE1", words: [
    "la montagne", "la campagne", "l'araignée", "le champignon", "la ligne", "le signe", "gagne(r)", "le peigne",
    "le cygne", "l'agneau", "la baignoire", "mignon", "la poignée", "grignote(r)", "le signal", "magnifique"] },
  { id: "son-o", tag: "son au/eau", name: "Le son « o » : au, eau", kind: "Sons", level: "CE1", words: [
    "le bateau", "le gâteau", "le château", "le chapeau", "l'oiseau", "le cadeau", "l'eau", "beau", "la peau",
    "le seau", "l'auto", "jaune", "chau(d)", "(h)au(t)", "saute(r)", "pauvre", "aussi", "autre",
    "la chaussette", "le manteau"] },
  { id: "son-e-ouvert", tag: "son è", name: "Le son « è » : è, ê, ai, ei", kind: "Sons", level: "CE1", words: [
    "le lai(t)", "la fraise", "la neige", "la reine", "la baleine", "la mère", "le père", "le frère", "la fête",
    "la tête", "la forê(t)", "la chaise", "la semaine", "aime(r)", "treize", "seize", "le balai", "la lumière",
    "la rivière", "la fenêtre"] },
  { id: "son-e-ferme", tag: "son é", name: "Le son « é » : é, er, ez", kind: "Sons", level: "CE1", words: [
    "l'école", "l'été", "le bébé", "le café", "l'épée", "le ne(z)", "asse(z)", "che(z)", "parle(r)", "joue(r)",
    "dîne(r)", "la clé", "le pie(d)", "lége(r)", "premie(r)", "écrire", "la télé", "le ca(h)ie(r)",
    "le boulange(r)", "le dé"] },
  { id: "son-s", tag: "son s/ç", name: "Le son « s » : s, ss, c, ç", kind: "Sons", level: "CE1", words: [
    "le soleil", "le poisson", "la glace", "le garçon", "la leçon", "le maçon", "le citron", "la cerise",
    "le ciel", "le cinéma", "la tasse", "la classe", "le sucre", "la police", "la place", "reçu", "françai(s)",
    "la balançoire", "la trousse", "souven(t)"] },
  { id: "son-g", tag: "son g/j", name: "Les sons « g » et « j » : g, gu, ge", kind: "Sons", level: "CE1", words: [
    "la gare", "la gomme", "la guitare", "la guêpe", "la bague", "la langue", "la fatigue", "la girafe",
    "le genou", "la plage", "le nageur", "le pigeon", "l'orange", "la bougie", "le gile(t)", "le gâteau",
    "la gorge", "mange(r)"] },
  { id: "son-ill", tag: "son ill", name: "Le son « ill » : ill, eil, ail", kind: "Sons", level: "CE2", words: [
    "la fille", "la famille", "la feuille", "l'abeille", "l'oreille", "le soleil", "le réveil", "la paille",
    "la bouteille", "la grenouille", "le travail", "le maillo(t)", "le papillon", "le bille(t)", "gentille",
    "le fauteuil", "l'écureuil"] },

  // --- Mots outils (invariables) -------------------------------------------------
  { id: "outils-1", tag: "mots outils", name: "Mots outils (1)", kind: "Mots outils", level: "CE1", words: [
    "avec", "dan(s)", "mai(s)", "pour", "san(s)", "che(z)", "trè(s)", "toujour(s)", "jamai(s)", "beaucou(p)",
    "aujourd'(h)ui", "demain", "hier", "aprè(s)", "avan(t)", "quan(d)", "alor(s)", "aussi", "encore", "déjà"] },
  { id: "outils-2", tag: "mots outils", name: "Mots outils (2)", kind: "Mots outils", level: "CE2", words: [
    "depui(s)", "pendan(t)", "souven(t)", "ensuite", "bientô(t)", "maintenan(t)", "commen(t)", "pourquoi",
    "tro(p)", "ver(s)", "de(h)or(s)", "dessou(s)", "dessu(s)", "parce que", "longtem(p)(s)", "presque",
    "pui(s)", "partou(t)", "d'abor(d)", "enfin"] },
  { id: "outils-3", tag: "mots outils", name: "Mots outils (3)", kind: "Mots outils", level: "CM", words: [
    "cependant", "certainemen(t)", "autrefoi(s)", "quelquefoi(s)", "plusieur(s)", "tellemen(t)", "vraimen(t)",
    "ailleur(s)", "autour", "malgré", "parmi", "environ", "lorsque", "néanmoin(s)", "aussitô(t)", "désormai(s)",
    "volontier(s)", "davantage", "soudain", "pourtan(t)"] },

  // --- Thèmes -------------------------------------------------------------------------
  { id: "animaux", tag: "animaux", name: "Les animaux", kind: "Thèmes", level: "CP", words: [
    "le cha(t)", "le chien", "le lapin", "le cheval", "la vache", "le cochon", "le mouton", "la poule",
    "le canar(d)", "la souri(s)", "le lou(p)", "le renar(d)", "le lion", "le tigre", "l'éléphan(t)", "la girafe",
    "le singe", "le serpen(t)", "l'oiseau", "le poisson", "la tortue", "l'escargo(t)", "le papillon", "l'abeille",
    "la grenouille"] },
  { id: "couleurs", tag: "couleurs", name: "Les couleurs", kind: "Thèmes", level: "CP", words: [
    "rouge", "bleu", "ver(t)", "jaune", "blan(c)", "noir", "gri(s)", "rose", "orange", "viole(t)", "marron", "beige"] },
  { id: "famille", tag: "famille", name: "La famille", kind: "Thèmes", level: "CP", words: [
    "la maman", "le papa", "le frère", "la sœur", "le bébé", "l'oncle", "la tante", "le cousin", "la cousine",
    "la gran(d)-mère", "le gran(d)-père", "les paren(t)(s)", "l'enfan(t)", "la fille", "le garçon", "la famille"] },
  { id: "corps", tag: "corps", name: "Le corps", kind: "Thèmes", level: "CP", words: [
    "la tête", "le bra(s)", "la main", "le pie(d)", "la jambe", "le ventre", "le do(s)", "le ne(z)", "la bouche",
    "l'oreille", "l'œil", "la den(t)", "le genou", "le doi(g)(t)", "le cou", "le cheveu", "l'épaule", "le coude",
    "le cœur"] },
  { id: "nombres", tag: "nombres", name: "Les nombres", kind: "Thèmes", level: "CP", words: [
    "un", "deu(x)", "troi(s)", "quatre", "cinq", "six", "se(p)t", "(h)uit", "neuf", "dix", "onze", "douze",
    "treize", "quatorze", "quinze", "seize", "vin(g)(t)", "trente", "cen(t)", "mille"] },
  { id: "ecole", tag: "école", name: "L'école", kind: "Thèmes", level: "CE1", words: [
    "l'école", "la classe", "le cartable", "le ca(h)ie(r)", "le crayon", "le stylo", "la gomme", "la règle",
    "la trousse", "le livre", "le tableau", "la maîtresse", "l'élève", "la récréation", "la cantine", "la leçon",
    "la dictée", "la colle", "les ciseau(x)", "le feutre"] },
  { id: "maison", tag: "maison", name: "La maison", kind: "Thèmes", level: "CE1", words: [
    "la maison", "la porte", "la fenêtre", "la cuisine", "la chambre", "le salon", "le toi(t)", "le mur",
    "le li(t)", "la table", "la chaise", "la lampe", "l'escalie(r)", "le jardin", "le garage", "la salle de bain",
    "l'armoire", "le tapi(s)", "le fauteuil"] },
  { id: "nourriture", tag: "nourriture", name: "La nourriture", kind: "Thèmes", level: "CE1", words: [
    "le pain", "le lai(t)", "le beurre", "le fromage", "la pomme", "la poire", "la banane", "la fraise",
    "la cerise", "la carotte", "la tomate", "la salade", "la soupe", "le gâteau", "le chocola(t)", "le ri(z)",
    "le sucre", "la confiture", "le (h)arico(t)", "le ju(s)", "le poule(t)"] },
  { id: "temps", tag: "jours et mois", name: "Les jours et les mois", kind: "Thèmes", level: "CE1", words: [
    "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche", "janvie(r)", "févrie(r)", "mars",
    "avril", "mai", "juin", "juille(t)", "septembre", "octobre", "novembre", "décembre"] },
  { id: "nature", tag: "nature", name: "La nature et la météo", kind: "Thèmes", level: "CE2", words: [
    "le soleil", "la pluie", "le nuage", "la neige", "le ven(t)", "l'orage", "l'arbre", "la fleur", "la forê(t)",
    "la montagne", "la rivière", "la mer", "la plage", "le ciel", "l'étoile", "la lune", "l'(h)erbe",
    "l'(h)iver", "le printem(p)(s)", "l'auto(m)ne", "l'été"] },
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

/** Version du catalogue : l'augmenter ajoute les nouveaux mots aux comptes existants. */
export const CATALOG_VERSION = 1;

/** Tous les mots intégrés, fusionnés : { text, silent, tags: [niveau(x), son/thème(s)] }. */
export function catalogWords() {
  const byText = new Map();
  for (const l of WORD_LISTS) {
    for (const raw of l.words) {
      const w = parseIdea(raw);
      const k = w.text.toLocaleLowerCase("fr-FR");
      if (!byText.has(k)) byText.set(k, { ...w, tags: [] });
      const t = byText.get(k).tags;
      for (const tag of [l.level, l.tag]) if (!t.includes(tag)) t.push(tag);
    }
  }
  return [...byText.values()];
}
