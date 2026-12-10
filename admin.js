'use strict';
/* Espace privé : ajoute, modifie et supprime des couteaux en écrivant dans le dépôt GitHub.
   Le jeton d'accès reste dans ce navigateur et n'est envoyé qu'à api.github.com. */
(() => {
  const $ = (sel, racine = document) => racine.querySelector(sel);

  const FICHIER_COUTEAUX = 'data/knives.json';
  const FICHIER_SITE = 'data/site.json';
  const CLE_STOCKAGE = 'thallions-connexion';
  const MAX_PHOTOS = 3;
  const LIEN_OK = /^https:\/\/[^\s"'<>]+$/;
  const LIBELLES = { disponible: 'Disponible', commande: 'Sur commande' };
  const statutDe = (c) => (LIBELLES[c && c.statut] ? c.statut : 'disponible');

  let cfg = null;
  let couteaux = [];
  let site = {};
  let enEdition = null;
  let lot = []; // photos de la fiche en cours, dans l'ordre : { chemin } (déjà en ligne) ou { file, url } (à envoyer)
  let aRetirer = [];
  let bruts = {};

  /* ---------- Utilitaires ---------- */

  function el(tag, props, ...enfants) {
    const n = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else n.setAttribute(k, v);
      }
    }
    for (const e of enfants) if (e != null) n.append(e);
    return n;
  }

  function dire(noeud, texte, erreur = false) {
    noeud.textContent = texte;
    noeud.classList.toggle('erreur', erreur);
  }

  function octetsVersBase64(octets) {
    let s = '';
    const pas = 0x8000;
    for (let i = 0; i < octets.length; i += pas) s += String.fromCharCode.apply(null, octets.subarray(i, i + pas));
    return btoa(s);
  }
  const texteVersBase64 = (t) => octetsVersBase64(new TextEncoder().encode(t));
  function base64VersTexte(b64) {
    const bin = atob(b64.replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }

  function slug(t) {
    return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'couteau';
  }

  function prixTexte(p) {
    return typeof p === 'number' && p > 0 ? `${p.toLocaleString('fr-FR')} €` : '';
  }

  /* ---------- API GitHub ---------- */

  async function gh(methode, chemin, corps) {
    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/${chemin}`;
    const entetes = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (corps) entetes['Content-Type'] = 'application/json';
    let r;
    try {
      r = await fetch(url, { method: methode, cache: 'no-store', headers: entetes, body: corps ? JSON.stringify(corps) : undefined });
    } catch (e) {
      throw Object.assign(new Error('Connexion impossible. Vérifiez votre accès Internet.'), { status: 0 });
    }
    if (!r.ok) {
      let detail = '';
      try { detail = (await r.json()).message || ''; } catch (e) { /* sans détail */ }
      let texte = `Erreur GitHub (${r.status}). ${detail}`;
      if (r.status === 401) texte = 'Jeton refusé ou expiré. Créez-en un nouveau et reconnectez-vous.';
      if (r.status === 403 || r.status === 404) texte = 'Accès refusé ou dépôt introuvable. Vérifiez le compte, le nom du dépôt et les droits du jeton (Contents : lecture et écriture).';
      throw Object.assign(new Error(texte), { status: r.status });
    }
    return r.status === 204 ? null : r.json();
  }

  async function lire(chemin) {
    try {
      const f = await gh('GET', `contents/${chemin}?ref=${encodeURIComponent(cfg.branch)}`);
      return { sha: f.sha, texte: base64VersTexte(f.content) };
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  async function ecrire(chemin, base64, message, sha) {
    const corps = { message, content: base64, branch: cfg.branch };
    if (sha) corps.sha = sha;
    return gh('PUT', `contents/${chemin}`, corps);
  }

  async function supprimerFichier(chemin) {
    const f = await gh('GET', `contents/${chemin}?ref=${encodeURIComponent(cfg.branch)}`);
    await gh('DELETE', `contents/${chemin}`, { message: `Suppression de ${chemin}`, sha: f.sha, branch: cfg.branch });
  }

  /* Relit toujours la dernière version du fichier avant d'y écrire, pour ne rien écraser. */
  async function modifierJSON(chemin, defaut, mutateur, message) {
    for (let essai = 0; essai < 3; essai++) {
      const f = await lire(chemin);
      const donnees = f ? JSON.parse(f.texte) : defaut;
      const resultat = mutateur(donnees);
      try {
        await ecrire(chemin, texteVersBase64(JSON.stringify(resultat, null, 2) + '\n'), message, f && f.sha);
        return resultat;
      } catch (e) {
        if (essai === 2 || (e.status !== 409 && e.status !== 422)) throw e;
      }
    }
  }

  async function preparerImage(fichier) {
    let bmp;
    try {
      bmp = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
    } catch (e) {
      throw new Error(`La photo « ${fichier.name} » n'est pas dans un format pris en charge. Utilisez un JPEG ou un PNG.`);
    }
    // Poids visé : environ 250 Ko par photo. On baisse d'abord la qualité,
    // puis, pour les photos très détaillées, la taille (1600 puis 1400 px).
    const CIBLE = 250 * 1024;
    const poids = (u) => Math.round((u.length - u.indexOf(',') - 1) * 0.75);
    let url = '';
    let ext = 'webp';
    for (const max of [1600, 1400]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * k);
      canvas.height = Math.round(bmp.height * k);
      const g = canvas.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      for (const q of [0.82, 0.76, 0.70]) {
        // WebP si le navigateur sait l'écrire, sinon JPEG
        url = canvas.toDataURL('image/webp', q);
        ext = 'webp';
        if (!url.startsWith('data:image/webp')) { url = canvas.toDataURL('image/jpeg', q + 0.02); ext = 'jpg'; }
        if (poids(url) <= CIBLE) break;
      }
      if (poids(url) <= CIBLE) break;
    }
    if (bmp.close) bmp.close();
    return { b64: url.split(',')[1], ext };
  }

  /* ---------- Compteurs de visites (GoatCounter) ---------- */

  function codeCompteur() {
    const c = site && site.compteur;
    return typeof c === 'string' && /^[a-z0-9-]{2,40}$/.test(c) ? c : '';
  }

  /* Renvoie le nombre brut compté par GoatCounter (0 si rien n'est encore compté), ou null si illisible. */
  let diagnostic = '';
  async function lireCompteur(chemin) {
    const code = codeCompteur();
    if (!code) return null;
    try {
      const r = await fetch(`https://${code}.goatcounter.com/counter/${encodeURIComponent(chemin)}.json`, { cache: 'no-store' });
      if (r.status === 404) return 0;
      if (!r.ok) { diagnostic = `GoatCounter a répondu « erreur ${r.status} ».`; return null; }
      const d = await r.json();
      return parseInt(String(d.count).replace(/\D/g, ''), 10) || 0;
    } catch (e) { diagnostic = 'Le navigateur n\'a pas pu lire GoatCounter (réglage « Allow adding visitor counts… » désactivé, ou bloqueur de publicités actif sur cette page).'; return null; }
  }

  /* Un « reset » ne peut pas effacer les chiffres de GoatCounter : on note le total au moment du reset
     (data/site.json, clé compteurBase) et on affiche la différence. */
  function affiche(chemin) {
    const brut = bruts[chemin];
    if (brut === undefined) return undefined;
    if (brut === null) return null;
    const base = Number((site.compteurBase || {})[chemin]) || 0;
    return Math.max(0, brut - base);
  }

  const nombre = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

  function texteVues(id) {
    if (!codeCompteur()) return '';
    const v = affiche('/couteau/' + id);
    if (v === undefined) return '…';
    return v === null ? 'n/d' : `${nombre(v)} ${v === 1 ? 'vue' : 'vues'}`;
  }

  async function remettreAZero(chemin, libelle) {
    if (!window.confirm(`Remettre à 0 le compteur de ${libelle} ?`)) return;
    const zone = $('#statut-global');
    dire(zone, 'Remise à zéro…');
    try {
      const brut = await lireCompteur(chemin);
      if (brut === null) throw new Error('Impossible de lire le compteur pour le moment. ' + diagnostic);
      site = await modifierJSON(FICHIER_SITE, {}, (d) => {
        d.compteurBase = (d.compteurBase && typeof d.compteurBase === 'object') ? d.compteurBase : {};
        d.compteurBase[chemin] = brut;
        return d;
      }, `Compteur remis à 0 : ${libelle}`);
      bruts[chemin] = brut;
      afficherCompteurs();
      dire(zone, 'Compteur remis à 0.');
    } catch (e) {
      dire(zone, e.message, true);
    }
  }

  function afficherCompteurs() {
    const t = affiche('/visite');
    $('#stat-total').textContent = t === undefined ? '…' : (t === null ? 'n/d' : nombre(t));
    document.querySelectorAll('.vues').forEach((n) => { n.textContent = texteVues(n.dataset.id); });
  }

  async function majCompteurs() {
    const total = $('#stat-total');
    const note = $('#stat-note');
    if (!codeCompteur()) {
      total.textContent = '–';
      note.textContent = 'Compteur non activé. Créez un compte gratuit sur goatcounter.com, puis indiquez son code dans « Textes du site ».';
      return;
    }
    note.textContent = '';
    const [t, ...autres] = await Promise.all([
      lireCompteur('/visite'),
      ...couteaux.map((c) => lireCompteur('/couteau/' + c.id)),
    ]);
    bruts['/visite'] = t;
    couteaux.forEach((c, i) => { bruts['/couteau/' + c.id] = autres[i]; });
    afficherCompteurs();
    if (t === null) {
      note.textContent = `Compteur illisible. ${diagnostic} Vérifiez le code « ${codeCompteur()} » (c'est le début de l'adresse de votre GoatCounter) et, dans GoatCounter > Settings, l'option « Allow adding visitor counts on your website ».`;
    } else {
      note.textContent = 'Visites depuis le dernier reset (ou depuis le début). Vos propres visites, faites depuis un appareil où vous vous êtes connecté ici, ne sont pas comptées. Les visiteurs qui bloquent les traceurs ne le sont pas non plus : ce sont donc des chiffres minimaux.';
    }
  }

  /* ---------- Photos de l'atelier ---------- */

  function listeAtelier() {
    return Array.isArray(site.atelierPhotos) ? site.atelierPhotos : [];
  }

  function afficherAtelier() {
    const ul = $('#atelier-liste');
    ul.replaceChildren();
    const photos = listeAtelier();
    if (!photos.length) {
      ul.append(el('li', { class: 'vide-liste', text: 'Aucune photo pour le moment.' }));
      return;
    }
    photos.forEach((p, i) => {
      const img = el('img', { src: p, alt: `Photo ${i + 1} de l'atelier` });
      img.addEventListener('error', () => { img.alt = 'En cours de publication…'; });
      const rangee = el('div', { class: 'rangee' });
      if (photos.length > 1) rangee.append(el('button', { type: 'button', class: 'poignee', text: '⠿ Glisser', title: 'Glisser pour déplacer (ou flèches du clavier)' }));
      const ret = el('button', { type: 'button', text: 'Retirer' });
      ret.addEventListener('click', () => retirerAtelier(p));
      rangee.append(ret);
      ul.append(el('li', { 'data-cle': p }, img, rangee));
    });
    activerTri(ul, (ordre) => reordonnerAtelier(ordre));
  }

  async function sauverAtelier(mutateur, message) {
    site = await modifierJSON(FICHIER_SITE, {}, (d) => { d.atelierPhotos = mutateur(Array.isArray(d.atelierPhotos) ? d.atelierPhotos : []); return d; }, message);
    afficherAtelier();
  }

  function reordonner(liste, ordre, cle) {
    const connus = ordre.filter((k) => liste.some((x) => cle(x) === k));
    const reste = liste.filter((x) => !connus.includes(cle(x)));
    return connus.map((k) => liste.find((x) => cle(x) === k)).concat(reste);
  }

  function reordonnerAtelier(ordre) {
    return action('Réorganisation', () => sauverAtelier((l) => reordonner(l, ordre, (x) => x), 'Atelier : ordre des photos'));
  }

  function reordonnerCouteaux(ordre) {
    return action('Réorganisation', () => modifierJSON(FICHIER_COUTEAUX, { couteaux: [] }, (d) => {
      d.couteaux = reordonner(d.couteaux || [], ordre, (x) => x.id);
      return d;
    }, 'Ordre des couteaux'));
  }

  /* Glisser-déposer (souris et doigt) : on attrape la poignée « ⠿ » et on déplace l'élément ;
     au clavier, la poignée réagit aux flèches. */
  function activerTri(liste, surFin) {
    const ordreActuel = () => [...liste.children].map((n) => n.dataset.cle).filter(Boolean);
    liste.querySelectorAll('.poignee').forEach((p) => {
      const item = p.closest('li');
      p.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        ev.preventDefault();
        const avant = ordreActuel().join('|');
        item.classList.add('deplace');
        liste.classList.add('en-tri');
        const bouger = (e) => {
          if (e.clientY < 70) window.scrollBy(0, -14);
          else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
          const sous = document.elementFromPoint(e.clientX, e.clientY);
          const autre = sous && sous.closest ? sous.closest('li') : null;
          if (!autre || autre === item || autre.parentNode !== liste || !autre.dataset.cle) return;
          if (item.compareDocumentPosition(autre) & Node.DOCUMENT_POSITION_FOLLOWING) autre.after(item);
          else autre.before(item);
        };
        const fin = () => {
          document.removeEventListener('pointermove', bouger);
          document.removeEventListener('pointerup', fin);
          document.removeEventListener('pointercancel', fin);
          item.classList.remove('deplace');
          liste.classList.remove('en-tri');
          const apres = ordreActuel();
          if (apres.join('|') !== avant) surFin(apres);
        };
        // Écoute sur le document : l'élément est replacé dans la liste pendant le glissement
        document.addEventListener('pointermove', bouger);
        document.addEventListener('pointerup', fin);
        document.addEventListener('pointercancel', fin);
      });
      let attente;
      p.addEventListener('keydown', (e) => {
        const sens = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
        if (!sens) return;
        e.preventDefault();
        const voisin = sens < 0 ? item.previousElementSibling : item.nextElementSibling;
        if (!voisin || !voisin.dataset.cle) return;
        if (sens < 0) voisin.before(item); else voisin.after(item);
        p.focus();
        clearTimeout(attente);
        attente = setTimeout(() => surFin(ordreActuel()), 700);
      });
    });
  }

  function retirerAtelier(chemin) {
    if (!window.confirm('Retirer cette photo de l\'atelier ?')) return;
    return action('Suppression', async () => {
      await sauverAtelier((l) => l.filter((x) => x !== chemin), 'Atelier : photo retirée');
      try { await supprimerFichier(chemin); } catch (e) { /* photo déjà absente */ }
    });
  }

  async function ajouterAtelier(fichiers) {
    const zone = $('#statut-global');
    const images = fichiers.filter((f) => f.type.startsWith('image/'));
    $('#atelier-fichiers').value = '';
    if (!images.length) return;
    const ajoutes = [];
    try {
      for (let i = 0; i < images.length; i++) {
        dire(zone, `Envoi de la photo ${i + 1} sur ${images.length}…`);
        const { b64, ext } = await preparerImage(images[i]);
        const chemin = `images/atelier/atelier-${Date.now().toString(36)}${i}.${ext}`;
        await ecrire(chemin, b64, 'Atelier : nouvelle photo');
        ajoutes.push(chemin);
      }
      await sauverAtelier((l) => ajoutes.concat(l), `Atelier : ${ajoutes.length} photo(s) ajoutée(s)`);
      dire(zone, 'Enregistré. Les photos apparaissent sur le site dans environ une minute.');
    } catch (e) {
      if (ajoutes.length) { try { await sauverAtelier((l) => ajoutes.concat(l), 'Atelier : photos ajoutées'); } catch (e2) { /* rien */ } }
      dire(zone, e.message, true);
    }
  }

  /* ---------- Personnalisation : des catégories, chacune avec plusieurs photos ---------- */

  // Ancien format : une seule photo par élément (« photo ») ; nouveau format : « photos »
  function normaliserPerso(x) {
    const photos = Array.isArray(x.photos) ? x.photos.slice() : (typeof x.photo === 'string' ? [x.photo] : []);
    const c = { id: x.id, titre: x.titre || '', photos };
    if (x.zoom === false) c.zoom = false; // option conservée à chaque enregistrement
    // Noms des photos : { chemin: nom }, seulement pour les photos encore présentes
    const noms = {};
    photos.forEach((p) => { if (x.noms && x.noms[p]) noms[p] = x.noms[p]; });
    if (Object.keys(noms).length) c.noms = noms;
    // Références privées (jamais affichées sur le site) : { chemin: réf }
    const refs = {};
    photos.forEach((p) => { if (x.refs && x.refs[p]) refs[p] = x.refs[p]; });
    if (Object.keys(refs).length) c.refs = refs;
    return c;
  }

  function listePerso() {
    return (Array.isArray(site.personnalisation) ? site.personnalisation : []).map(normaliserPerso);
  }

  function afficherPerso() {
    const ul = $('#perso-liste');
    ul.replaceChildren();
    const cats = listePerso();
    if (!cats.length) {
      ul.append(el('li', { class: 'vide-liste', text: 'Aucune catégorie pour le moment.' }));
      return;
    }
    cats.forEach((c) => {
      const titre = el('input', { type: 'text', value: c.titre, maxlength: '60', 'aria-label': 'Titre de la catégorie' });
      titre.addEventListener('change', () => renommerPerso(c.id, titre.value.trim(), titre));

      const grille = el('div', { class: 'perso-photos' });
      c.photos.forEach((chemin) => {
        const img = el('img', { src: chemin, alt: c.titre });
        img.addEventListener('error', () => { img.alt = 'En cours de publication…'; });
        const ret = el('button', { type: 'button', text: 'Retirer', 'aria-label': `Retirer cette photo de « ${c.titre} »` });
        ret.addEventListener('click', () => retirerPhotoPerso(c, chemin));
        const nom = el('input', { type: 'text', value: (c.noms && c.noms[chemin]) || '', maxlength: '60', placeholder: 'Nom de la photo', 'aria-label': 'Nom de la photo' });
        nom.addEventListener('change', () => nommerPhotoPerso(c.id, chemin, nom.value.trim(), 'noms'));
        const ref = el('input', { type: 'text', value: (c.refs && c.refs[chemin]) || '', maxlength: '60', placeholder: 'Référence', 'aria-label': 'Référence (privée, non affichée sur le site)', title: 'Privée : non affichée sur le site' });
        ref.addEventListener('change', () => nommerPhotoPerso(c.id, chemin, ref.value.trim(), 'refs'));
        grille.append(el('div', { class: 'perso-photo' }, img, nom, ref, ret));
      });
      if (!c.photos.length) grille.append(el('p', { class: 'aide', text: 'Aucune photo dans cette catégorie.' }));

      const champ = el('input', { type: 'file', accept: 'image/*', multiple: 'multiple' });
      champ.addEventListener('change', () => ajouterPhotosPerso(c.id, c.titre, [...champ.files], champ));
      const ajout = el('label', { class: 'fichier perso-ajout' }, el('span', { text: 'Ajouter des photos à cette catégorie' }), champ);

      const rangee = el('div', { class: 'rangee' });
      if (cats.length > 1) rangee.append(el('button', { type: 'button', class: 'poignee', text: '⠿ Glisser', title: 'Glisser pour déplacer (ou flèches du clavier)' }));
      const retCat = el('button', { type: 'button', text: 'Retirer la catégorie' });
      retCat.addEventListener('click', () => retirerPerso(c));
      rangee.append(retCat);

      ul.append(el('li', { 'data-cle': c.id }, el('label', { class: 'perso-titre-champ' }, el('span', { text: 'Titre' }), titre), grille, ajout, rangee));
    });
    activerTri(ul, (ordre) => reordonnerPerso(ordre));
  }

  async function sauverPerso(mutateur, message) {
    site = await modifierJSON(FICHIER_SITE, {}, (d) => {
      const brut = Array.isArray(d.personnalisation) ? d.personnalisation : [];
      d.personnalisation = mutateur(brut.map(normaliserPerso));
      return d;
    }, message);
    afficherPerso();
  }

  // Les noms sont enregistrés l'un après l'autre, sans redessiner la liste (on garde le curseur)
  let fileNoms = Promise.resolve();
  function nommerPhotoPerso(id, chemin, nom, cle) {
    const zone = $('#statut-global');
    dire(zone, 'Enregistrement…');
    fileNoms = fileNoms.then(async () => {
      site = await modifierJSON(FICHIER_SITE, {}, (d) => {
        const brut = Array.isArray(d.personnalisation) ? d.personnalisation : [];
        d.personnalisation = brut.map(normaliserPerso).map((x) => (x.id === id
          ? normaliserPerso(Object.assign({}, x, { [cle]: Object.assign({}, x[cle], { [chemin]: nom }) }))
          : x));
        return d;
      }, 'Personnalisation : nom d\'une photo');
      dire(zone, cle === 'refs' ? 'Référence enregistrée.' : 'Nom enregistré. Le site se met à jour dans environ une minute.');
    }).catch((e) => dire(zone, e.message, true));
  }

  async function renommerPerso(id, titre, champ) {
    const zone = $('#statut-global');
    if (!titre) { dire(zone, 'Le titre ne peut pas être vide.', true); const x = listePerso().find((k) => k.id === id); if (x) champ.value = x.titre; return; }
    dire(zone, 'Enregistrement du titre…');
    try {
      await sauverPerso((l) => l.map((x) => (x.id === id ? Object.assign({}, x, { titre }) : x)), 'Personnalisation : titre modifié');
      dire(zone, 'Enregistré. Le site se met à jour dans environ une minute.');
    } catch (e) { dire(zone, e.message, true); }
  }

  function reordonnerPerso(ordre) {
    return action('Réorganisation', () => sauverPerso((l) => reordonner(l, ordre, (x) => x.id), 'Personnalisation : ordre'));
  }

  function retirerPerso(c) {
    if (!window.confirm(`Retirer la catégorie « ${c.titre || 'sans titre'} » et ses ${c.photos.length} photo(s) ?`)) return;
    return action('Suppression', async () => {
      await sauverPerso((l) => l.filter((k) => k.id !== c.id), 'Personnalisation : catégorie retirée');
      for (const chemin of c.photos) { try { await supprimerFichier(chemin); } catch (e) { /* photo déjà absente */ } }
    });
  }

  function retirerPhotoPerso(c, chemin) {
    if (!window.confirm('Retirer cette photo ?')) return;
    return action('Suppression', async () => {
      await sauverPerso((l) => l.map((x) => (x.id === c.id ? Object.assign({}, x, { photos: x.photos.filter((p) => p !== chemin) }) : x)), 'Personnalisation : photo retirée');
      try { await supprimerFichier(chemin); } catch (e) { /* photo déjà absente */ }
    });
  }

  // Envoie les photos puis les range dans la catégorie « id » (la crée si elle n'existe pas encore)
  async function envoyerPhotosPerso(id, titre, fichiers) {
    const zone = $('#statut-global');
    const images = fichiers.filter((f) => f.type.startsWith('image/'));
    if (!images.length) throw new Error('Choisissez au moins une photo (JPEG ou PNG).');
    const ajoutes = [];
    const rangerSuite = () => sauverPerso((l) => {
      if (l.some((x) => x.id === id)) return l.map((x) => (x.id === id ? Object.assign({}, x, { photos: x.photos.concat(ajoutes) }) : x));
      return l.concat({ id, titre, photos: ajoutes });
    }, `Personnalisation : « ${titre} »`);
    try {
      for (let i = 0; i < images.length; i++) {
        dire(zone, `Envoi de la photo ${i + 1} sur ${images.length}…`);
        const { b64, ext } = await preparerImage(images[i]);
        const chemin = `images/personnalisation/${slug(titre)}-${Date.now().toString(36)}${i}.${ext}`;
        await ecrire(chemin, b64, 'Personnalisation : nouvelle photo');
        ajoutes.push(chemin);
      }
    } catch (e) {
      // Les photos déjà envoyées sont tout de même rangées, pour ne rien laisser en plan
      if (ajoutes.length) { try { await rangerSuite(); } catch (e2) { /* rien */ } }
      throw e;
    }
    await rangerSuite();
  }

  async function ajouterPhotosPerso(id, titre, fichiers, champ) {
    const zone = $('#statut-global');
    try {
      await envoyerPhotosPerso(id, titre, fichiers);
      dire(zone, 'Enregistré. Les photos apparaissent sur le site dans environ une minute.');
    } catch (e) { dire(zone, e.message, true); }
    champ.value = '';
  }

  async function ajouterPerso(e) {
    e.preventDefault();
    const f = e.target;
    const zone = $('#statut-global');
    const titre = f.elements.titre.value.trim();
    const fichiers = [...f.elements.photos.files];
    if (!titre) { dire(zone, 'Indiquez un titre.', true); return; }
    // Un titre déjà utilisé ajoute simplement les photos à la catégorie existante
    const existante = listePerso().find((x) => slug(x.titre) === slug(titre));
    const id = existante ? existante.id : `${slug(titre)}-${Date.now().toString(36)}`;
    const bouton = $('#perso-ajouter');
    bouton.disabled = true;
    try {
      await envoyerPhotosPerso(id, existante ? existante.titre : titre, fichiers);
      f.reset();
      dire(zone, 'Enregistré. Le site se met à jour dans environ une minute.');
    } catch (err) {
      dire(zone, err.message, true);
    }
    bouton.disabled = false;
  }

  /* ---------- Connexion ---------- */

  function stockage() {
    return localStorage.getItem(CLE_STOCKAGE) ? localStorage : sessionStorage;
  }

  function lireConnexion() {
    try {
      const brut = localStorage.getItem(CLE_STOCKAGE) || sessionStorage.getItem(CLE_STOCKAGE);
      return brut ? JSON.parse(brut) : null;
    } catch (e) { return null; }
  }

  function oublierConnexion() {
    try { localStorage.removeItem(CLE_STOCKAGE); sessionStorage.removeItem(CLE_STOCKAGE); } catch (e) { /* rien */ }
  }

  async function seConnecter(connexion, souvenir) {
    const msg = $('#msg-connexion');
    dire(msg, 'Connexion en cours…');
    cfg = connexion;
    try {
      await rafraichir();
      site = JSON.parse((await lire(FICHIER_SITE) || { texte: '{}' }).texte);
    } catch (e) {
      cfg = null;
      dire(msg, e.message, true);
      return;
    }
    try {
      oublierConnexion();
      (souvenir ? localStorage : sessionStorage).setItem(CLE_STOCKAGE, JSON.stringify(connexion));
    } catch (e) { /* stockage indisponible : la connexion reste valable pour cette session */ }
    try { localStorage.setItem('thallions-proprio', '1'); } catch (e) { /* rien */ }
    $('#f-connexion').token.value = '';
    $('#connexion').hidden = true;
    $('#espace').hidden = false;
    $('#deco').hidden = false;
    remplirTextes();
    afficherAtelier();
    afficherPerso();
    majCompteurs();
    dire(msg, '');
  }

  /* ---------- Liste des couteaux ---------- */

  async function rafraichir() {
    const f = await lire(FICHIER_COUTEAUX);
    const donnees = f ? JSON.parse(f.texte) : { couteaux: [] };
    couteaux = Array.isArray(donnees.couteaux) ? donnees.couteaux : [];
    afficherListe();
  }

  function afficherListe() {
    const ul = $('#liste');
    ul.replaceChildren();
    if (!couteaux.length) {
      ul.append(el('li', { class: 'vide-liste', text: 'Aucun couteau pour le moment. Ajoutez le premier avec le bouton ci-dessus.' }));
      return;
    }
    couteaux.forEach((c) => {
      const photo = (c.photos || [])[0];
      const vignette = photo
        ? el('img', { class: 'mini-photo', src: photo, alt: '' })
        : el('div', { class: 'mini-photo sans', text: 'Sans photo' });
      if (photo) vignette.addEventListener('error', () => vignette.replaceWith(el('div', { class: 'mini-photo sans', text: 'En cours' })));

      const surCommande = statutDe(c) === 'commande';
      const boutons = el('div', { class: 'boutons' });
      const modifier = el('button', { type: 'button', class: 'bouton secondaire petit', text: 'Modifier' });
      const basculer = el('button', { type: 'button', class: 'bouton secondaire petit', text: surCommande ? 'Passer en disponible' : 'Passer sur commande' });
      const suppr = el('button', { type: 'button', class: 'bouton danger petit', text: 'Supprimer' });
      modifier.addEventListener('click', () => ouvrirEditeur(c));
      basculer.addEventListener('click', () => changerStatut(c, surCommande ? 'disponible' : 'commande'));
      suppr.addEventListener('click', () => supprimerCouteau(c));
      boutons.append(modifier, basculer, suppr);

      const vues = el('span', { class: 'vues', 'data-id': c.id || '', text: texteVues(c.id) });
      const raz = el('button', { type: 'button', class: 'raz', text: '↺', title: 'Remettre le compteur à 0', 'aria-label': `Remettre à 0 le compteur de ${c.nom || 'ce couteau'}` });
      raz.addEventListener('click', () => remettreAZero('/couteau/' + c.id, `« ${c.nom || 'ce couteau'} »`));
      ul.append(el('li', { 'data-cle': c.id || '' },
        couteaux.length > 1 ? el('button', { type: 'button', class: 'poignee', text: '⠿ Glisser', title: 'Glisser pour changer l\'ordre (ou flèches du clavier)' }) : null,
        el('div', { class: 'vignette-col' }, vignette, el('span', { class: 'vues-ligne' }, vues, raz)),
        el('div', null,
          el('div', { class: 'nom-ligne', text: c.nom || 'Sans nom' }),
          el('div', { class: 'meta', text: [LIBELLES[statutDe(c)], prixTexte(c.prix)].filter(Boolean).join(' · ') }),
          boutons)));
    });
    activerTri(ul, (ordre) => reordonnerCouteaux(ordre));
  }

  async function action(libelle, tache) {
    const zone = $('#statut-global');
    dire(zone, `${libelle}…`);
    try {
      await tache();
      await rafraichir();
      majCompteurs();
      dire(zone, 'Enregistré. Le site se met à jour dans environ une minute.');
    } catch (e) {
      dire(zone, e.message, true);
    }
  }

  function changerStatut(c, statut) {
    return action('Mise à jour', () => modifierJSON(FICHIER_COUTEAUX, { couteaux: [] }, (d) => {
      const x = (d.couteaux || []).find((k) => k.id === c.id);
      if (x) x.statut = statut;
      return d;
    }, `Statut de « ${c.nom} » : ${LIBELLES[statut]}`));
  }

  function supprimerCouteau(c) {
    if (!window.confirm(`Supprimer « ${c.nom} » et ses photos ? Cette action est définitive.`)) return;
    return action('Suppression', async () => {
      await modifierJSON(FICHIER_COUTEAUX, { couteaux: [] }, (d) => {
        d.couteaux = (d.couteaux || []).filter((k) => k.id !== c.id);
        return d;
      }, `Suppression de « ${c.nom} »`);
      for (const p of c.photos || []) {
        try { await supprimerFichier(p); } catch (e) { /* photo déjà absente */ }
      }
    });
  }

  /* ---------- Éditeur de fiche ---------- */

  function ouvrirEditeur(c) {
    enEdition = c || null;
    lot.forEach((n) => { if (n.url) URL.revokeObjectURL(n.url); });
    lot = c ? (c.photos || []).map((p) => ({ chemin: p })) : [];
    aRetirer = [];
    const f = $('#f-couteau');
    f.reset();
    $('#editeur-titre').textContent = c ? 'Modifier le couteau' : 'Ajouter un couteau';
    if (c) {
      f.elements.nom.value = c.nom || '';
      f.elements.prix.value = c.prix || '';
      f.elements.statut.value = statutDe(c);
      f.elements.longueur.value = c.longueur || '';
      f.elements.manche.value = c.manche || '';
      f.elements.lame.value = c.lame || '';
      f.elements.guillochage.value = c.guillochage || '';
      f.elements.finition.value = c.finition || '';
      f.elements.incrustation.value = c.incrustation || '';
      f.elements.rivet.value = c.rivet || '';
      f.elements.insertion.value = c.insertion || '';
      f.elements.separation.value = c.separation || '';
      f.elements.description.value = c.description || '';
      f.elements.lien.value = c.lienAchat || '';
    }
    dire($('#msg-editeur'), '');
    $('#enregistrer').disabled = false;
    afficherPhotos();
    $('#editeur').showModal();
  }

  function afficherPhotos() {
    const ul = $('#photos-liste');
    ul.replaceChildren();
    lot.forEach((n, i) => {
      const retirer = el('button', { type: 'button', text: 'Retirer' });
      retirer.addEventListener('click', () => {
        lot.splice(i, 1);
        if (n.url) URL.revokeObjectURL(n.url); else aRetirer.push(n.chemin);
        afficherPhotos();
      });
      const rangee = el('div', { class: 'rangee' });
      if (lot.length > 1) rangee.append(el('button', { type: 'button', class: 'poignee', text: '⠿ Glisser', title: 'Glisser pour changer l\'ordre (ou flèches du clavier)' }));
      rangee.append(retirer);
      ul.append(el('li', { 'data-cle': String(n.id || (n.id = Math.random().toString(36).slice(2))) },
        el('img', { src: n.url || n.chemin, alt: `Photo ${i + 1}` }),
        el('span', { class: 'rang', text: i === 0 ? '1 · photo principale' : String(i + 1) }),
        rangee));
    });
    activerTri(ul, (ordre) => {
      lot = ordre.map((k) => lot.find((n) => n.id === k)).filter(Boolean);
      afficherPhotos();
    });
  }

  function ajouterFichiers(liste) {
    const msg = $('#msg-editeur');
    for (const fichier of liste) {
      if (lot.length >= MAX_PHOTOS) {
        dire(msg, `${MAX_PHOTOS} photos au maximum par couteau : retirez-en une pour en ajouter une autre.`, true);
        break;
      }
      if (!fichier.type.startsWith('image/')) continue;
      lot.push({ file: fichier, url: URL.createObjectURL(fichier) });
    }
    $('#photos-fichiers').value = '';
    afficherPhotos();
  }

  async function enregistrerCouteau(e) {
    e.preventDefault();
    const f = e.target;
    const msg = $('#msg-editeur');
    const nom = f.elements.nom.value.trim();
    if (!nom) { dire(msg, 'Indiquez le nom du couteau.', true); return; }

    if (lot.length < 1) { dire(msg, 'Ajoutez au moins une photo (jusqu\'à 3).', true); return; }

    const prixBrut = parseFloat(f.elements.prix.value.replace(',', '.'));
    const lien = f.elements.lien.value.trim();
    if (lien && !LIEN_OK.test(lien)) { dire(msg, 'Le lien de paiement doit commencer par https://', true); return; }

    $('#enregistrer').disabled = true;
    const id = enEdition ? enEdition.id : `${slug(nom)}-${Date.now().toString(36)}`;
    const photos = [];
    try {
      const aEnvoyer = lot.filter((n) => n.file).length;
      let envoyees = 0;
      for (const n of lot) {
        if (!n.file) { photos.push(n.chemin); continue; }
        envoyees++;
        dire(msg, `Envoi de la photo ${envoyees} sur ${aEnvoyer}…`);
        const { b64, ext } = await preparerImage(n.file);
        const chemin = `images/couteaux/${id}-${Date.now().toString(36)}${envoyees}.${ext}`;
        await ecrire(chemin, b64, `Photo : ${nom}`);
        photos.push(chemin);
        n.chemin = chemin; n.url = null; n.file = null;
      }
      dire(msg, 'Enregistrement de la fiche…');
      const fiche = {
        id,
        nom,
        prix: prixBrut > 0 ? prixBrut : null,
        statut: f.elements.statut.value,
        longueur: f.elements.longueur.value.trim(),
        lame: f.elements.lame.value.trim(),
        manche: f.elements.manche.value.trim(),
        guillochage: f.elements.guillochage.value.trim(),
        finition: f.elements.finition.value.trim(),
        incrustation: f.elements.incrustation.value.trim(),
        rivet: f.elements.rivet.value.trim(),
        insertion: f.elements.insertion.value.trim(),
        separation: f.elements.separation.value.trim(),
        lienAchat: lien,
        description: f.elements.description.value.trim(),
        photos,
        date: (enEdition && enEdition.date) || new Date().toISOString().slice(0, 10),
      };
      await modifierJSON(FICHIER_COUTEAUX, { couteaux: [] }, (d) => {
        d.couteaux = d.couteaux || [];
        const idx = d.couteaux.findIndex((k) => k.id === id);
        if (idx >= 0) d.couteaux[idx] = fiche; else d.couteaux.unshift(fiche);
        return d;
      }, enEdition ? `Modification de « ${nom} »` : `Ajout de « ${nom} »`);
      for (const p of aRetirer) {
        try { await supprimerFichier(p); } catch (err) { /* photo déjà absente */ }
      }
      lot.forEach((n) => { if (n.url) URL.revokeObjectURL(n.url); });
      lot = [];
      $('#editeur').close();
      await rafraichir();
      majCompteurs();
      dire($('#statut-global'), 'Enregistré. Le site se met à jour dans environ une minute.');
    } catch (err) {
      dire(msg, err.message, true);
      $('#enregistrer').disabled = false;
    }
  }

  /* ---------- Textes du site ---------- */

  function remplirTextes() {
    const f = $('#f-textes');
    const m = site.mentions || {};
    f.elements.accroche.value = site.accroche || '';
    f.elements.intro.value = site.intro || '';
    f.elements.atelier.value = site.atelier || '';
    f.elements.personnalisationTexte.value = site.personnalisationTexte || '';
    f.elements.email.value = site.email || '';
    f.elements.compteur.value = site.compteur || '';
    f.elements.m_editeur.value = m.editeur || '';
    f.elements.m_statut.value = m.statut || '';
    f.elements.m_adresse.value = m.adresse || '';
    f.elements.m_siret.value = m.siret || '';
    f.elements.m_telephone.value = m.telephone || '';
  }

  function enregistrerTextes(e) {
    e.preventDefault();
    const f = e.target.elements;
    const code = f.compteur.value.trim().toLowerCase();
    if (code && !/^[a-z0-9-]{2,40}$/.test(code)) {
      dire($('#statut-global'), 'Le code GoatCounter ne peut contenir que des lettres minuscules, des chiffres et des tirets.', true);
      return;
    }
    return action('Enregistrement des textes', async () => {
      site = await modifierJSON(FICHIER_SITE, {}, (d) => Object.assign(d, {
        accroche: f.accroche.value.trim(),
        intro: f.intro.value.trim(),
        atelier: f.atelier.value.trim(),
        personnalisationTexte: f.personnalisationTexte.value.trim(),
        email: f.email.value.trim(),
        compteur: code,
        mentions: {
          editeur: f.m_editeur.value.trim(),
          statut: f.m_statut.value.trim(),
          adresse: f.m_adresse.value.trim(),
          siret: f.m_siret.value.trim(),
          telephone: f.m_telephone.value.trim(),
        },
      }), 'Mise à jour des textes du site');
    });
  }

  /* ---------- Mise en route ---------- */

  function choisirOnglet(nom) {
    ['couteaux', 'perso', 'atelier', 'textes'].forEach((n) => {
      $('#o-' + n).setAttribute('aria-selected', n === nom ? 'true' : 'false');
      $('#p-' + n).hidden = n !== nom;
    });
  }

  function demarrer() {
    $('#f-connexion').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target.elements;
      seConnecter({
        owner: f.owner.value.trim(),
        repo: f.repo.value.trim(),
        branch: f.branch.value.trim(),
        token: f.token.value.trim(),
      }, f.souvenir.checked);
    });

    $('#deco').addEventListener('click', () => { oublierConnexion(); window.location.reload(); });
    $('#o-couteaux').addEventListener('click', () => choisirOnglet('couteaux'));
    $('#o-perso').addEventListener('click', () => choisirOnglet('perso'));
    $('#o-atelier').addEventListener('click', () => choisirOnglet('atelier'));
    $('#f-perso').addEventListener('submit', ajouterPerso);
    $('#o-textes').addEventListener('click', () => choisirOnglet('textes'));
    $('#atelier-fichiers').addEventListener('change', (e) => ajouterAtelier(Array.from(e.target.files)));
    $('#ajouter').addEventListener('click', () => ouvrirEditeur(null));
    $('#raz-total').addEventListener('click', () => remettreAZero('/visite', 'le site'));
    $('#annuler').addEventListener('click', () => $('#editeur').close());
    $('#photos-fichiers').addEventListener('change', (e) => ajouterFichiers(Array.from(e.target.files)));
    $('#f-couteau').addEventListener('submit', enregistrerCouteau);
    $('#f-textes').addEventListener('submit', enregistrerTextes);

    const memo = lireConnexion();
    if (memo) {
      const f = $('#f-connexion').elements;
      f.owner.value = memo.owner;
      f.repo.value = memo.repo;
      f.branch.value = memo.branch;
      seConnecter(memo, localStorage.getItem(CLE_STOCKAGE) !== null);
    }
  }

  demarrer();
})();
