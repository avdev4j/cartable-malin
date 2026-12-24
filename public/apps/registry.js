/* Playtime: the list of apps shipped with Cartable Malin.
   To add an app: create its folder (public/apps/my-app/app.js, based on public/apps/sample/),
   then import it here. The guide sees them all in the child's page, installed by default.
   See "Making an app for Playtime" in the README. */
import * as jardin from "./jardin/app.js";
import * as courseMots from "./course-mots/app.js";
import * as courseCalcul from "./course-calcul/app.js";
import * as fuseeMots from "./fusee-mots/app.js";
import * as fuseeCalcul from "./fusee-calcul/app.js";
import * as puzzleMots from "./puzzle-mots/app.js";
import * as puzzleCalcul from "./puzzle-calcul/app.js";

export const APPS = [jardin, courseMots, fuseeMots, puzzleMots, courseCalcul, fuseeCalcul, puzzleCalcul];
