/*
  BOUTIQUE SERVIE PAR GITHUB — chargeur (complete par construire.mjs).

  Difference avec le chargeur actuel (developpement/integration-site/) : la
  page n'est plus fabriquee par Apps Script a chaque visite. Les gabarits
  sont des fichiers statiques (pages/*.html, prepares par construire.mjs),
  gardes par le navigateur ; l'API (getPageBoutique, BACK_Launch.js) ne
  renvoie que le gabarit a utiliser et les donnees de depart. Les deux sont
  demandes EN MEME TEMPS, puis la page est assemblee ici.

  Toujours sans aucun cookie (credentials: "omit") : tout visiteur est
  anonyme pour Google, quels que soient ses comptes. Voir BACK_AppelsAnonymes.js.

  Adresses : <racine>/vendeur, /admin, /test = ?mode=vendeur... ; tous les
  parametres de l'adresse sont transmis (?a=, ?r=, ?mode=paiement...).
*/
(function () {
  var EXEC = "https://script.google.com/macros/s/AKfycbwW5GeOkiFxzGFXulOqIjNqGaZEMEk8QnHiHujMLhS59MN09ECAXTZITMmCuFcn3aLD/exec";
  var PAGES = {"client":"pages/client.2f2df88e19.html","vendeur":"pages/vendeur.2333c2ab3b.html","admin":"pages/admin.df64809482.html","paiement":"pages/paiement.982c7b7c35.html","reception":"pages/reception.fbfebc6381.html","colis":"pages/colis.b5ff3a53db.html","rupture":"pages/rupture.e9b66ad617.html","avis":"pages/avis.56e6ff8f41.html","vendeur-autotest":"pages/vendeur-autotest.2333c2ab3b.html"};
  var RACINE = new URL(".", document.currentScript.src).href;
  var CACHE_GABARITS = "boutique-gdb-gabarits";
  var CLE_DONNEES = "boutique-gdb-donnees-";   // + nom de l'instantane
  var DUREE_MAX = 7 * 86400000;
  var PAGE_DU_FICHIER = {
    HTML_Main: "client", HTML_Vendeur: "vendeur", HTML_Admin: "admin", "tests/HTML_Test": "test",
    HTML_Paiement: "paiement", HTML_Reception: "reception", HTML_Colis: "colis",
    HTML_Rupture: "rupture", HTML_Avis: "avis"
  };

  var params = {};
  new URLSearchParams(location.search).forEach(function (v, k) { params[k] = v; });
  var chemin = location.pathname.match(/\/(vendeur|admin|test)\/?(?:index\.html)?$/);
  if (chemin && !params.mode && !params.page) params.mode = chemin[1];
  // Donnees gardees dans le navigateur et instantane publie : pages SANS
  // parametre dans l'adresse seulement (/, /vendeur, /admin, /test). Un lien
  // personnel (?ref=, ?adminMagic=, ?a=...) demande toujours le serveur.
  var instantane = location.search.length > 1 ? "" : (chemin ? chemin[1] : "client");
  // La page de test n'a pas de donnees de depart : jamais besoin du serveur.
  var SANS_SERVEUR = { test: { titre: "Boutique GDB - Tests", bootstrap: {} } };

  // Meme regle que decrirePageWeb_ (BACK_Launch.js), pour demander le bon
  // gabarit sans attendre le serveur ; la reponse du serveur fait foi.
  function pagePrevue() {
    var mode = String(params.mode || params.page || "");
    if (!mode && params.a) mode = "vendeur";
    if (!mode && params.r) mode = "reception";
    if (!mode && params.p) mode = "colis";
    mode = mode.toLowerCase();
    if (mode === "calques") mode = "vendeur";
    if (mode === "vendeur") return params.autotest === "1" ? "vendeur-autotest" : "vendeur";
    return PAGES[mode] && mode !== "vendeur-autotest" ? mode : "client";
  }

  function pageDeLaReponse(reponse) {
    var page = PAGE_DU_FICHIER[reponse.fichier];
    if (!page) throw new Error("page inconnue : " + reponse.fichier);
    return page === "vendeur" && reponse.autotest ? "vendeur-autotest" : page;
  }

  // ----- Gabarits : nom unique par contenu, gardes sans limite de duree -----
  var gabarits = {};
  function gabarit(page) {
    if (gabarits[page]) return gabarits[page];
    var url = new URL(PAGES[page], RACINE).href;
    var cache = window.caches ? caches.open(CACHE_GABARITS).catch(function () { return null; }) : Promise.resolve(null);
    gabarits[page] = cache.then(function (c) {
      return (c ? c.match(url) : Promise.resolve(null)).then(function (garde) {
        if (garde) return garde.text();
        return fetch(url).then(function (r) {
          if (!r.ok) throw new Error("gabarit " + page + " : erreur " + r.status);
          if (c) c.put(url, r.clone()).catch(function () { /* stockage plein */ });
          return r.text();
        });
      });
    });
    return gabarits[page];
  }

  // Les gabarits d'une version precedente ne servent plus.
  function menage() {
    if (!window.caches) return;
    var actuels = Object.keys(PAGES).map(function (p) { return new URL(PAGES[p], RACINE).href; });
    caches.open(CACHE_GABARITS).then(function (c) {
      return c.keys().then(function (cles) {
        cles.forEach(function (req) { if (actuels.indexOf(req.url) === -1) c.delete(req); });
      });
    }).catch(function () {});
  }

  // ----- Donnees de depart (API) -----
  function demanderPage() {
    return fetch(EXEC, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ __appelBoutique: "getPageBoutique", args: [params] })
    }).then(function (r) {
      if (!r.ok) throw new Error("serveur : erreur " + r.status);
      return r.json();
    }).then(function (reponse) {
      if (!reponse || !reponse.ok) throw new Error(reponse && reponse.erreur || "réponse inattendue");
      return reponse.valeur;
    });
  }

  function lireDonnees() {
    if (!instantane) return null;
    try {
      var copie = JSON.parse(localStorage.getItem(CLE_DONNEES + instantane) || "null");
      if (copie && copie.page && PAGES[copie.page] && Date.now() - copie.date < DUREE_MAX) return copie;
    } catch (e) { /* stockage indisponible */ }
    return null;
  }

  function ecrireDonnees(page, reponse) {
    if (!instantane) return;
    try {
      localStorage.setItem(CLE_DONNEES + instantane, JSON.stringify({ date: Date.now(), page: page, titre: reponse.titre, bootstrap: reponse.bootstrap }));
    } catch (e) { /* plein ou bloque */ }
  }

  // ----- Assemblage et affichage -----
  // Comme jsonPourScript_ (BACK_Launch.js) : un "</script>" dans un texte
  // (description d'article...) ne doit pas fermer la balise.
  function jsonPourScript(valeur) {
    return JSON.stringify(valeur === undefined ? null : valeur)
      .replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  }

  function assembler(html, bootstrap, page) {
    // Adresse de la boutique pour les liens que la page fabrique elle-meme
    // (elle tourne dans un cadre about:srcdoc, sans adresse propre). Le hash
    // initial (#route) est transmis de la meme facon : un cadre srcdoc n'a
    // jamais lui-meme de location.hash (son URL de document est litteralement
    // "about:srcdoc"), donc gdbNav_ (SCRIPT_Stockage.html) lit cette variable
    // au demarrage au lieu de window.location.hash.
    var racine = "<script>window.URL_RACINE_BOUTIQUE = " + jsonPourScript(RACINE) + ";" +
      "window.GDB_HASH_INITIALE = " + jsonPourScript(location.hash.replace(/^#/, "")) + ";</script>"
      // Connexion unifiee FSGGB (SSO intranet) : UNIQUEMENT sur la fiche
      // client de cette version statique (jamais vendeur/admin/paiement...,
      // qui gardent leurs propres connexions) — demande explicite de JB
      // (10/12/2026). window.ScoutHubSSO n'existe donc que la ; absent
      // partout ailleurs, y compris sur la version Apps Script (qui ne
      // passe jamais par ce chargeur). data-auto="non" : evite que sso.js
      // ouvre tout seul une fenetre de connexion au premier clic n'importe
      // ou dans la page (comportement par defaut en mode "fenetre", utilise
      // ici puisqu'un cadre srcdoc n'a pas de protocole http(s) propre) —
      // seul le bouton "Se connecter avec l'intranet FSGGB" doit le faire.
      // Depuis le 15/12/2026, sso.js est charge par la PAGE PRINCIPALE (voir
      // construire.mjs : dans ce cadre about:srcdoc, location.origin vaut
      // "null" et l'intranet refusait le code). Le cadre recoit un RELAIS qui
      // expose les memes fonctions (jeton, ready, login), executees par le
      // sso.js de la page principale (meme origine : acces direct a parent).
      + (page === "client" ? "<script>(function () {" +
          "function sso() { try { return window.parent !== window ? window.parent.ScoutHubSSO : null; } catch (e) { return null; } }" +
          "var pret = new Promise(function (ok) { var n = 0; (function voir() { var s = sso(); if (s) return ok(s); if (++n > 150) return ok(null); setTimeout(voir, 100); })(); });" +
          "window.ScoutHubSSO = {" +
          "get jeton() { var s = sso(); return s ? s.jeton : null; }," +
          "get user() { var s = sso(); return s ? s.user : null; }," +
          "ready: pret.then(function (s) { return s ? s.ready : null; })," +
          "login: function (o) { return pret.then(function (s) { if (!s) throw new Error(\"Connexion intranet indisponible : rechargez la page.\"); return s.login(o); }); }," +
          "logout: function () { var s = sso(); return s && s.logout ? s.logout() : null; }" +
          "};})();<\/script>" : "");
    return html
      .replace(/<head[^>]*>/i, function (balise) { return balise + racine; })
      .replace("__BOOTSTRAP_JSON__", function () { return jsonPourScript(bootstrap); });
  }

  // ----- Pont de navigation #route (gdbNav_, SCRIPT_Stockage.html) -----
  // Le cadre srcdoc ne peut PAS faire lui-meme history.pushState (son document
  // a pour URL "about:srcdoc" : toute tentative leve une SecurityError), donc
  // c'est la page EXTERIEURE (adresse reelle) qui tient l'historique #route a
  // sa place, sur demande (postMessage), et le previent au Precedent/Suivant.
  // Identite verifiee par e.source (le cadre courant), pas par l'origine : un
  // cadre srcdoc a une origine opaque ("null") meme quand il herite les memes
  // droits de script que la page qui le contient.
  window.addEventListener("message", function (e) {
    var m = e.data;
    if (!m || typeof m !== "object" || !/^gdbNav/.test(String(m.tipo))) return;
    if (!cadre || e.source !== cadre.contentWindow) return;
    if (m.tipo === "gdbNavVers") {
      var route = String(m.route || "");
      var url = location.pathname + location.search + (route ? "#" + route : "");
      try {
        if (m.action === "replace") history.replaceState({ r: route }, "", url);
        else history.pushState({ r: route }, "", url);
      } catch (err) { /* adresse invalide : on ignore, rien ne doit casser */ }
    }
  });
  window.addEventListener("popstate", function (e) {
    if (!cadre) return;
    var route = (e.state && typeof e.state.r === "string") ? e.state.r : location.hash.replace(/^#/, "");
    try { cadre.contentWindow.postMessage({ tipo: "gdbNavDepuis", route: route }, "*"); } catch (err) { /* cadre deja retire */ }
  });

  var cadre = null;
  var touche = false;
  function noterInteraction() { touche = true; }

  function afficher(html, titre) {
    var nouveau = document.createElement("iframe");
    nouveau.className = "page";
    nouveau.title = titre || "Boutique GDB";
    nouveau.addEventListener("load", function () {
      try {
        ["pointerdown", "keydown", "input", "touchstart"].forEach(function (type) {
          nouveau.contentWindow.addEventListener(type, noterInteraction, true);
        });
      } catch (e) { touche = true; }   // sans suivi possible : jamais de remplacement
    });
    nouveau.srcdoc = html;
    document.body.appendChild(nouveau);
    if (cadre) cadre.remove();
    cadre = nouveau;
    if (titre) document.title = titre;
    var attente = document.getElementById("chargeur");
    if (attente) attente.remove();
  }

  // Repli : adresse Apps Script directe (meme contenu, sans la coquille
  // statique), pour un visiteur bloque si GitHub Pages ou l'API anonyme ne
  // repondent pas. Garde les parametres de l'adresse (?mode=, ?ref=...).
  function urlRepliDirecte() {
    return EXEC + location.search;
  }

  function echec(raison) {
    var attente = document.getElementById("chargeur");
    if (!attente) return;   // une copie est deja affichee : on la garde
    attente.innerHTML =
      "<p>La boutique n'a pas pu être chargée (" + String(raison).replace(/</g, "&lt;") + ").</p>" +
      '<p><a href="' + location.href.replace(/"/g, "%22") + '">Réessayer</a>' +
      ' · <a href="' + urlRepliDirecte().replace(/"/g, "%22") + '">Ouvrir la version de secours</a></p>';
  }

  // ----- Deroulement -----
  // Ce qui est affiche : page et donnees (pour ne pas reafficher a l'identique).
  var affiche = null;
  var aJour = false;   // la reponse du serveur est arrivee : plus d'affichage provisoire

  function montrer(page, titre, bootstrap) {
    return gabarit(page).then(function (html) {
      afficher(assembler(html, bootstrap, page), titre);
      affiche = { page: page, json: JSON.stringify(bootstrap) };
    });
  }

  // Affichage provisoire (copie gardee ou instantane publie) : jamais apres
  // la reponse du serveur, ni par-dessus une page deja affichee.
  function montrerProvisoire(donnees) {
    if (!donnees || !donnees.page || !PAGES[donnees.page] || aJour || affiche) return Promise.resolve();
    return gabarit(donnees.page).then(function (html) {
      if (aJour || affiche) return;
      afficher(assembler(html, donnees.bootstrap, donnees.page), donnees.titre);
      affiche = { page: donnees.page, json: JSON.stringify(donnees.bootstrap) };
    }).catch(function () { /* la reponse du serveur prendra le relais */ });
  }

  // 0. Page sans donnees (tests) : affichee tout de suite, sans serveur.
  if (SANS_SERVEUR[instantane]) {
    montrer(instantane, SANS_SERVEUR[instantane].titre, SANS_SERVEUR[instantane].bootstrap)
      .catch(function (err) { echec(err && err.message || err); });
    return;
  }

  // 1. Page sans parametre : la copie gardee par ce navigateur, sinon
  //    l'INSTANTANE publie avec le site (donnees/<page>.json, republie par
  //    GitHub des que les donnees changent : BACK_Github.js). Affichage
  //    immediat, sans attendre Apps Script.
  if (instantane) {
    var copie = lireDonnees();
    if (copie) montrerProvisoire(copie);
    else {
      fetch(new URL("donnees/" + instantane + ".json", RACINE).href, { cache: "no-cache" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(montrerProvisoire)
        .catch(function () { /* pas d'instantane : on attend le serveur */ });
    }
  }

  // 2. En meme temps : gabarit prevu + donnees a jour (API). Elles remplacent
  //    l'affichage provisoire si elles different et que le visiteur n'a encore
  //    rien touche ; sinon elles serviront a la visite suivante.
  var prevue = pagePrevue();
  gabarit(prevue).catch(function () { /* redemande plus bas si besoin */ });
  demanderPage().then(function (reponse) {
    var page = pageDeLaReponse(reponse);
    return gabarit(page).then(function (html) {
      aJour = true;
      ecrireDonnees(page, reponse);
      var json = JSON.stringify(reponse.bootstrap);
      if (!affiche || (!touche && (affiche.page !== page || affiche.json !== json))) {
        afficher(assembler(html, reponse.bootstrap, page), reponse.titre);
        affiche = { page: page, json: json };
      }
      menage();
    });
  }).catch(function (err) { echec(err && err.message || err); });
})();
