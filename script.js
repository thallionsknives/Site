'use strict';
/* Les couteaux de Thallions — script du site public.
   Les couteaux viennent de data/knives.json et les textes de data/site.json :
   on les modifie depuis la page privée, pas ici. */
(() => {
  // Force le HTTPS (hors test local)
  if (location.protocol === 'http:' && !/^(localhost|127\.|\[::1\])/.test(location.hostname)) {
    location.replace('https:' + location.href.substring(location.protocol.length));
    return;
  }
  const $ = (sel, racine = document) => racine.querySelector(sel);

  const CHEMIN_OK = /^images\/[A-Za-z0-9_\-./]+$/;
  const EMAIL_OK = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
  const LIEN_OK = /^https:\/\/[^\s"'<>]+$/;
  const STATUTS = { disponible: 'Disponible', commande: 'Sur commande' };

  let site = {};
  let couteaux = [];

  /* ---------- Compteur de visites : GoatCounter, sans cookie ----------
     Le code du compteur est dans data/site.json (clé « compteur »). Sans code, rien n'est compté.
     Une visite est comptée une seule fois par session, et jamais depuis l'appareil du propriétaire
     (il est reconnu quand il s'est connecté à l'espace privé). */
  function compter(chemin, titre) {
    const code = site.compteur;
    if (typeof code !== 'string' || !/^[a-z0-9-]{2,40}$/.test(code)) return;
    try {
      if (localStorage.getItem('thallions-proprio')) return;
      const cle = 'gc:' + chemin;
      if (sessionStorage.getItem(cle)) return;
      sessionStorage.setItem(cle, '1');
    } catch (e) { /* stockage indisponible : on compte quand même */ }
    const u = `https://${code}.goatcounter.com/count?p=${encodeURIComponent(chemin)}&t=${encodeURIComponent(titre || chemin)}&rnd=${Math.random().toString(36).slice(2)}`;
    new Image().src = u;
  }

  /* ---------- Effets au défilement (sobres, coupés si « mouvement réduit ») ---------- */
  document.documentElement.classList.add('js');

  const apparition = 'IntersectionObserver' in window
    ? new IntersectionObserver((entrees) => {
        entrees.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('visible');
            apparition.unobserve(e.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
    : null;

  function surveiller(n) {
    if (apparition) apparition.observe(n); else n.classList.add('visible');
  }

  function effetsEntete() {
    const entete = $('#entete');
    const barre = $('.progres');
    let attente = false;
    const maj = () => {
      attente = false;
      const y = window.scrollY || 0;
      if (y > 48) entete.classList.add('defile'); else if (y < 16) entete.classList.remove('defile');
      const total = document.documentElement.scrollHeight - window.innerHeight;
      barre.style.transform = `scaleX(${total > 0 ? Math.min(1, y / total) : 0})`;
    };
    window.addEventListener('scroll', () => {
      if (!attente) { attente = true; requestAnimationFrame(maj); }
    }, { passive: true });
    window.addEventListener('resize', maj);
    maj();
  }

  /* Raccourcis du menu : les photos chargées pendant le défilement décalent la page.
     On recale donc la section sous l'en-tête une fois le défilement et le chargement terminés. */
  function raccourcisMenu() {
    const entete = $('#entete');
    document.querySelectorAll('a[href^="#"]').forEach((a) => {
      const id = a.getAttribute('href').slice(1);
      if (!id || id === 'haut') return;
      a.addEventListener('click', () => {
        const cible = document.getElementById(id);
        if (!cible) return;
        const ecart = () => cible.getBoundingClientRect().top - entete.offsetHeight;
        let main = false; // l'utilisateur reprend la main : on ne touche plus à rien
        const stop = () => { main = true; };
        ['wheel', 'touchstart', 'keydown'].forEach((n) => window.addEventListener(n, stop, { once: true, passive: true }));
        const recaler = () => {
          if (main) return;
          const e = ecart();
          if (Math.abs(e) > 3) window.scrollBy({ top: e, behavior: 'instant' });
        };
        [900, 1800, 3200].forEach((t) => setTimeout(recaler, t));
      });
    });
  }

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

  // Sans prix renseigné, rien n'est affiché
  function prixTexte(p) {
    if (typeof p !== 'number' || !(p > 0)) return '';
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(p);
  }

  function statutDe(c) {
    return STATUTS[c.statut] ? c.statut : 'disponible';
  }

  function sansPhoto() {
    const n = el('div', { class: 'sans-photo', 'aria-hidden': 'true' });
    n.innerHTML =
      '<svg viewBox="0 0 400 500" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#CDD3D6" stroke-width="5" stroke-linejoin="round">' +
      '<g transform="translate(200 250) rotate(-35) scale(.3) translate(-605 -74)">' +
      '<path d="M430 44 H1010 C1090 46 1150 80 1172 104 H430 Z"/>' +
      '<rect x="40" y="42" width="380" height="64" rx="32"/></g></svg>';
    return n;
  }

  function adresseContact(c) {
    const email = site.email;
    if (!EMAIL_OK.test(email || '')) return '#contact';
    const sujet = c ? `Couteau : ${c.nom}` : 'Demande de renseignements';
    let corps = 'Bonjour,\n\n';
    if (c && statutDe(c) === 'commande') {
      corps = `Bonjour,\n\nLe couteau « ${c.nom} » m'intéresse. Je souhaiterais le commander : pouvez-vous me donner les délais, le prix et les modalités de paiement et d'envoi ?\n\nMerci.`;
    } else if (c) {
      corps = `Bonjour,\n\nLe couteau « ${c.nom} » m'intéresse. Pouvez-vous me donner les modalités de paiement et d'envoi ?\n\nMerci.`;
    }
    return `mailto:${email}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
  }

  // Petite enveloppe, dessin fixe (aucune donnée du site n'y entre)
  function iconeMail() {
    const n = el('span', { class: 'icone-mail', 'aria-hidden': 'true' });
    n.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>';
    return n;
  }

  function carte(c) {
    const photos = (c.photos || []).filter((p) => CHEMIN_OK.test(p));
    const st = statutDe(c);
    const prix = prixTexte(c.prix);
    const vignette = el('figure', { class: 'vignette' });
    if (photos.length) {
      vignette.append(el('img', { src: photos[0], alt: `Couteau ${c.nom || ''} fait main`.trim(), loading: 'lazy', decoding: 'async' }));
      if (photos.length > 1) {
        vignette.append(el('img', { class: 'seconde', src: photos[1], alt: '', loading: 'lazy', decoding: 'async' }));
      }
    } else {
      vignette.append(sansPhoto());
    }
    const bouton = el(
      'button',
      { type: 'button', class: 'carte' },
      vignette,
      el('div', { class: 'legende' },
        el('span', { class: 'nom', text: c.nom || 'Sans nom' }),
        prix ? el('span', { class: 'prix', text: prix }) : null),
      el('div', { class: 'statut statut-' + st, text: STATUTS[st] })
    );
    bouton.addEventListener('click', () => ouvrirFiche(c, bouton));
    // Lien « mail » propre à chaque couteau : ouvre la messagerie avec le nom du couteau déjà indiqué
    const mail = el('a', { class: 'carte-mail', href: adresseContact(c), 'aria-label': `Écrire à propos du couteau ${c.nom || ''}`.trim() },
      iconeMail(), el('span', { text: 'Écrire à propos de ce couteau' }));
    return el('div', { class: 'carte-bloc' }, bouton, mail);
  }

  // Données structurées (SEO) : un « Product » par couteau
  function donneesStructurees() {
    let n = document.getElementById('ld-couteaux');
    if (!n) { n = document.createElement('script'); n.type = 'application/ld+json'; n.id = 'ld-couteaux'; document.head.append(n); }
    const base = new URL('.', location.href).href;
    const items = couteaux.filter((c) => (c.photos || []).length).map((c) => {
      const st = statutDe(c);
      const p = { '@type': 'Product', name: c.nom, image: new URL(c.photos[0], base).href, brand: { '@type': 'Brand', name: 'Les couteaux de Thallions' } };
      if (c.description) p.description = c.description;
      if (c.manche) p.material = c.manche;
      if (c.prix) p.offers = { '@type': 'Offer', price: String(c.prix), priceCurrency: 'EUR', availability: st === 'disponible' ? 'https://schema.org/InStock' : 'https://schema.org/PreOrder', url: base + '#collection' };
      return p;
    });
    n.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': items });
  }

  function rendre() {
    const grille = $('#grille');
    grille.replaceChildren();
    // Les disponibles d'abord, puis du plus récent au plus ancien (date de création de la fiche).
    // Le tri est stable : à date égale, l'ordre de l'espace privé est conservé.
    const liste = [...couteaux].sort((a, b) =>
      (statutDe(a) === 'commande') - (statutDe(b) === 'commande') ||
      String(b.date || '').localeCompare(String(a.date || '')));
    liste.forEach((c, i) => {
      const b = carte(c);
      b.classList.add('reveal');
      b.style.setProperty('--d', `${(i % 3) * 110}ms`);
      grille.append(b);
      surveiller(b);
    });
    $('#vide').hidden = liste.length > 0;
    donneesStructurees();
    const dispo = couteaux.filter((c) => statutDe(c) === 'disponible').length;
    const commande = couteaux.length - dispo;
    let compte = '';
    if (couteaux.length) {
      compte = `${dispo} disponible${dispo > 1 ? 's' : ''}`;
      if (commande) compte += ` · ${commande} sur commande`;
    }
    $('#compte').textContent = compte;
  }

  function ouvrirFiche(c, declencheur) {
    const dlg = $('#fiche');
    const corps = $('#fiche-corps');
    corps.replaceChildren();

    const photos = (c.photos || []).filter((p) => CHEMIN_OK.test(p));
    const st = statutDe(c);

    const galerie = el('div', { class: 'galerie' });
    const grande = photos.length
      ? el('img', { class: 'grande', src: photos[0], alt: `Couteau ${c.nom || ''} fait main`.trim() })
      : sansPhoto();
    let courant = 0;
    if (photos.length) {
      const nomPhoto = (k, n) => `Couteau ${c.nom || ''} fait main, photo ${k + 1} sur ${n}`.trim();
      const loupe = el('button', { type: 'button', class: 'zoom-btn', 'aria-label': 'Agrandir la photo' }, grande);
      loupe.addEventListener('click', () => ouvrirZoom(courant, loupe, photos, nomPhoto));
      galerie.append(loupe);
    } else {
      galerie.append(grande);
    }
    if (photos.length > 1) {
      const minis = el('div', { class: 'minis' });
      photos.forEach((p, i) => {
        const b = el('button', {
          type: 'button', class: 'mini',
          'aria-label': `Photo ${i + 1} sur ${photos.length}`,
          'aria-pressed': i === 0 ? 'true' : 'false',
        }, el('img', { src: p, alt: '' }));
        b.addEventListener('click', () => {
          grande.src = p;
          courant = i;
          minis.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
        });
        minis.append(b);
      });
      galerie.append(minis);
    }

    const prix = prixTexte(c.prix);
    const infos = el('div', { class: 'infos' },
      el('h2', { id: 'fiche-titre', text: c.nom || 'Sans nom' }),
      prix ? el('p', { class: 'prix-grand', text: prix }) : null,
      el('div', { class: 'statut statut-' + st, text: STATUTS[st] })
    );

    const specs = [['Longueur', c.longueur], ['Lame', c.lame], ['Manche', c.manche],
      ['Guillochage', c.guillochage], ['Finition de la lame', c.finition], ['Incrustation', c.incrustation], ['Rivet décoratif', c.rivet], ["Insertion d'un autre bois", c.insertion], ['Séparation', c.separation]]
      .filter(([, v]) => typeof v === 'string' && v.trim());
    if (specs.length) {
      const dl = el('dl', { class: 'specs' });
      specs.forEach(([k, v]) => dl.append(el('dt', { text: k }), el('dd', { text: v })));
      infos.append(dl);
    }
    if (c.description) infos.append(el('p', { class: 'description', text: c.description }));

    // Toujours un bouton mail propre au couteau ; le lien de paiement, s'il existe, s'ajoute à côté
    const actions = el('div', { class: 'fiche-actions' });
    const aLien = LIEN_OK.test(c.lienAchat || '');
    if (aLien) {
      actions.append(el('a', { class: 'bouton', href: c.lienAchat, target: '_blank', rel: 'noopener noreferrer', text: 'Acheter ce couteau' }));
    }
    const mail = el('a', { class: 'bouton' + (aLien ? ' secondaire' : ''), href: adresseContact(c) }, iconeMail(), el('span', { text: 'Écrire à propos de ce couteau' }));
    actions.append(mail);
    infos.append(actions);

    corps.append(galerie, infos);
    dlg._retour = declencheur;
    dlg.showModal();
    if (c.id) compter('/couteau/' + c.id, c.nom || c.id);
  }

  /* Galerie de l'atelier : liste « atelierPhotos » de data/site.json (autant de photos que l'on veut) */
  let photosAtelier = [];
  let photosZoom = [];
  let etiquetteZoom = (i, n) => `Photo ${i + 1} sur ${n} de l'atelier`;
  let indexZoom = 0;

  function afficherAtelier() {
    const zone = $('#atelier-galerie');
    photosAtelier = (Array.isArray(site.atelierPhotos) ? site.atelierPhotos : []).filter((p) => typeof p === 'string' && CHEMIN_OK.test(p));
    zone.replaceChildren();
    zone.hidden = photosAtelier.length === 0;
    photosAtelier.forEach((p, i) => {
      const img = el('img', { src: p, alt: `Photo ${i + 1} de l'atelier`, loading: 'lazy', decoding: 'async' });
      const b = el('button', { type: 'button', class: 'atelier-photo reveal', 'aria-label': `Agrandir la photo ${i + 1} de l'atelier` }, img);
      const ratio = () => { if (img.naturalWidth && img.naturalHeight) b.style.setProperty('--r', (img.naturalWidth / img.naturalHeight).toFixed(3)); };
      img.addEventListener('load', ratio);
      if (img.complete) ratio();
      b.addEventListener('click', () => ouvrirZoom(i, b));
      zone.append(b);
      surveiller(b);
    });
  }

  /* Personnalisation : chaque catégorie a un titre au-dessus de ses photos (« photos »).
     L'ancien format, une seule « photo » par élément, reste lu. */
  function afficherPerso() {
    const zone = $('#perso-grille');
    const cats = (Array.isArray(site.personnalisation) ? site.personnalisation : [])
      .map((x) => {
        const brut = Array.isArray(x && x.photos) ? x.photos : (x && typeof x.photo === 'string' ? [x.photo] : []);
        return { noms: (x && x.noms) || {}, zoom: !(x && x.zoom === false), titre: x && typeof x.titre === 'string' ? x.titre.trim() : '', photos: brut.filter((p) => typeof p === 'string' && CHEMIN_OK.test(p)) };
      })
      .filter((c) => c.photos.length);
    zone.replaceChildren();
    zone.hidden = cats.length === 0;
    cats.forEach((c, n) => {
      const t = c.titre || `Personnalisation ${n + 1}`;
      const titre = el('h3', { class: 'perso-cat-titre', text: t });
      const rangee = el('div', { class: 'perso-photos' });
      c.photos.forEach((chemin, i) => {
        const libelle = (k) => {
          const nom = c.noms[c.photos[k]];
          if (nom) return `${t} : ${nom}`;
          return c.photos.length > 1 ? `${t} (${k + 1}/${c.photos.length})` : t;
        };
        const etiquette = libelle(i);
        const nomPhoto = c.noms[chemin];
        const image = el('img', { src: chemin, alt: etiquette, decoding: 'async' });
        let b;
        if (c.zoom) {
          b = el('button', { type: 'button', class: 'perso-item', 'aria-label': `Agrandir la photo : ${etiquette}` }, image);
          b.addEventListener('click', () => ouvrirZoom(i, b, c.photos, libelle));
        } else {
          // Catégorie sans zoom (« zoom: false » dans data/site.json) : simple image, non cliquable
          b = el('div', { class: 'perso-item perso-item-fixe' }, image);
        }
        if (nomPhoto) b.append(el('span', { class: 'perso-nom', text: nomPhoto }));
        rangee.append(b);
      });
      const bloc = el('div', { class: 'perso-cat reveal' }, titre, rangee);
      zone.append(bloc);
      surveiller(bloc);
    });
  }

  function montrerZoom() {
    const img = $('#zoom-img');
    img.src = photosZoom[indexZoom];
    img.alt = etiquetteZoom(indexZoom, photosZoom.length);
    const seule = photosZoom.length < 2;
    $('#zoom-prec').hidden = seule;
    $('#zoom-suiv').hidden = seule;
  }

  function ouvrirZoom(i, declencheur, liste, etiquette) {
    const dlg = $('#zoom');
    photosZoom = liste || photosAtelier;
    etiquetteZoom = etiquette || ((k, n) => `Photo ${k + 1} sur ${n} de l'atelier`);
    indexZoom = i;
    dlg._retour = declencheur;
    montrerZoom();
    dlg.showModal();
  }

  function pasZoom(sens) {
    if (photosZoom.length < 2) return;
    indexZoom = (indexZoom + sens + photosZoom.length) % photosZoom.length;
    montrerZoom();
  }

  /* Photo d'accueil : chemin réglable dans data/site.json (clé « imageAccueil »).
     Si le fichier est absent, le dessin de couteau reste affiché. */
  function afficherPhotoAccueil() {
    const chemin = site.imageAccueil || 'images/hero.webp';
    if (!CHEMIN_OK.test(chemin)) return;
    const img = $('#hero-img');
    img.addEventListener('load', () => {
      $('.hero').classList.add('avec-photo');
      $('#hero-photo').hidden = false;
    }, { once: true });
    img.src = chemin;
  }

  function remplir(sel, valeur) {
    const n = $(sel);
    if (n && typeof valeur === 'string' && valeur.trim()) {
      n.textContent = valeur;
      n.style.whiteSpace = 'pre-line'; // respecte les sauts à la ligne saisis dans l'espace privé
    }
  }

  function appliquerSite() {
    remplir('#accroche', site.accroche);
    remplir('#intro', site.intro);
    remplir('#atelier-texte', site.atelier);
    remplir('#perso-texte', site.personnalisationTexte);
    if (site.nom) document.title = site.nom;
    $('#contact-lien').setAttribute('href', adresseContact(null));

    const m = site.mentions || {};
    const lignes = [
      ['Nom ou raison sociale', m.editeur],
      ['Statut', m.statut],
      ['Adresse', m.adresse],
      ['SIRET', m.siret],
      ['Téléphone', m.telephone],
      ['E-mail', site.email],
    ].filter(([, v]) => typeof v === 'string' && v.trim());
    if (lignes.length >= 3) {
      $('#m-editeur').textContent = lignes.map(([k, v]) => `${k} : ${v}`).join('. ') + '.';
      if (m.editeur) $('#m-directeur').textContent = m.editeur + '.';
    }
  }

  async function charger(chemin) {
    const r = await fetch(chemin, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${chemin} : ${r.status}`);
    return r.json();
  }

  async function demarrer() {
    $('#annee').textContent = new Date().getFullYear();
    effetsEntete();
    raccourcisMenu();
    document.querySelectorAll('.reveal').forEach(surveiller);

    // Fenêtre des mentions légales
    const mentions = $('#mentions');
    const ouvrirMentions = $('#ouvrir-mentions');
    ouvrirMentions.addEventListener('click', () => mentions.showModal());
    $('#mentions-fermer').addEventListener('click', () => mentions.close());
    mentions.addEventListener('click', (e) => { if (e.target === mentions) mentions.close(); });
    mentions.addEventListener('close', () => ouvrirMentions.focus());

    // Fenêtre des conditions générales de vente
    const cgv = $('#cgv');
    const ouvrirCgv = $('#ouvrir-cgv');
    ouvrirCgv.addEventListener('click', () => cgv.showModal());
    $('#cgv-fermer').addEventListener('click', () => cgv.close());
    cgv.addEventListener('click', (e) => { if (e.target === cgv) cgv.close(); });
    cgv.addEventListener('close', () => ouvrirCgv.focus());

    // Visionneuse de photos
    const zoom = $('#zoom');
    $('#zoom-fermer').addEventListener('click', () => zoom.close());
    $('#zoom-prec').addEventListener('click', () => pasZoom(-1));
    $('#zoom-suiv').addEventListener('click', () => pasZoom(1));
    zoom.addEventListener('click', (e) => { if (e.target === zoom) zoom.close(); });
    zoom.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') pasZoom(-1);
      if (e.key === 'ArrowRight') pasZoom(1);
    });
    zoom.addEventListener('close', () => { if (zoom._retour) zoom._retour.focus(); });

    const dlg = $('#fiche');
    $('#fiche-fermer').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { if (dlg._retour) dlg._retour.focus(); });

    // Accès discret à la page privée : cinq clics rapides sur le ©.
    let clics = 0;
    let minuteur;
    $('#signature').addEventListener('click', () => {
      clics += 1;
      clearTimeout(minuteur);
      minuteur = setTimeout(() => { clics = 0; }, 3000);
      if (clics >= 5) window.location.href = 'atelier-prive.html';
    });

    try {
      site = await charger('data/site.json');
    } catch (e) { site = {}; }
    appliquerSite();
    afficherPhotoAccueil();
    afficherAtelier();
    afficherPerso();
    compter('/visite', 'Visite du site');

    try {
      const data = await charger('data/knives.json');
      couteaux = Array.isArray(data.couteaux) ? data.couteaux : [];
      rendre();
    } catch (e) {
      $('#grille').replaceChildren(el('p', { class: 'erreur', text: 'La collection ne peut pas être affichée pour le moment. Réessayez dans quelques instants.' }));
    }
  }

  demarrer();
})();
