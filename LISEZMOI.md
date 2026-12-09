# Les couteaux de Thallions : guide de mise en ligne

Ce site est 100 % statique (HTML, CSS, JavaScript). Il n'a pas de serveur : GitHub l'héberge gratuitement avec GitHub Pages.

## 1. Mettre le site en ligne

1. Connectez-vous sur github.com avec le compte `thallionsknives`.
2. Cliquez sur **New repository**. Nom du dépôt : `site`. Choisissez **Public** (nécessaire pour GitHub Pages gratuit). Cochez **Add a README file**, puis **Create repository**.
3. Dans le dépôt, cliquez sur **Add file > Upload files**. Glissez-y **tout le contenu** du dossier du site (les fichiers et les dossiers `data` et `images`). Cliquez sur **Commit changes**.
4. Allez dans **Settings > Pages**. Sous **Branch**, choisissez `main` et le dossier `/ (root)`, puis **Save**.
5. Après une à deux minutes, le site est en ligne à l'adresse : `https://lescouteauxdethallions.fr/`

Votre site est relié au nom de domaine lescouteauxdethallions.fr (réglé dans **Settings > Pages > Custom domain**, avec le fichier `CNAME` du dépôt : ne le supprimez pas).

## 2. Ajouter des photos et des couteaux sans toucher au code

Votre espace privé est à l'adresse : `https://lescouteauxdethallions.fr/atelier-prive.html`
Sur le site public, **cliquez 5 fois de suite sur le « © » tout en bas** : vous y arrivez.

### Créer votre jeton d'accès (une seule fois)

Le jeton est la clé qui prouve que c'est bien vous. Sans lui, personne ne peut rien modifier, même en connaissant l'adresse de la page privée.

1. Sur GitHub : votre photo de profil > **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
2. Nom : `espace prive`. Expiration : 1 an. **Repository access** : *Only select repositories*, puis le dépôt `site`.
3. **Permissions > Repository permissions > Contents : Read and write**. Rien d'autre.
4. Cliquez sur **Generate token** et copiez-le. Il n'est affiché qu'une fois.

### Se connecter

Dans l'espace privé, saisissez le compte (`thallionsknives`), le dépôt (`site`), la branche (`main`) et collez le jeton. Cochez « Rester connecté » seulement sur votre propre appareil.

Ensuite : **Ajouter un couteau**, remplissez la fiche, glissez les photos, **Enregistrer**. Le site se met à jour au bout d'une minute environ. Vous pouvez aussi modifier les textes du site et les mentions légales dans l'onglet « Textes du site ».

Les 3 couteaux « Exemple » sont là pour voir le rendu. Supprimez-les depuis l'espace privé quand vous avez ajouté les vôtres.

## 3. Sécurité

- Le site public ne contient aucun mot de passe ni aucune clé. Personne ne peut le modifier sans votre jeton.
- Le jeton ne quitte jamais votre navigateur, sauf vers GitHub. Ne l'envoyez à personne et ne le collez dans aucun fichier du site.
- Si vous perdez un appareil ou pensez que le jeton a fuité : GitHub > Settings > Developer settings > révoquez le jeton, puis recréez-en un.
- Activez la double authentification sur votre compte GitHub (Settings > Password and authentication).
- La page privée est masquée, pas secrète : sa sécurité repose sur le jeton, pas sur le fait que l'adresse soit cachée.
- Chaque modification crée une version dans GitHub : vous pouvez toujours revenir en arrière.

## 4. Vendre en ligne plus tard

Quand vous voudrez encaisser :

1. Créez un compte **Stripe** et, pour chaque couteau, un **Payment Link** (lien de paiement). Stripe vous envoie un e-mail à chaque achat.
2. Dans l'espace privé, ouvrez la fiche du couteau et collez le lien dans « Lien de paiement ». Le bouton « Demander ce couteau » devient « Acheter ce couteau ».
3. Chaque couteau a un statut : « Disponible » ou « Sur commande » (bouton dans la liste pour passer de l'un à l'autre).

