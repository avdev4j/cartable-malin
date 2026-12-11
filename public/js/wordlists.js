/* Mots intégrés : listes par son, par thème et mots outils, rangées par niveau.
   Ils sont ajoutés aux mots de chaque guide, avec leurs tags (niveau + son ou thème).
   Ce fichier est partagé par le Worker (src/index.js) et la page. Entre parenthèses : les lettres muettes, déjà marquées (ex. « cha(t) »).
   Le « e » final n'est pas marqué : le parent peut toucher une lettre pour la griser ou non.
   Les noms ont leur article (« la girafe ») : dans le jeu, l'article est affiché tout fait. */

/* Niveaux : classes françaises, puis anglaises (Reception à Year 2, 4 à 7 ans). */
export const LEVELS_ORDER = ["CP", "CE1", "CE2", "CM", "Reception", "Year 1", "Year 2"];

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

/*
 * Mots anglais (anglais britannique), pour les enfants qui apprennent à lire en anglais.
 * Les noms ont leur article « a » ou « an » : l'enfant apprend aussi lequel va devant le mot.
 * Lettres muettes entre parenthèses, comme en français ; le « e » final (« cake ») n'est pas marqué.
 */
export const EN_WORD_LISTS = [
  // --- Tricky words : mots courants qui ne se lisent pas lettre par lettre ---------------------
  { id: "en-tricky-r", tag: "tricky words", name: "Tricky words (Reception)", kind: "Sight words", level: "Reception", words: [
    "I", "the", "to", "no", "go", "into", "he", "she", "we", "me", "be", "was", "my", "you", "her", "they", "all",
    "are", "said", "so", "have", "like", "some", "come", "were", "there", "little", "one", "do", "when", "out", "what"] },
  { id: "en-tricky-1", tag: "tricky words", name: "Tricky words (Year 1)", kind: "Sight words", level: "Year 1", words: [
    "of", "says", "is", "his", "has", "your", "by", "here", "where", "love", "once", "ask", "friend", "school", "put",
    "push", "pull", "full", "house", "our", "today"] },
  // --- Phonics : un son, plusieurs mots ------------------------------------------------------------
  { id: "en-sh", tag: "sound sh", name: "The sound « sh »", kind: "Phonics", level: "Year 1", words: [
    "a ship", "a fish", "a shop", "a shell", "a brush", "a sheep", "a dish", "wish", "shut", "fresh"] },
  { id: "en-ch", tag: "sound ch", name: "The sound « ch »", kind: "Phonics", level: "Year 1", words: [
    "a chip", "a chair", "a chin", "a bench", "lunch", "much", "rich", "a church", "a peach", "cheese"] },
  { id: "en-th", tag: "sound th", name: "The sound « th »", kind: "Phonics", level: "Year 1", words: [
    "a bath", "a moth", "a tooth", "thin", "three", "this", "that", "then", "with", "a thum(b)"] },
  { id: "en-ee", tag: "sound ee", name: "The sound « ee »", kind: "Phonics", level: "Year 1", words: [
    "a tree", "a bee", "a seed", "green", "sleep", "a week", "feet", "a queen", "a sheep", "see"] },
  { id: "en-oo", tag: "sound oo", name: "The sound « oo »", kind: "Phonics", level: "Year 1", words: [
    "the moon", "a spoon", "a boot", "a zoo", "food", "soon", "a book", "a foot", "look", "good", "a hook"] },
  { id: "en-ai", tag: "sound ai", name: "The sound « ai »", kind: "Phonics", level: "Year 1", words: [
    "rain", "a train", "a snail", "a tail", "wait", "paint", "a nail", "a day", "play", "a tray"] },
  { id: "en-ar", tag: "sound ar", name: "The sound « ar »", kind: "Phonics", level: "Year 1", words: [
    "a car", "a star", "a park", "a farm", "a card", "dark", "a shark", "a jar", "hard", "an arm"] },
  { id: "en-igh", tag: "sound igh", name: "The sound « igh »", kind: "Phonics", level: "Year 1", words: [
    "night", "light", "high", "right", "bright", "fight", "might", "sight", "a (k)night"] },
  { id: "en-ow", tag: "sound ow", name: "The sound « ow / ou »", kind: "Phonics", level: "Year 1", words: [
    "a cow", "now", "a town", "a clown", "an owl", "out", "a mouse", "a house", "loud", "a cloud", "round"] },
  { id: "en-silent", tag: "silent letters", name: "Silent letters", kind: "Phonics", level: "Year 2", words: [
    "a (k)nife", "a (k)nee", "(k)now", "a (k)night", "(w)rite", "(w)rong", "a lam(b)", "a thum(b)", "a com(b)",
    "lis(t)en", "a cas(t)le", "an (h)our", "t(w)o", "We(d)n(e)sday"] },
  // --- Thèmes ----------------------------------------------------------------------------------------
  { id: "en-animals", tag: "animals", name: "Animals", kind: "Themes", level: "Reception", words: [
    "a cat", "a dog", "a hen", "a pig", "a fox", "a duck", "a frog", "a rabbit", "a horse", "a cow", "a sheep",
    "a mouse", "a bird", "a fish", "a lion", "a tiger", "a monkey", "an elephant", "a snake", "a bear"] },
  { id: "en-colours", tag: "colours", name: "Colours", kind: "Themes", level: "Reception", words: [
    "red", "blue", "green", "yellow", "orange", "pink", "purple", "black", "white", "brown", "grey"] },
  { id: "en-numbers", tag: "numbers", name: "Numbers", kind: "Themes", level: "Year 1", words: [
    "one", "t(w)o", "three", "four", "five", "six", "seven", "eight", "nine", "ten"] },
  { id: "en-body", tag: "family and body", name: "Family and body", kind: "Themes", level: "Reception", words: [
    "mum", "dad", "a baby", "a brother", "a sister", "a hand", "a head", "an eye", "an ear", "a nose", "a mouth",
    "a leg", "a foot", "an arm"] },
  { id: "en-food", tag: "food", name: "Food", kind: "Themes", level: "Year 1", words: [
    "an apple", "a banana", "an egg", "an orange", "a pear", "a cake", "bread", "milk", "cheese", "jam", "soup",
    "rice", "a carrot", "a sandwich"] },
  { id: "en-school", tag: "school", name: "School", kind: "Themes", level: "Year 1", words: [
    "a book", "a pen", "a pencil", "a bag", "a desk", "a teacher", "a friend", "a ruler", "a chair", "a class"] },
  { id: "en-days", tag: "days and months", name: "Days and months", kind: "Themes", level: "Year 2", words: [
    "Monday", "Tuesday", "We(d)n(e)sday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February",
    "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] },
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
export const CATALOG_VERSION = 2; // 2 : mots anglais

/** Tous les mots intégrés, fusionnés : { text, lang, silent, tags: [niveau(x), son/thème(s)] }. */
export function catalogWords() {
  const byText = new Map();
  const lists = [...WORD_LISTS.map((l) => ({ ...l, lang: "fr" })), ...EN_WORD_LISTS.map((l) => ({ ...l, lang: "en" }))];
  for (const l of lists) {
    for (const raw of l.words) {
      const w = parseIdea(raw);
      const k = l.lang + ":" + w.text.toLocaleLowerCase("fr-FR");
      if (!byText.has(k)) byText.set(k, { ...w, lang: l.lang, tags: [] });
      const t = byText.get(k).tags;
      for (const tag of [l.level, l.tag]) if (!t.includes(tag)) t.push(tag);
    }
  }
  return [...byText.values()];
}
