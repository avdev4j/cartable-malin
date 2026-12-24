/* Nouveautés de Cartable Malin, affichées dans le QG (#/news). La plus récente en premier.
   À compléter à chaque mise en ligne qui change quelque chose pour les guides ou les enfants. */
import { $, el } from "./util.js";
import { t, getLang, locale } from "./i18n.js";

/* Chaque entrée peut avoir sa version anglaise (en : { title, items }). Sans elle, l'entrée reste en français. */
export const CHANGELOG = [
  {
    date: "2026-12-24",
    title: "Nouvelle mission : plus de faux départ",
    items: [
      "⏳ Le bouton « + Nouvelle mission » s'active quand tes enfants sont chargés. Avant, sur une connexion lente, « Suivant » pouvait ne rien faire.",
    ],
    en: {
      title: "New mission: no more false starts",
      items: [
        "⏳ The « + New mission » button turns on once your children have loaded. Before, on a slow connection, « Next » could do nothing.",
      ],
    },
  },
  {
    date: "2026-12-24",
    title: "Le bon écran après un changement de page",
    items: [
      "🧭 Si tu changes de page pendant un chargement, l'ancien écran ne revient plus par-dessus le nouveau.",
    ],
    en: {
      title: "The right screen after changing pages",
      items: [
        "🧭 If you change pages while something is loading, the old screen no longer comes back over the new one.",
      ],
    },
  },
  {
    date: "2026-12-24",
    title: "Une documentation en images",
    items: [
      "📘 Une page explique comment préparer une mission, à quoi ressemble chaque activité et comment suivre les progrès. Elle s'ouvre sans compte, depuis l'écran de connexion ou Mon compte.",
    ],
    en: {
      title: "Documentation with pictures",
      items: [
        "📘 A page explains how to prepare a mission, what each activity looks like and how to follow progress. It opens without an account, from the sign-in screen or My account.",
      ],
    },
  },
  {
    date: "2026-12-24",
    title: "Onglet Mots plus confortable sur téléphone",
    items: [
      "📱 Dans l'onglet Mots, un mot long qui passe sur deux lignes n'a plus de grand vide au milieu.",
      "🏷 Sur téléphone, le champ pour taper une famille de mots prend toute la largeur.",
    ],
    en: {
      title: "Words tab easier to use on a phone",
      items: [
        "📱 In the Words tab, a long word that wraps onto two lines no longer has a big gap in the middle.",
        "🏷 On a phone, the field for typing a word group takes the full width.",
      ],
    },
  },
  {
    date: "2026-12-24",
    title: "Effacer ta voix",
    items: [
      "🗑 Tu peux effacer ta voix pour un mot (onglet Mots) ou pour une consigne (Mon compte, « Réécouter ou refaire »). L'enfant entend alors la voix de l'appareil.",
    ],
    en: {
      title: "Delete your voice",
      items: [
        "🗑 You can delete your recording of a word (Words tab) or of an instruction (My account, « Listen again or redo »). The child then hears the device's voice.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Un suivi plus léger",
    items: [
      "📈 L'app garde un résumé par jour des réponses de chaque enfant. Elle peut servir à plus d'enfants le même jour sans atteindre la limite gratuite.",
    ],
    en: {
      title: "Lighter progress tracking",
      items: [
        "📈 The app keeps a daily summary of each child's answers. More children can use it on the same day without reaching the free limit.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Une mission pour plusieurs enfants",
    items: [
      "👥 Une nouvelle mission peut être donnée à plusieurs enfants d'un coup. Chacun la joue dans son espace, avec ses propres statistiques.",
      "✏️ Quand tu la modifies ou la supprimes, tu choisis si cela vaut pour tous ou pour un seul enfant.",
    ],
    en: {
      title: "One mission for several children",
      items: [
        "👥 You can now give a new mission to several children at once. Each one plays it in their own space, with their own statistics.",
        "✏️ When you edit or delete it, you choose whether that applies to everyone or to one child.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Une mission commencée ne se perd plus",
    items: [
      "📝 Si tu fermes la page ou touches « Annuler », ta mission reste en brouillon sur cet appareil. Tu la reprends depuis l'onglet Missions.",
      "🔑 Tant que tu n'as pas confirmé avoir noté ton code de secours, l'app te le rappelle.",
    ],
    en: {
      title: "No more lost missions",
      items: [
        "📝 If you close the page or press Cancel, your mission stays on this device as a draft. You can pick it up again in the Missions tab.",
        "🔑 The app reminds you about your recovery code until you confirm you've written it down.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "La police de l'enfant, partout",
    items: [
      "📖 La police et la taille choisies par l'enfant s'appliquent aussi aux consignes, aux messages et aux boutons.",
    ],
    en: {
      title: "The child's font, everywhere",
      items: [
        "📖 The font and size the child picked now apply to instructions, messages and buttons too.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Un compte et des voix mieux protégés",
    items: [
      "🔑 Changer ton mot de passe retire aussi tes passkeys et remplace ton code de secours : note le nouveau.",
      "🎙 Sur un appareil partagé, tes voix enregistrées s'effacent quand l'enfant sort ou quand un autre compte se connecte.",
    ],
    en: {
      title: "Better protection for your account and voices",
      items: [
        "🔑 Changing your password also removes your passkeys and replaces your recovery code: write down the new one.",
        "🎙 On a shared device, your recorded voices are erased when the child leaves or when another account signs in.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Une fin de série plus courte",
    items: [
      "🏁 Après une série, « Terminer » se voit tout de suite sur un téléphone.",
      "👀 Les réponses sont repliées sous « Regarder les mots ». Les fonds rouges sont partis, et un mot n'est plus coupé sur deux lignes.",
    ],
    en: {
      title: "A shorter end of set",
      items: [
        "🏁 After a set, « Finish » shows right away on a phone.",
        "👀 The answers are folded under « Look at the words ». The red backgrounds are gone, and a word is no longer split over two lines.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Les calculs tiennent sur un petit téléphone",
    items: [
      "📱 Tables, additions et soustractions : les 3 réponses sont côte à côte, sous le calcul. Le pavé de chiffres tient aussi à l'écran.",
      "⬆️ Quand un calcul change de façon de jouer, l'écran remonte sur la question.",
    ],
    en: {
      title: "Sums fit on a small phone",
      items: [
        "📱 Times tables, additions and subtractions: the 3 answers sit side by side under the sum. The number pad fits on the screen too.",
        "⬆️ When a sum moves on to another way of playing, the screen goes back up to the question.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Entrer ses mots plus vite",
    items: [
      "📋 Colle une liste de mots, un par ligne ou avec des virgules : ils vont tous dans la mission, dans la famille ou dans tes mots.",
      "↵ Entrée prend le mot que tu as tapé. « ver » ne donne plus « l'hiver », et la case se vide pour le mot suivant.",
    ],
    en: {
      title: "Enter your words faster",
      items: [
        "📋 Paste a list of words, one per line or with commas: they all go into the mission, the group or your words.",
        "↵ Enter takes the word you typed. « ear » no longer gives « a bear », and the box empties for the next word.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Sans internet, avec beaucoup de missions",
    items: [
      "📴 L'appareil de l'enfant garde toutes ses missions pour jouer sans internet, même quand il en a plus de dix.",
      "🚪 Sans internet, « Sortir » ne marche plus : l'enfant perdait ses missions et ne pouvait pas revenir.",
    ],
    en: {
      title: "Offline, with many missions",
      items: [
        "📴 The child's device keeps all their missions to play offline, even when they have more than ten.",
        "🚪 « Leave » no longer works offline: the child lost their missions and could not come back.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "a ou à, et ou est, son ou sont…",
    items: [
      "🔀 Nouvelle activité « Choisir le mot » : l'enfant lit une phrase courte où il manque un mot, et choisit entre deux ou trois mots qui se disent pareil.",
      "💡 Une astuce l'aide à choisir : « Essaie avec avait ». Avec aide, elle est affichée d'office. Sinon, elle arrive après une erreur.",
      "👀 Dix groupes de mots en français, six en anglais. Dans la mission, tu peux voir toutes les phrases avant de choisir.",
    ],
    en: {
      title: "to or too, there or their…",
      items: [
        "🔀 New activity « Choose the word »: the child reads a short sentence with a missing word, and chooses between two or three words that sound the same.",
        "💡 A tip helps them choose: « Try you are ». With help, it is always shown. Otherwise, it comes after a mistake.",
        "👀 Six groups of words in English, ten in French. In the mission, you can see all the sentences before you choose.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Page de confidentialité à jour",
    items: [
      "🔒 Elle dit maintenant ce qu'un assistant IA peut lire, ce qui reste sur l'appareil de l'enfant, et combien de temps dure une sauvegarde après un effacement.",
      "🇬🇧 Elle existe aussi en anglais. Tu la trouves dans Mon compte et sur la page de connexion.",
    ],
    en: {
      title: "Privacy page up to date",
      items: [
        "🔒 It now says what an AI assistant can read, what stays on the child's device, and how long a backup lasts after you erase something.",
        "🇬🇧 It is also in English. You'll find it in My account and on the sign-in page.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Un bilan plus court",
    items: [
      "📋 La fiche de l'enfant commence par quelques lignes : ce qui progresse, ce qui bloque, et quoi faire ensuite.",
      "▾ Le détail est rangé dessous, par parties. Touche une partie pour l'ouvrir. L'impression montre tout.",
    ],
    en: {
      title: "A shorter report",
      items: [
        "📋 The child's page starts with a few lines: what is getting better, what is still hard, and what to do next.",
        "▾ The details are below, in parts. Tap a part to open it. Printing shows everything.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Ta voix pour les textes à lire",
    items: [
      "🎙 Dans une mission « Lire un texte », tu peux enregistrer ta voix, une partie à la fois. L'enfant l'entend en touchant 🔊, même sans internet.",
      "⧉ Si tu copies la mission pour un autre enfant, ta voix est gardée.",
    ],
    en: {
      title: "Your voice for reading texts",
      items: [
        "🎙 In a « Read a text » mission, you can record your voice, one part at a time. The child hears it by tapping 🔊, even without internet.",
        "⧉ If you copy the mission for another child, your voice is kept.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "La place de tes enregistrements",
    items: ["📦 Dans « Mon compte », tu vois la place que prennent tes enregistrements de voix. Un message te prévient quand il en reste peu."],
    en: {
      title: "Space used by your recordings",
      items: ["📦 In « My account », you can see how much space your voice recordings use. A message warns you when little is left."],
    },
  },
  {
    date: "2026-12-23",
    title: "Remettre une phrase en ordre",
    items: [
      "🧵 Nouvelle activité : « Remettre la phrase en ordre ». Tu écris les phrases, l'enfant range les mots avec le doigt.",
      "✂️ Tu peux coller un texte : l'app le coupe en phrases et te montre les mots comme l'enfant les verra.",
      "💡 Avec aide, la phrase est lue au début et une ampoule place le mot suivant.",
    ],
    en: {
      title: "Put a sentence in order",
      items: [
        "🧵 New activity: « Put the sentence in order ». You write the sentences, the child moves the words into place with a finger.",
        "✂️ You can paste a text: the app cuts it into sentences and shows you the words as the child will see them.",
        "💡 With help, the sentence is read out at the start and a light bulb places the next word.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Additions, soustractions et tables à trou",
    items: [
      "➕ Nouvelle activité : « Additions et soustractions ». Tu choisis les opérations, jusqu'où vont les nombres (10, 20, 50 ou 100), et avec ou sans retenue.",
      "✖️ Dans les tables, l'enfant peut chercher le nombre qui manque : « 7 × ? = 56 ».",
      "💡 Avec aide, les nombres sont dessinés en barres de 10 et en points.",
      "🌟 Une addition ou une soustraction ratée revient dans « Calculs du jour », comme les tables.",
    ],
    en: {
      title: "Additions, subtractions and missing numbers",
      items: [
        "➕ New activity: « Additions and subtractions ». You choose the operations, how far the numbers go (10, 20, 50 or 100), and with or without carrying.",
        "✖️ In times tables, the child can look for the missing number: « 7 × ? = 56 ».",
        "💡 With help, the numbers are drawn as bars of 10 and dots.",
        "🌟 A missed addition or subtraction comes back in « Today's sums », like the tables.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Une date « à faire pour »",
    items: [
      "📅 Tu peux donner une date à une mission, dans les derniers réglages. Elle est facultative.",
      "👉 L'enfant voit « Pour demain » ou « Pour jeudi » sur la mission. La plus urgente passe en premier.",
      "Si la date est passée, l'enfant lit « Dès que tu peux », sans autre rappel.",
    ],
    en: {
      title: "A due date for missions",
      items: [
        "📅 You can give a mission a date, in the last settings. It's optional.",
        "👉 The child sees « For tomorrow » or « For Thursday » on the mission. The most urgent one comes first.",
        "If the date has passed, the child reads « As soon as you can », with no other reminder.",
      ],
    },
  },
  {
    date: "2026-12-23",
    title: "Écrire le mot au clavier",
    items: [
      "✍️ Nouvelle activité : « Écrire le mot ». L'enfant écoute le mot, puis l'écrit seul, sans tuiles et sans modèle.",
      "⌨️ Le clavier est à l'écran, avec les accents. Il ne propose pas de mots et ne corrige rien tout seul. Sur un ordinateur, le vrai clavier marche aussi.",
      "💡 Au niveau « Avec aide », l'enfant voit un trait par lettre, et l'ampoule écrit la lettre suivante.",
      "📚 Dans un parcours, tu peux la mettre en dernière étape : l'enfant reconnaît le mot, le complète, puis l'écrit.",
    ],
    en: {
      title: "Write the word on a keyboard",
      items: [
        "✍️ New activity: « Write the word ». The child hears the word, then writes it alone, with no tiles and no model.",
        "⌨️ The keyboard is on the screen, with accents. It suggests no words and corrects nothing by itself. On a computer, the real keyboard works too.",
        "💡 At the « With help » level, the child sees one dash per letter, and the light bulb writes the next letter.",
        "📚 In a path, you can make it the last step: the child recognises the word, completes it, then writes it.",
      ],
    },
  },
  {
    date: "2026-12-21",
    title: "Les calculs ratés reviennent aussi",
    items: [
      "🌟 Un calcul raté dans une mission de tables revient le lendemain, dans une mission à part : « Calculs du jour ». Les mots gardent leur « Mission du jour ».",
      "📊 Dans la fiche de l'enfant, les mots et les calculs sont comptés séparément. Les mots trouvés avec l'ampoule sont aussi comptés à part.",
      "🔎 Une lettre oubliée ou en trop (« le cha », « balon ») apparaît maintenant dans les types d'erreurs.",
      "📖 Un enfant qui quitte une lecture en route peut reprendre à la même page.",
      "📒 L'album d'autocollants reste quand tu remets les stats à zéro.",
      "⬇ Dans Mon compte, « Télécharger mes données » contient aussi les textes à lire, les réglages des missions, les révisions et La Récré. Tes voix se téléchargent avec un deuxième bouton.",
      "📱 Sur téléphone, le bouton Valider se voit sans faire défiler l'écran pour la plupart des mots. La Route en 3D marche aussi sans internet.",
    ],
    en: {
      title: "Missed sums come back too",
      items: [
        "🌟 A sum missed in a times table mission comes back the next day, in a mission of its own: « Today's sums ». Words keep « Today's mission ».",
        "📊 In the child's page, words and sums are counted separately. Words found with the light bulb are counted on their own too.",
        "🔎 A missing or extra letter (« le cha », « balon ») now shows in the types of mistakes.",
        "📖 A child who leaves a text partway can carry on from the same page.",
        "📒 The sticker album stays when you reset the stats.",
        "⬇ In My account, « Download my data » now also has the texts to read, mission settings, reviews and Playtime. A second button downloads your recordings.",
        "📱 On a phone, the Check button shows without scrolling for most words. The 3D Road also works offline.",
      ],
    },
  },
  {
    date: "2026-12-21",
    title: "La Route passe en 3D",
    items: [
      "🏎️ La Route des calculs et 🚗 La Route des lettres sont maintenant en 3D : la voiture, les arbres et les portiques ont du volume, avec des ombres et de la brume au loin.",
      "Les règles sont les mêmes : l'enfant passe sous le bon portique, et il n'y a toujours ni score ni chrono. Le jeu garde sa police, ses couleurs b/d/p/q et son mode calme.",
      "Si l'appareil ne sait pas afficher la 3D, la route est dessinée comme avant.",
    ],
    en: {
      title: "The Road goes 3D",
      items: [
        "🏎️ The Sum Road and 🚗 The Letter Road are now in 3D: the car, the trees and the gates have volume, with shadows and haze in the distance.",
        "The rules are the same: the child drives under the right gate, and there is still no score and no timer. The game keeps the child's font, b/d/p/q colours and calm mode.",
        "If the device can't display 3D, the road is drawn as before.",
      ],
    },
  },
  {
    date: "2026-12-19",
    title: "L'assistant IA se branche aussi dans claude.ai",
    items: [
      "Dans claude.ai, ajoute un connecteur personnalisé avec l'adresse du serveur MCP (elle est dans Mon compte, carte « 🤖 Assistant IA »), puis connecte-toi.",
      "L'app ouvre une page « Autoriser un assistant IA » : tu acceptes avec ton mot de passe, ou tu refuses. L'accès apparaît ensuite dans Mon compte, où tu peux le retirer.",
      "Changer ton mot de passe retire aussi les accès des assistants IA.",
    ],
    en: {
      title: "The AI assistant also connects in claude.ai",
      items: [
        "In claude.ai, add a custom connector with the MCP server address (it's in My account, « 🤖 AI assistant » card), then connect.",
        "The app opens an « Authorize an AI assistant » page: you accept with your password, or decline. The access then shows in My account, where you can remove it.",
        "Changing your password also removes the AI assistants' access.",
      ],
    },
  },
  {
    date: "2026-12-19",
    title: "Un assistant IA pour préparer les missions",
    items: [
      "Dans Mon compte, « 🤖 Assistant IA » crée un accès pour Claude ou un autre assistant compatible MCP. Il suffit de lui demander, par exemple : « Prépare pour Léo une mission avec les mots de la dictée de vendredi » ou « Comment s'en sort Léo ce mois-ci ? ».",
      "L'assistant crée les missions, ajoute et tague les mots, règle les fiches des enfants et lit leurs stats et leur historique.",
      "Il n'a pas accès à ton mot de passe, à tes passkeys ni aux voix enregistrées. Chaque accès se retire d'un clic.",
    ],
    en: {
      title: "An AI assistant to prepare missions",
      items: [
        "In My account, « 🤖 AI assistant » creates an access for Claude or another MCP assistant. Just ask it, for example: « Prepare a mission for Leo with Friday's spelling words » or « How is Leo doing this month? ».",
        "The assistant creates missions, adds and tags words, adjusts the children's settings and reads their stats and history.",
        "It has no access to your password, your passkeys or the recorded voices. Each access can be removed in one click.",
      ],
    },
  },
  {
    date: "2026-12-17",
    title: "Jouer sans internet",
    items: [
      "Chaque fois que l'enfant ouvre l'app avec internet, ses missions, la mission du jour et La Récré restent sur l'appareil. Sans réseau (en voiture, chez les grands-parents), l'enfant y joue comme d'habitude.",
      "Ses résultats et son ressenti partent tout seuls au retour d'internet, datés du jour de la partie. Dans l'historique, ces parties portent « 📴 Sans internet ».",
      "La page de l'enfant dit quand son appareil a pris ses missions pour la dernière fois. Une nouvelle mission demande toujours internet.",
      "Sur iPhone ou iPad, ajoute l'app à l'écran d'accueil (Partager, puis « Sur l'écran d'accueil ») : sinon Safari peut effacer les missions gardées après 7 jours sans ouverture.",
    ],
    en: {
      title: "Play without internet",
      items: [
        "Each time the child opens the app with internet, their missions, Today's mission and Playtime stay on the device. Without a network (in the car, at the grandparents'), the child plays as usual.",
        "Their results and feelings are sent by themselves when the internet is back, dated when they played. In the history, these games show « 📴 Offline ».",
        "The child's page shows when their device last updated its missions. A new mission still needs the internet.",
        "On iPhone or iPad, add the app to the Home Screen (Share, then « Add to Home Screen »): otherwise Safari may erase the saved missions after 7 days without opening it.",
      ],
    },
  },
  {
    date: "2026-12-17",
    title: "Le scan d'une page lit mieux",
    items: [
      "Avant de lire la photo, l'app efface les ombres et règle le contraste. Une page prise de travers est remise droite.",
      "Les taches lues comme des lettres sont retirées, et les apostrophes sont corrigées.",
      "Les retours à la ligne sont gardés : un poème garde ses vers, aussi pendant la lecture de l'enfant.",
    ],
    en: {
      title: "Page scans read better",
      items: [
        "Before reading the photo, the app evens out shadows and contrast. A page taken sideways is turned upright.",
        "Specks read as letters are removed, and apostrophes are fixed.",
        "Line breaks are kept: a poem keeps its lines, also while the child reads.",
      ],
    },
  },
  {
    date: "2026-12-17",
    title: "Nouvelle mission : lire un texte",
    items: [
      "Dans « Nouvelle mission », l'activité « 📖 Lire un texte » est rangée sous « Lecture ». Colle un texte, ou prends la page en photo : l'app la lit et écrit le texte. La photo reste sur ton appareil. Relis le texte ensuite.",
      "Tu choisis la mise en forme : police, taille, espace entre les lignes et entre les mots, syllabes en couleur, b d p q en couleur, sons en blocs, une ligne sur deux en couleur. Le texte peut s'afficher en entier, par paragraphe ou phrase par phrase. Un aperçu montre ce que l'enfant verra.",
      "L'enfant touche un mot pour l'entendre, ou 🔊 pour écouter la page. Il peut encore changer la police et les couleurs avec ⚙️.",
      "Pas de score : l'historique garde les mots que l'enfant a voulu entendre.",
    ],
    en: {
      title: "New mission: read a text",
      items: [
        "In \"New mission\", the \"📖 Read a text\" activity sits under \"Reading\". Paste a text, or take a photo of the page: the app reads it and types the text. The photo stays on your device. Check the text afterwards.",
        "You choose the layout: font, size, space between lines and between words, colored syllables, b d p q in color, sound blocks, every other line in color. The text can be shown all at once, one paragraph at a time or one sentence at a time. A preview shows what the child will see.",
        "The child touches a word to hear it, or 🔊 to listen to the page. They can still change the font and colors with ⚙️.",
        "No score: the history keeps the words the child asked to hear.",
      ],
    },
  },
  {
    date: "2026-12-16",
    title: "Ajouter un enfant et créer une mission, pas à pas",
    items: [
      "« Ajouter un enfant » se fait en quatre pages : le prénom et l'avatar, le confort de lecture, l'accès sur son appareil, puis une première mission à préparer. Seul le prénom est obligatoire.",
      "« Nouvelle mission » pose une question par page : pour quel enfant, quelle activité, quels mots ou quels calculs, puis les réglages.",
      "Les enfants s'affichent en cartes avec leur avatar. Avec un seul enfant, cette page n'apparaît pas.",
      "Le fil des étapes en haut permet de revenir en arrière. Pour modifier une mission, l'assistant s'ouvre sur son contenu, et « Enregistrer » marche depuis chaque page.",
    ],
    en: {
      title: "Add a child and create a mission, step by step",
      items: [
        "\"Add a child\" now takes four pages: name and avatar, reading comfort, access on their device, then a first mission to prepare. Only the name is required.",
        "\"New mission\" asks one question per page: which child, which activity, which words or sums, then the settings.",
        "Children show up as cards with their avatar. With only one child, that page is skipped.",
        "The steps at the top let you go back. To edit a mission, the assistant opens on its content, and \"Save\" works from every page.",
      ],
    },
  },
  {
    date: "2026-12-14",
    title: "Connexion adulte plus sûre",
    items: [
      "Un appareil où tu t'es déjà connecté est reconnu pendant un an. Si quelqu'un tape de faux mots de passe avec ton e-mail, il ne peut plus te bloquer sur cet appareil.",
      "Sur un nouvel appareil, la connexion est bloquée un quart d'heure après 10 erreurs. Le code de secours et les passkeys marchent toujours.",
      "Quand tu changes de mot de passe ou que tu utilises le code de secours, les autres appareils ne sont plus reconnus.",
      "Une passkey demande maintenant ton empreinte, ton visage ou ton code à chaque fois. Rien ne change sur un téléphone ou un ordinateur. Une clé USB sans code PIN n'est plus acceptée.",
    ],
    en: {
      title: "Safer adult sign-in",
      items: [
        "A device where you have already signed in is recognized for a year. If someone types wrong passwords with your email, they can no longer lock you out on that device.",
        "On a new device, sign-in is blocked for 15 minutes after 10 mistakes. The recovery code and passkeys still work.",
        "When you change your password or use the recovery code, your other devices are no longer recognized.",
        "A passkey now asks for your fingerprint, face or code every time. Nothing changes on a phone or a computer. A USB key without a PIN is no longer accepted.",
      ],
    },
  },
  {
    date: "2026-12-14",
    title: "Accès enfant : un nouveau lien",
    items: [
      "Le lien et le QR code d'un enfant portent maintenant un code de famille, en plus de son code. Un code deviné au hasard ne suffit plus pour entrer.",
      "Les appareils déjà connectés le restent, rien à faire pour eux.",
      "Les anciens liens ne marchent plus. Pour connecter un nouvel appareil, ouvre le nouveau lien ou scanne le nouveau QR code, dans la fiche de l'enfant, bouton Accès enfant.",
      "Sans le lien, on tape une fois le code de famille sur l'appareil. Ensuite l'enfant touche ses images ou tape son code, comme avant.",
    ],
    en: {
      title: "Child access: a new link",
      items: [
        "A child's link and QR code now carry a family code as well as the child's code. A code guessed at random is no longer enough to get in.",
        "Devices that are already signed in stay signed in, with nothing to do.",
        "Old links no longer work. To sign in on a new device, open the new link or scan the new QR code, in the child's profile, Child access button.",
        "Without the link, you type the family code once on the device. After that the child taps their pictures or types their code, as before.",
      ],
    },
  },
  {
    date: "2026-12-12",
    title: "Sons en blocs",
    items: [
      "Un nouveau réglage de lecture, Sons en blocs, relie d'un arc les lettres qui font un seul son : « ch », « ou », « eau ».",
      "Quand la mission travaille un son (par exemple les mots du son « ou »), ce son a un arc orange dans tous les mots.",
      "Au niveau Avec aide, l'enfant pose « ou » ou « eau » d'un seul bloc. Aux autres niveaux, l'arc apparaît une fois le mot trouvé, pour ne pas donner la réponse.",
      "Le réglage est éteint au départ. L'adulte l'allume dans la fiche de l'enfant, et l'enfant peut le changer pendant la mission avec le bouton ⚙️.",
      "Si l'app coupe mal un mot, l'adulte corrige la découpe dans ses mots avec le bouton ⌒ : il relie ou sépare deux lettres.",
    ],
    en: {
      title: "Sound blocks",
      items: [
        "A new reading setting, Sound blocks, joins letters that make one sound with an arc: \"sh\", \"ee\", \"igh\".",
        "When the mission works on a sound (for example the words with \"sh\"), that sound has an orange arc in every word.",
        "At the With help level, the child places \"sh\" or \"igh\" as one block. At the other levels, the arc appears once the word is found, so it doesn't give the answer away.",
        "The setting starts off. The adult turns it on in the child's profile, and the child can change it during the mission with the ⚙️ button.",
        "If the app splits a word wrongly, the adult fixes it in their words with the ⌒ button, joining or separating two letters.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "La Récré : deux puzzles",
    items: [
      "Deux jeux arrivent dans La Récré : 🧩 Le Puzzle des mots et 🖼️ Le Puzzle des calculs. Une image est découpée en vraies pièces de puzzle, et chaque pièce bien placée en montre un morceau.",
      "Dans le puzzle des mots, l'enfant écoute un mot et pose ses lettres dans l'ordre, une rangée par mot. Dans le puzzle des calculs, il pose chaque résultat sur son calcul (additions, soustractions ou une table).",
      "On glisse la pièce avec le doigt, ou on la touche puis on touche sa case. Une pièce posée au mauvais endroit revient dans le bac. Il n'y a ni score, ni vie, ni chrono.",
      "Chaque image finie rejoint l'album de l'enfant. Les images (la mer, un château, l'espace…) sont dessinées par l'app.",
    ],
    en: {
      title: "Playtime: two puzzles",
      items: [
        "Two games join Playtime: 🧩 The Word Puzzle and 🖼️ The Sum Puzzle. A picture is cut into real jigsaw pieces, and each piece in the right place shows part of it.",
        "In the word puzzle, the child hears a word and puts its letters in order, one row per word. In the sum puzzle, they put each answer on its sum (additions, subtractions or a times table).",
        "Children drag a piece with a finger, or touch it and then its space. A piece in the wrong place goes back to the tray. There's no score, no lives and no timer.",
        "Each finished picture goes into the child's album. The pictures (the sea, a castle, space…) are drawn by the app.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "La Récré : la route et la fusée deviennent de vrais jeux d'action",
    items: [
      "La Route et la Fusée sont maintenant dessinées en mouvement continu. On pilote la voiture sur une route avec des virages et des côtes, et on dirige la fusée dans un espace qui défile.",
      "Sur la route, l'enfant passe sous le portique de la bonne réponse. La voiture ralentit avant chaque portique pour laisser le temps de lire. Les plots et les flaques la ralentissent, et un bon portique donne un petit turbo. Le paysage change tous les 3 mots.",
      "Dans l'espace, l'enfant tire sur le rocher de la bonne réponse, qui devient une planète. Des Bloups passent en vagues et s'enfuient quand on les touche. La dernière question de chaque secteur sort d'un gros rocher.",
      "On joue avec les flèches, le doigt, les boutons à l'écran, ou en penchant le téléphone. L'enfant peut faire une pause et choisir sa vitesse : tranquille, normale ou rapide.",
      "Toujours ni score, ni vie, ni chrono : une mauvaise réponse se grise et la question revient. Le mode calme ralentit tout et coupe les secousses et les étincelles.",
    ],
    en: {
      title: "Playtime: the road and the rocket become real action games",
      items: [
        "The Road and the Rocket now move continuously. The child drives the car along a road with bends and hills, and steers the rocket through scrolling space.",
        "On the road, the child drives under the gate with the right answer. The car slows down before each gate to leave time to read. Cones and puddles slow it down, and a right gate gives a short boost. The landscape changes every 3 words.",
        "In space, the child shoots the rock with the right answer, and it becomes a planet. Bloups pass by in waves and run away when hit. The last question of each sector comes out of a big rock.",
        "Children play with the arrow keys, a finger, the on-screen buttons, or by tilting the phone. They can pause and pick a speed: easy, normal or fast.",
        "Still no score, no lives and no timer: a wrong answer greys out and the question comes back. Calm mode slows everything and turns off shaking and sparks.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "La Récré : la route et la fusée",
    items: [
      "Quatre jeux arrivent dans La Récré. Chacun travaille un seul type d'exercice : 🚗 La Route des lettres et 🚀 La Fusée des mots pour les mots, 🏎️ La Route des calculs et 🛸 La Fusée des calculs pour le calcul.",
      "Sur la route, l'enfant conduit une voiture vers la bonne lettre du mot entendu, ou vers le bon résultat. Au bout du trajet, il reçoit une carte postale de l'endroit où il arrive.",
      "Dans la fusée, l'enfant vise le rocher où est écrit le mot entendu, ou le bon résultat. Le rocher devient une planète qui reste dans sa galaxie. Les autres rochers portent d'autres mots de sa liste, jamais un mot mal écrit.",
      "Le jeu attend l'enfant : les réponses s'arrêtent devant lui tant qu'il n'a pas choisi. Une mauvaise réponse se grise et il en choisit une autre. Il n'y a ni score, ni vie, ni chrono.",
      "Pour le calcul, l'enfant choisit les additions, les soustractions (jusqu'à 20) ou une table de multiplication.",
      "On joue en touchant la réponse, avec les boutons ◀ ▶, ou avec les flèches du clavier. En mode calme, rien ne bouge à l'écran.",
    ],
    en: {
      title: "Playtime: the road and the rocket",
      items: [
        "Four games join Playtime. Each one works on a single kind of exercise: 🚗 The Letter Road and 🚀 The Word Rocket for words, 🏎️ The Sum Road and 🛸 The Sum Rocket for maths.",
        "On the road, the child drives a car towards the right letter of the word they hear, or towards the right answer. At the end of the trip, they get a postcard from the place they reach.",
        "In the rocket, the child aims at the rock showing the word they hear, or the right answer. The rock turns into a planet that stays in their galaxy. The other rocks carry other words from their list, never a misspelt word.",
        "The game waits for the child: the answers stop in front of them until they choose. A wrong answer greys out and they pick another one. There's no score, no lives and no timer.",
        "For maths, the child picks additions, subtractions (up to 20) or a times table.",
        "Children play by touching the answer, with the ◀ ▶ buttons, or with the arrow keys. In calm mode, nothing moves on screen.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "La Récré : des jeux en accès libre",
    items: [
      "Sur son écran, l'enfant a maintenant deux espaces : « 🎯 Mes missions » et « 🛝 La Récré ». La Récré regroupe des jeux qu'il ouvre quand il veut, sans note ni chrono.",
      "Premier jeu : 🌷 Le Jardin des mots. L'enfant écoute un mot et plante ses graines-lettres dans l'ordre. Quand le mot est juste, une fleur pousse, et le jardin se garde d'une partie à l'autre.",
      "Les jeux prennent les mots des missions de l'enfant. Ils ne changent ni les révisions ni les stats des missions.",
      "Dans la fiche de l'enfant, la partie « 🛝 La Récré » liste les jeux et ce que l'enfant y a fait. Tous sont installés par défaut, et tu peux en désinstaller un puis le remettre quand tu veux.",
      "La fiche « 📖 La Récré : pourquoi et comment » explique à quoi elle sert, comment les jeux sont construits, sur quelles études ils s'appuient et ce qu'ils ne font pas.",
    ],
    en: {
      title: "Playtime: free-play games",
      items: [
        "The child's screen now has two spaces: « 🎯 My missions » and « 🛝 Playtime ». Playtime holds games the child can open whenever they like, with no marks and no timer.",
        "First game: 🌷 The Word Garden. The child listens to a word and plants its seed letters in order. When the word is right, a flower grows, and the garden is kept from one game to the next.",
        "Games use the words from the child's missions. They don't change reviews or mission stats.",
        "In the child's page, the « 🛝 Playtime » section lists the games and what the child has done in them. They're all installed by default, and you can uninstall one and put it back whenever you like.",
        "The « 📖 Playtime: why and how » sheet explains what it's for, how the games are built, which studies they rely on and what they don't do.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "Syllabes des mots anglais",
    items: [
      "Les mots anglais sont découpés avec les règles des classes anglaises : « rab-bit », « ti-ger », « ap-ple », « sand-wich ». Le « e » final muet ne fait pas de syllabe (« cake »), et le « r » reste avec sa voyelle (« far-mer »).",
      "Ce découpage sert aux syllabes en couleur et à « Assembler les syllabes ». Comme en français, il est approché : quelques mots courants (« sev-en », « el-e-phant ») sont découpés à part.",
    ],
    en: {
      title: "Syllables in English words",
      items: [
        "English words are split the way English classrooms teach it: \"rab-bit\", \"ti-ger\", \"ap-ple\", \"sand-wich\". A silent final \"e\" doesn't make a syllable (\"cake\"), and \"r\" stays with its vowel (\"far-mer\").",
        "This splitting is used for coloured syllables and \"Put the syllables together\". As in French, it's an approximation: a few common words (\"sev-en\", \"el-e-phant\") are handled one by one.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "Des mots en anglais",
    items: [
      "Chaque mot a maintenant sa langue. Dans l'onglet Mots, « 🌍 Mots en » passe des mots français aux mots anglais. Un nouveau mot prend la langue affichée.",
      "Environ 240 mots anglais sont prêts, de Reception à Year 2 : tricky words, sons (sh, ch, th, ee, oo…), lettres muettes, et des thèmes comme les animaux, les couleurs ou les jours. Les noms ont leur article « a » ou « an », affiché tout fait comme « le » et « la ».",
      "Une mission garde une seule langue. Elle prend celle de l'enfant au départ, et tu peux la changer au-dessus des mots. La Mission du jour aussi : quand des mots des deux langues sont à revoir, elle prend la langue du mot le plus fragile.",
      "Les mots anglais sont lus avec une voix anglaise. En avancé, les lettres en plus et les mots proposés dans « Le bon mot parmi 3 » suivent les erreurs fréquentes en anglais (ee / ea, ai / ay, ck / k…).",
    ],
    en: {
      title: "English words",
      items: [
        "Every word now has a language. In the Words tab, \"🌍 Words in\" switches between French and English words. A new word takes the language on screen.",
        "About 240 English words are ready, from Reception to Year 2: tricky words, sounds (sh, ch, th, ee, oo…), silent letters, and themes such as animals, colours and days. Nouns come with \"a\" or \"an\", shown ready-made like \"le\" and \"la\" in French.",
        "A mission uses only one language. It starts with the child's language, and you can change it above the words. Today's mission too: when words in both languages are due, it takes the language of the shakiest word.",
        "English words are read with an English voice. At the advanced level, the extra letters and the words offered in \"The right word out of 3\" follow common English mistakes (ee / ea, ai / ay, ck / k…).",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "Cartable Malin parle aussi anglais",
    items: [
      "L'app existe maintenant en français et en anglais. Chaque adulte choisit sa langue dans Mon compte (ou en bas de l'écran de connexion), sur chaque appareil.",
      "Chaque enfant a aussi sa langue, sur sa fiche : ses écrans, ses consignes et la voix de secours la suivent.",
      "Tes consignes enregistrées vont avec une langue : pour un enfant en anglais, enregistre-les aussi en anglais.",
          ],
    en: {
      title: "Cartable Malin now speaks English too",
      items: [
        "The app is now available in French and English. Each adult picks a language in My account (or at the bottom of the sign-in screen), on each device.",
        "Each child also has a language, set on their profile: their screens, instructions and backup voice follow it.",
        "Recorded instructions belong to one language: for a child who uses English, record them in English too.",
              ],
    },
  },
  {
    date: "2026-12-11",
    title: "Syllabes en couleur : les lettres posées gardent leur couleur",
    items: [
      "En niveau « Avec aide », une case perdait la couleur de sa syllabe dès qu'une lettre y était posée, parce que la tuile blanche la recouvrait. Maintenant, la lettre posée prend la couleur de sa syllabe.",
      "Une lettre muette reste grise, avec un contour de la couleur de sa syllabe.",
    ],
    en: {
      title: "Syllables in colour: placed letters keep their colour",
      items: [
        "At the \"With help\" level, a box lost its syllable colour as soon as a letter was placed in it, because the white tile covered it. Now the placed letter takes its syllable's colour.",
        "A silent letter stays grey, with an outline in its syllable's colour.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "Nouvelle activité : assembler les syllabes",
    items: [
      "🧱 L'enfant voit plusieurs mots à la fois, chacun avec son 🔊 et ses cases. Les syllabes de ces mots sont mélangées en dessous, et il les range pour reformer chaque mot.",
      "Tu choisis combien de mots au plus sur un écran (2 à 5, 3 par défaut). Les mots sont répartis au plus juste : 5 mots avec 3 au plus, ça fait un écran de 3 puis un de 2.",
      "Avec aide, l'ampoule place la syllabe suivante. En avancé, quelques syllabes en trop se glissent parmi les bonnes, tirées d'erreurs plausibles (son proche, lettre doublée).",
      "L'activité existe seule ou comme étape d'un parcours, par exemple entre « Le bon mot parmi 3 » et « Recomposer le mot ». Comme « Le bon mot parmi 3 », elle ne fait pas monter un mot de boîte de révision.",
    ],
    en: {
      title: "New activity: put the syllables together",
      items: [
        "🧱 The child sees several words at once, each with its own 🔊 and boxes. The syllables of these words are mixed up below, and the child puts them in order to rebuild each word.",
        "You choose the most words on one screen (2 to 5, 3 by default). Words are shared out as evenly as possible: 5 words with up to 3 gives one screen of 3, then one of 2.",
        "With help, the light bulb places the next syllable. At the advanced level, a few extra syllables sneak in among the right ones, based on likely mistakes (a similar sound, a doubled letter).",
        "The activity works on its own or as a step in a path, for example between \"The right word out of 3\" and \"Build the word\". Like \"The right word out of 3\", it doesn't move a word up a review box.",
      ],
    },
  },
  {
    date: "2026-12-11",
    title: "Tables : l'enfant passe lui-même au calcul suivant",
    items: [
      "Après une bonne réponse ou un calcul passé, la correction reste affichée. L'enfant touche « Calcul suivant » quand il a fini de lire. Avant, le calcul suivant arrivait tout seul au bout de 2 à 4 secondes.",
      "Quand un calcul enchaîne plusieurs façons de jouer, le bouton « Continuer » mène à la suivante.",
      "Le réglage « Je passe moi-même à la suite » n'apparaît plus dans ⚙️ pendant les tables, puisque l'enfant passe toujours lui-même au calcul suivant.",
    ],
    en: {
      title: "Times tables: the child moves on to the next sum",
      items: [
        "After a right answer or a skipped sum, the correction stays on screen. The child taps \"Next sum\" when they've finished reading. Before, the next sum came up on its own after 2 to 4 seconds.",
        "When a sum goes through several ways of playing, the \"Continue\" button leads to the next one.",
        "The \"I move on myself\" setting no longer shows in ⚙️ during times tables, since the child always moves on to the next sum themselves.",
      ],
    },
  },
  {
    date: "2026-12-10",
    title: "Le bon mot parmi 3 : les mots suivent les réglages de lecture",
    items: [
      "Les mots proposés prennent maintenant les réglages de l'enfant : couleurs des lettres qui se ressemblent (b, d, p, q, m, n), syllabes en couleur et taille des lettres. La police, l'espacement et les minuscules marchaient déjà.",
      "Les lettres muettes ne sont pas grisées ici : seul le bon mot en aurait, ce serait donner la réponse.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Le bon mot parmi 3 : montrer le mot avant",
    items: [
      "L'option « Montrer le mot » marche aussi pour « Le bon mot parmi 3 », en mission seule ou en étape de parcours. Sans voix enregistrée, l'enfant voit le mot avant de le retrouver parmi les propositions.",
      "Tu choisis combien de temps le mot reste affiché : par défaut, jusqu'à ce que l'enfant touche « C'est bon, je l'ai ! », sinon 3, 5 ou 10 secondes.",
      "Dans les missions qui montraient déjà le mot, il reste maintenant affiché jusqu'au bouton. Avant, il disparaissait seul au bout de 5 secondes. Pour garder un temps, modifie la mission.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Réglages de l'enfant mieux rangés",
    items: [
      "Les réglages sont rangés en quatre parties : aide à la lecture, écran, sons et voix, rythme. Le panneau ⚙️ de l'enfant suit le même ordre.",
      "« Petits sons du jeu » s'appelle maintenant « Bruitages » : un petit son quand l'enfant pose une lettre, quand c'est juste et quand c'est faux.",
      "Les repères « Ce qui l'aide » et le choix de la classe sont retirés : chaque réglage se fait directement. La mission d'essai prend des mots de CP.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Mes réglages : chaque bouton montre le choix fait",
    items: [
      "Pendant une mission « Le bon mot parmi 3 » ou de tables, un bouton de « Mes réglages » gardait son ancien aspect une fois touché, alors que le réglage s'appliquait bien. Le choix n'était pas non plus gardé pour la séance suivante. Les deux sont réparés.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Parcours : plusieurs étapes sur les mêmes mots",
    items: [
      "Nouvelle activité « 📚 Parcours en étapes » : une seule mission fait travailler la même liste de mots en plusieurs étapes. Par exemple le bon mot parmi 3, puis les lettres manquantes, puis le mot à recomposer en entier.",
      "Tu choisis de 2 à 4 étapes, et le niveau de chacune. Pour le bon mot parmi 3, le niveau fixe le nombre de mots proposés : 2 avec aide, 3 en normal, 4 en avancé. Le bouton 📚 sur une mission existante crée un parcours avec ses mots.",
      "L'enfant enchaîne les étapes dans la même séance et peut faire une pause entre deux. Il donne son ressenti à la fin du parcours.",
      "La Mission du jour devient aussi un parcours quand des mots sont encore fragiles (boîtes 1 et 2) : ces mots passent d'abord par le bon mot parmi 3 et les lettres manquantes, puis tous les mots sont à recomposer. Elle a alors 8 mots au plus.",
      "Seule la dernière étape fait avancer les révisions. Une mission « Le bon mot parmi 3 » ne fait plus monter un mot de boîte.",
    ],
  },
  {
    date: "2026-12-10",
    title: "« Ce qui l'aide » remplace les profils",
    items: [
      "Dans les réglages de l'enfant, tu coches ce que tu remarques chez lui : lire plus facilement, débuter en lecture, entendre les consignes, toucher sans effort, avancer par petites étapes, travailler au calme.",
      "Tu peux en cocher plusieurs. En décocher un remet ses réglages comme avant, sauf ceux qu'un autre repère coché demande encore.",
      "Les repères cochés restent enregistrés avec l'enfant. Les réglages des enfants déjà créés ne changent pas.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Activités rangées par type",
    items: [
      "Quand tu prépares une mission, les activités sont rangées sous deux titres : Mots et Maths.",
      "Sur la page Missions, les missions de chaque enfant sont rangées de la même façon.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Les tags deviennent des familles de mots",
    items: [
      "Ce qu'on appelait « tags » s'appelle maintenant « familles de mots » : l'onglet « Mots et familles », la partie « Mes familles de mots » et les stats « Réussite par famille de mots ». Tes mots et tes familles ne changent pas.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Fenêtres de confirmation",
    items: [
      "Avant une suppression ou un nouveau code, l'app demande confirmation dans sa propre fenêtre, et plus dans celle du navigateur. « Annuler » est choisi par défaut quand l'action ne peut pas être défaite.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Page Nouveautés, comptes créés par l'administrateur",
    items: [
      "Cette page : la liste des changements de Cartable Malin, la plus récente en haut.",
      "L'administrateur peut maintenant te créer un compte avec un mot de passe provisoire. À ta première connexion, tu choisis ton mot de passe et tu reçois ton code de secours.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Accessibilité et démarrage",
    items: [
      "Mode calme : plus aucune animation à l'écran.",
      "Les groupes d'objets des tables se jouent aussi au clavier.",
      "En ajoutant un enfant, tu peux choisir tout de suite sa classe et ce qui l'aide.",
      "Une mission d'essai de 6 mots, à la classe de l'enfant, se crée en un clic.",
      "Un QR code permet d'ouvrir l'accès de l'enfant sur une tablette en le scannant.",
      "Au tout premier mot, une main montre à l'enfant comment poser les lettres.",
      "Les codes enfant en images passent à 5 images, pour être plus sûrs. Les anciens codes reçoivent une 5e image.",
      "Révisions : un mot prévu pour le lendemain ne revient plus un jour trop tard quand on joue entre minuit et 2 h.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Tables de multiplication",
    items: [
      "Deux nouvelles façons de jouer : écrire la réponse, et construire des groupes en glissant des objets.",
      "« Passer ce calcul » et « Refaire les calculs ratés » en fin de mission.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Ma voix pour les consignes",
    items: [
      "Tu peux enregistrer les consignes et les encouragements avec ta voix (Mon compte). Sur iPhone, ils sont entendus même en mode silencieux.",
      "L'ampoule donne un indice tout de suite, puis l'enfant pose une lettre avant d'en avoir un autre.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Réglages de l'enfant",
    items: [
      "Le bouton ⚙️ « Mes réglages » regroupe la lecture et les aides, chez l'enfant comme dans le QG.",
      "Des réglages de départ en un clic, avec la liste de ce qu'ils changent.",
      "Nouveaux réglages : consignes lues à voix haute, rythme « je passe moi-même », mode calme, minuscules, séries courtes de 5 mots.",
      "Le code de l'enfant peut être une suite d'images, sans rien à lire.",
      "Fin de mission : l'enfant choisit un visage pour dire comment ça s'est passé.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Accessibilité",
    items: [
      "Jouer au clavier et avec un lecteur d'écran.",
      "Zoom permis, meilleurs contrastes, tuiles plus grandes, focus toujours visible.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Sécurité et confidentialité",
    items: [
      "Connexion par passkey (empreinte, visage ou code de l'appareil).",
      "Code de secours pour retrouver ton compte, export de tes données et suppression du compte.",
      "Les polices sont servies par Cartable Malin : plus rien ne passe par Google.",
      "Changer ton mot de passe déconnecte tes autres appareils.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Mieux apprendre",
    items: [
      "Mission du jour : les mots à revoir reviennent au bon moment (boîtes de révision).",
      "Nouveaux types de mission : lettres manquantes, le bon mot parmi 3, tables de multiplication.",
      "Un autocollant par jour où l'enfant joue.",
      "Stats : types d'erreurs, réussite par tag et semaine par semaine.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Les débuts",
    items: [
      "Le QG : enfants, plus de 400 mots avec leur article et leurs tags, missions.",
      "Recomposer le mot avec des tuiles, lettres muettes grisées, gros bouton Valider.",
      "Ta voix enregistrée pour chaque mot, la voix de l'appareil en secours.",
      "Confort de lecture réglable par l'enfant pendant la mission.",
      "Stats par enfant, historique et remise à zéro.",
    ],
  },
];

const SEEN_KEY = "cm-news-seen";
const latest = () => CHANGELOG.length + ":" + CHANGELOG[0].date;

/** Point sur le lien « Nouveautés » tant que la dernière n'a pas été vue sur cet appareil. */
export function markNewsLink() {
  let seen = null;
  try { seen = localStorage.getItem(SEEN_KEY); } catch (_) { /* navigation privée */ }
  $("news-link").classList.toggle("unseen", seen !== latest());
}

export function renderNews() {
  try { localStorage.setItem(SEEN_KEY, latest()); } catch (_) { /* navigation privée */ }
  markNewsLink();
  const fmt = (d) => new Date(d + "T12:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  // Les anciennes nouveautés n'existent qu'en français : elles gardent leur langue (attribut lang pour la lecture d'écran).
  const entry = (c) => (getLang() !== "fr" && c[getLang()]) ? { ...c, ...c[getLang()], lang: getLang() } : { ...c, lang: "fr" };
  $("news-body").replaceChildren(el("div", { className: "card" },
    el("h2", { textContent: t("🆕 Nouveautés") }),
    el("p", { className: "hint", textContent: t("Ce qui a changé dans Cartable Malin, du plus récent au plus ancien.") }),
    getLang() !== "fr" ? el("p", { className: "hint", textContent: t("Les nouveautés plus anciennes sont en français.") }) : null,
    el("ol", { className: "changelog" }, ...CHANGELOG.map(entry).map((c) => el("li", { className: "changelog-entry", lang: c.lang },
      el("h3", {}, el("time", { dateTime: c.date, textContent: fmt(c.date) }), " · " + c.title),
      el("ul", {}, ...c.items.map((item) => el("li", { textContent: item }))))))));
}
