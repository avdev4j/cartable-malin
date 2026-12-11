/* La Récré : la liste des applis livrées avec Cartable Malin.
   Pour ajouter une appli : créer son dossier (public/apps/mon-appli/app.js, sur le modèle de public/apps/modele/),
   puis l'importer ici. Le guide les voit toutes dans la fiche de l'enfant, installées par défaut.
   Voir la partie « Créer une appli pour La Récré » du README. */
import * as jardin from "./jardin/app.js";
import * as courseMots from "./course-mots/app.js";
import * as courseCalcul from "./course-calcul/app.js";
import * as fuseeMots from "./fusee-mots/app.js";
import * as fuseeCalcul from "./fusee-calcul/app.js";
import * as puzzleMots from "./puzzle-mots/app.js";
import * as puzzleCalcul from "./puzzle-calcul/app.js";

export const APPS = [jardin, courseMots, fuseeMots, puzzleMots, courseCalcul, fuseeCalcul, puzzleCalcul];
