# Cartable Malin 🎒

Application ludique d'aide aux devoirs pour les enfants dys (dyslexie, dysgraphie).

## Feature 1 : les mots

**Espace parent**
- Saisir les mots ou groupes de mots un par un (ils sont gardés dans le navigateur).
- Toucher une lettre pour la marquer **muette** : elle apparaîtra grisée pour l'enfant.
- 🔊 pour vérifier la prononciation de la synthèse vocale.
- Choisir le mode, puis **Lancer la séance**.

**Séance de l'enfant**
- 🔊 écoute le mot, 🐢 l'écoute lentement (synthèse vocale du navigateur, voix française).
- Glisser les lettres (au doigt ou à la souris) dans les cases, ou simplement toucher une lettre pour la poser dans la première case libre. Toucher une lettre posée la renvoie au plateau. Déposer une lettre sur une case occupée échange les deux lettres.
- La première lettre est toujours en majuscule ; les lettres muettes sont grisées.
- Gros bouton **Valider**.

**Modes**
1. *Correction immédiate* : les lettres fausses sont signalées en rouge, les bonnes restent en place ; l'enfant corrige et valide pour passer au mot suivant.
2. *Continu* : l'enfant enchaîne les mots ; le résultat (réponse de l'enfant + bonne réponse) s'affiche à la fin, avec **Recommencer** ou **Refaire les mots ratés**.

## Technique

Site statique sans dépendance (`public/` : HTML, CSS, JS) servi par un Worker Cloudflare (static assets).

```bash
npm install
npm run dev     # http://localhost:8787
npm run deploy  # wrangler deploy
```

### Déploiement automatique

Dans le tableau de bord Cloudflare : **Workers & Pages → Create → Import a repository**, choisir `cartable-malin`, garder la commande de déploiement `npx wrangler deploy`. Chaque push sur `main` redéploie l'app.