Avant de vendre : complétez les mentions légales (onglet « Textes du site ») et renseignez-vous sur les obligations d'un vendeur en ligne (statut, droit de rétractation de 14 jours, conditions générales de vente). Je ne suis pas juriste : en cas de doute, voyez un professionnel ou votre CCI.

## 5. Modifier le design

- `style.css` : couleurs et polices en haut du fichier (variables `--acier`, `--laiton`, etc.)
- `index.html` : structure et textes fixes de la page
- `script.js` : comportement de la collection et des fiches
- `data/site.json` et `data/knives.json` : le contenu (modifié par l'espace privé, évitez de les éditer à la main)

## 6. Photo de la page d'accueil

La photo à côté du titre est lue dans `images/hero.webp` (elle est déjà incluse). Pour la changer, remplacez ce fichier par une autre photo de même nom (de préférence en paysage, rapport 3:2), via Add file > Upload files dans le dossier `images` de GitHub.
Si votre nouveau fichier porte un autre nom ou un autre format (par exemple `images/finition.png`), écrivez ce chemin dans `data/site.json`, à la ligne `"imageAccueil"`.

## 7. Photos : couteaux et atelier

- Chaque couteau accepte de 1 à 3 photos (page privée > Couteaux > Ajouter ou Modifier). La première s'affiche dans la collection, la deuxième apparaît quand on passe la souris dessus, et les trois sont visibles dans la fiche.
- L'onglet « Photos de l'atelier » de la page privée permet d'ajouter autant de photos que vous voulez. Elles s'affichent sous le texte de la partie « L'atelier », et un clic les agrandit. Vous pouvez les réordonner (Avancer / Reculer) ou les retirer.

## 8. Compteur de visites (GoatCounter)

Le compteur affiche, dans la page privée, le nombre de visites du site et le nombre d'ouvertures de la fiche de chaque couteau. Il utilise GoatCounter, un service gratuit sans cookie.

1. Créez un compte sur goatcounter.com (« Sign up »). Choisissez un code (par exemple `thallions` : votre compteur sera `thallions.goatcounter.com`).
2. Dans GoatCounter, ouvrez **Settings** et cochez **Allow adding visitor counts on your website**, puis enregistrez.
3. Dans votre page privée > **Textes du site** > **Code GoatCounter**, saisissez le code (sans « .goatcounter.com ») et enregistrez.

Vos propres visites ne sont pas comptées sur les appareils où vous vous êtes connecté à la page privée. Les visiteurs qui bloquent les traceurs ne sont pas comptés non plus : les chiffres sont donc des minimums.

## 9. Retirer « Site en construction »

Dans `index.html`, supprimez la ligne `<p class="en-construction"><span>Site en construction</span></p>` (vous pouvez le faire directement sur GitHub : ouvrez `index.html`, cliquez sur le crayon, supprimez la ligne, puis « Commit changes »).

## 10. Statut, mail, personnalisation

- **Statut** : chaque couteau est soit « Disponible », soit « Sur commande » (menu dans la fiche, ou bouton dans la liste). Les filtres du site suivent ces deux statuts.
- **Prix** : laissez le champ vide, et rien ne s'affiche sur le site.
- **Mail par couteau** : chaque couteau a un lien « Écrire à propos de ce couteau » (sous la vignette et dans la fiche). Il ouvre la messagerie du visiteur avec le nom du couteau déjà dans l'objet. L'adresse est celle de « Textes du site ».
- **Personnalisation** : onglet « Personnalisation » de la page privée. Ajoutez une photo et un petit titre (« Les rivets », « Le guillochage »…) ; vous pouvez ensuite changer le titre, déplacer ou retirer. La phrase sous « La collection » et le texte de la partie Personnalisation se modifient dans « Textes du site ».
