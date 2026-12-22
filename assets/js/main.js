/* Chitir Chicken · Ouaga 2000 — porte d'entrée, musique, visite au défilement,
   navigation, onglets de la carte et sliders. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Écran tactile : version allégée (voir la classe « lite » posée dans index.html).
  var LITE = root.classList.contains('lite');
  var conn = navigator.connection || {};
  var saveData = conn.saveData === true || /(^|-)2g$/.test(conn.effectiveType || '');

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function two(n) { return (n < 10 ? '0' : '') + n; }

  // Quelques repères lus par l'écran de diagnostic (adresse terminée par ?diag).
  var facts = window.CHITIR_FACTS = {};

  /* ======================================================================
     Musique de fond
     Les navigateurs interdisent le son sans un geste du visiteur : la porte
     d'entrée sert à ça (« Entrer en musique »).
     ====================================================================== */
  var sound = (function () {
    var SRC = 'assets/audio/ambiance.mp3';
    // Sur téléphone : un lecteur audio simple, plus robuste que le circuit Web Audio
    // (il joue même en mode silencieux sur iPhone et ne saccade pas quand la page
    // travaille). Le volume et les fondus sont déjà dans ce fichier.
    var SRC_TAG = 'assets/audio/ambiance-telephone.mp3';
    var TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var VOLUME = 0.32;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    var btn = $('[data-sound]');
    var wanted = false;
    var ctx = null, gain = null, source = null, buffer = null, loading = null;
    var tag = null, fadeTimer = 0, level = 0;
    var tagSet = false, tagWaiting = false;

    // Sur téléphone, la musique est téléchargée en entier avant d'être jouée :
    // une connexion lente ne peut plus la couper en cours de route.
    var tagUrl = null;     // adresse du fichier en mémoire
    var tagFetch = null;   // le fichier existe
    var tagLoaded = null;  // le fichier est entièrement en mémoire
    if (TOUCH && window.fetch && location.protocol !== 'file:') {
      var asked = Date.now();
      tagFetch = fetch(SRC_TAG).then(function (res) {
        if (!res.ok) throw new Error('musique indisponible');
        return res;
      });
      tagLoaded = tagFetch
        .then(function (res) { return res.blob(); })
        .then(function (blob) {
          tagUrl = URL.createObjectURL(new Blob([blob], { type: 'audio/mpeg' }));
          facts.musiqueMs = Date.now() - asked;
        });
      tagLoaded.catch(function () {});
    }

    function setState(on) {
      wanted = on;
      if (!btn) return;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? 'Couper la musique' : 'Activer la musique');
      btn.classList.toggle('is-playing', on);
    }

    function ramp(value, seconds) {
      var t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(value, t + seconds);
    }

    function begin() {
      if (!wanted) return;
      if (!source) {
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true; // boucle au millième de seconde près
        source.connect(gain);
        source.start(0);
      }
      ctx.resume();
      ramp(VOLUME, 2);
    }

    function playWebAudio() {
      if (!ctx) {
        // « playback » : un tampon plus large, qui évite les craquements.
        try { ctx = new AudioCtx({ latencyHint: 'playback' }); } catch (e) { ctx = new AudioCtx(); }
        gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(ctx.destination);
      }
      ctx.resume();
      if (buffer) return begin();
      if (!loading) {
        loading = fetch(SRC)
          .then(function (res) { if (!res.ok) throw new Error('musique indisponible'); return res.arrayBuffer(); })
          .then(function (data) {
            return new Promise(function (resolve, reject) { ctx.decodeAudioData(data, resolve, reject); });
          })
          .then(function (decoded) { buffer = decoded; });
      }
      loading.then(begin).catch(function () { loading = null; setState(false); });
    }

    // Le niveau est suivi ici : sur iPhone, le volume d'un lecteur ne se règle pas.
    function fadeTag(target, done) {
      clearInterval(fadeTimer);
      fadeTimer = setInterval(function () {
        level = target > level ? Math.min(target, level + 0.05) : Math.max(target, level - 0.1);
        try { tag.volume = level; } catch (e) {}
        if (level === target) {
          clearInterval(fadeTimer);
          if (done) done();
        }
      }, 50);
    }

    function playTag() {
      var p = tag.play();
      if (p && p.catch) p.catch(function (err) {
        if (err && err.name === 'NotAllowedError') setState(false);
      });
    }

    // Un dixième de seconde de silence, fabriqué sur place.
    function silence() {
      var n = 800, bytes = new Uint8Array(44 + n), view = new DataView(bytes.buffer);
      function put(at, text) { for (var i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i); }
      put(0, 'RIFF'); view.setUint32(4, 36 + n, true); put(8, 'WAVEfmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, 8000, true); view.setUint32(28, 8000, true);
      view.setUint16(32, 1, true); view.setUint16(34, 8, true);
      put(36, 'data'); view.setUint32(40, n, true);
      for (var k = 44; k < bytes.length; k++) bytes[k] = 128;
      return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    }

    function startTag(src, mode) {
      if (!tagSet) {
        tagSet = true;
        facts.musique = mode;
        tag.loop = true;
        tag.src = src;
      }
      if (!wanted || document.hidden) return;
      playTag();
      fadeTag(1);
    }

    function on() {
      setState(true);
      if (AudioCtx && !TOUCH) return playWebAudio();
      if (!tag) {
        tag = new Audio();
        tag.preload = 'auto';
        tag.volume = 0;
        facts.tag = tag;
        // Certains navigateurs ignorent « loop » : on relance à la main.
        tag.addEventListener('ended', function () {
          if (!wanted || !tagSet) return;
          tag.currentTime = 0;
          playTag();
        });
        // Si le téléphone met la musique en pause de lui-même, on la relance.
        tag.addEventListener('pause', function () {
          if (!tagSet || !wanted || document.hidden || tag.ended) return;
          setTimeout(function () {
            if (wanted && !document.hidden && tag.paused) playTag();
          }, 400);
        });
      }
      if (tagSet) { playTag(); fadeTag(1); return; }
      if (tagUrl) return startTag(tagUrl, 'en mémoire');
      if (!tagLoaded) return startTag(SRC_TAG, 'en flux');
      // Pas encore téléchargée : un court silence, lancé pendant le geste du
      // visiteur, autorise le lecteur à démarrer tout seul dès qu'elle est prête.
      if (!tagWaiting) {
        tagWaiting = true;
        tag.src = silence();
        playTag();
        tagLoaded.then(
          function () { startTag(tagUrl, 'en mémoire'); },
          function () { startTag(SRC_TAG, 'en flux'); }
        );
      }
    }

    function off() {
      setState(false);
      if (ctx) {
        ramp(0, 0.5);
        setTimeout(function () { if (!wanted && ctx.state === 'running') ctx.suspend(); }, 650);
      } else if (tag) {
        fadeTag(0, function () { tag.pause(); });
      }
    }

    if (btn) btn.addEventListener('click', function () { if (wanted) off(); else on(); });

    // On coupe quand l'onglet passe en arrière-plan, on reprend au retour.
    document.addEventListener('visibilitychange', function () {
      if (!wanted) return;
      if (document.hidden) {
        if (ctx) ctx.suspend();
        if (tag) { clearInterval(fadeTimer); tag.pause(); }
      } else if (ctx) {
        ctx.resume();
      } else if (tag && tagSet) {
        playTag();
        fadeTag(1);
      }
    });

    // Le son n'est proposé que si le fichier de musique existe.
    var available;
    if (tagFetch) {
      available = tagFetch.then(function () { return true; }, function () { return false; });
    } else if (window.fetch && location.protocol !== 'file:') {
      available = fetch(SRC, { method: 'HEAD' }).then(function (res) { return res.ok; }).catch(function () { return false; });
    } else {
      available = Promise.resolve(false);
    }
    available.then(function (ok) { if (ok && btn) btn.hidden = false; });

    var nothing = function () {};
    return {
      on: on,
      available: available,
      // Tenue quand la musique du téléphone est en mémoire (ou a échoué).
      loaded: tagLoaded ? tagLoaded.then(nothing, nothing) : null
    };
  })();

  /* ======================================================================
     Porte d'entrée
     ====================================================================== */
  (function initGate() {
    var gate = $('[data-gate]');
    if (!gate) return;
    var musicBtn = $('[data-enter="music"]', gate);
    var silentBtn = $('[data-enter="silent"]', gate);
    var opened = false;

    root.classList.add('is-gated');
    window.scrollTo(0, 0);

    sound.available.then(function (ok) {
      if (ok) { musicBtn.hidden = false; musicBtn.focus({ preventScroll: true }); }
      else { silentBtn.textContent = 'Entrer'; silentBtn.focus({ preventScroll: true }); }
    });

    function open(withMusic) {
      if (opened) return;
      opened = true;
      if (withMusic) sound.on();
      gate.classList.add('is-opening');
      root.classList.remove('is-gated');
      setTimeout(function () {
        gate.hidden = true;
        var logo = $('.nav__logo');
        if (logo) logo.focus({ preventScroll: true });
      }, reduceMotion ? 0 : 1800);
    }

    musicBtn.addEventListener('click', function () { open(true); });
    silentBtn.addEventListener('click', function () { open(false); });
    gate.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { open(false); return; }
      // Le focus reste dans la porte tant qu'elle est fermée.
      if (e.key === 'Tab') {
        var items = [musicBtn, silentBtn].filter(function (b) { return !b.hidden; });
        var first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  })();

  /* ======================================================================
     La visite : la vidéo suit le défilement
     ====================================================================== */
  var journey = document.getElementById('visite');
  var video = $('.journey__video', journey);
  var panels = $$('[data-panel]', journey).map(function (el) {
    return { el: el, from: parseFloat(el.getAttribute('data-from')), to: parseFloat(el.getAttribute('data-to')) };
  });
  var railItems = $$('.rail li', journey);
  var loadingEl = $('[data-loading]', journey);
  var loadingPct = $('[data-loading-pct]', journey);
  var playBtn = $('[data-play]', journey);
  var DURATION = 30.04;
  var LAST_TIME = DURATION - 0.05;

  // En ligne, l'hébergeur limite la taille d'un fichier : les grandes vidéos
  // sont alors servies en morceaux, décrits par window.CHITIR_VIDEO_PARTS.
  var PARTS = window.CHITIR_VIDEO_PARTS || {};
  var SMALL = 'assets/video/entree-540p.mp4';

  // Sur téléphone tenu en hauteur : une vidéo légère, recadrée pour l'écran vertical.
  var touchPortrait = LITE && window.innerWidth / window.innerHeight <= 0.8;

  // Deux versions légères : l'aperçu démarre la visite en quelques secondes,
  // la 720p compacte sert aux connexions lentes et aux écrans tactiles.
  var PREVIEW = 'assets/video/entree-apercu.mp4';
  var LIGHT = 'assets/video/entree-720p-leger.mp4';
  var SIZES = {};
  SIZES['assets/video/entree-1080p.mp4'] = 47.8e6;
  SIZES['assets/video/entree-720p.mp4'] = 29.5e6;
  SIZES['assets/video/entree-540p.mp4'] = 17.2e6;
  SIZES[LIGHT] = 8.8e6;

  function pickSource() {
    if (touchPortrait) return 'assets/video/entree-mobile.mp4';
    if (LITE) return LIGHT;
    var w = Math.max(window.innerWidth, window.innerHeight * (16 / 9));
    var px = w * Math.min(window.devicePixelRatio || 1, 2);
    if (window.innerWidth <= 768 || saveData) return 'assets/video/entree-540p.mp4';
    if (px >= 1700 && conn.effectiveType !== '3g') return 'assets/video/entree-1080p.mp4';
    return 'assets/video/entree-720p.mp4';
  }
  if (window.innerWidth <= 768) video.poster = 'assets/img/poster-960.jpg';

  function setPanel(time) {
    var active = 0;
    for (var i = 0; i < panels.length; i++) { if (time >= panels[i].from) active = i; }
    panels.forEach(function (p, i) { p.el.classList.toggle('is-active', i === active); });
    railItems.forEach(function (li, i) { li.classList.toggle('is-active', i === active); });
  }

  if (reduceMotion) {
    // Pas de défilement piloté : l'image d'attente, et un bouton pour lire la visite.
    journey.classList.add('is-static');
    playBtn.hidden = false;
    playBtn.addEventListener('click', function () {
      if (!video.src) video.src = touchPortrait ? pickSource() : LIGHT;
      if (video.paused) {
        video.play();
        journey.classList.add('is-playing');
        playBtn.textContent = 'Mettre en pause';
      } else {
        video.pause();
        journey.classList.remove('is-playing');
        playBtn.textContent = 'Reprendre la visite';
      }
    });
    video.addEventListener('ended', function () {
      journey.classList.remove('is-playing');
      playBtn.textContent = 'Revoir la visite (30 s)';
    });
  } else {
    initScrub();
  }

  function initScrub() {
    var ready = false;
    var target = 0;      // temps visé (s)
    var current = 0;     // temps affiché (s)
    var progress = 0;    // 0..1 dans la section
    var ticking = false;
    var lastFrame = 0;

    // Écran tactile : au lieu de sauter d'image en image (lent sur téléphone),
    // la vidéo est lue normalement jusqu'au point voulu, plus ou moins vite.
    var playTo = LITE;
    var rate = 1;

    function setRate(r) {
      if (r === rate) return;
      rate = r;
      try { video.playbackRate = r; } catch (e) {}
    }

    function drive() {
      var gap = target - video.currentTime;
      if (gap > 6 && !video.seeking) {            // grand saut en avant
        if (!video.paused) video.pause();
        video.currentTime = target - 1.2;
        return true;
      }
      if (gap > 0.12) {                           // en avant : on lit
        setRate(gap > 3 ? 4 : gap > 1.5 ? 3 : gap > 0.7 ? 2 : gap > 0.3 ? 1.5 : 1);
        if (video.paused && !video.seeking) {
          var p = video.play();
          if (p && p.catch) p.catch(function (err) {
            // Lecture refusée par le navigateur : retour au pas à pas.
            if (err && err.name === 'NotAllowedError') playTo = false;
          });
        }
        return true;
      }
      if (!video.paused) video.pause();
      if (gap < -0.3 && !video.seeking) {         // en arrière : un seul saut
        video.currentTime = Math.max(0, target);
        return true;
      }
      return video.seeking;
    }

    function measure() {
      var rect = journey.getBoundingClientRect();
      var travel = journey.offsetHeight - window.innerHeight;
      progress = travel > 0 ? Math.min(1, Math.max(0, -rect.top / travel)) : 0;
      target = progress * LAST_TIME;
    }

    function render(now) {
      ticking = false;
      var dt = lastFrame ? Math.min(1000, now - lastFrame) : 16;
      lastFrame = now;
      // Lissage lié au temps réel : on rattrape le temps visé en ~0,1 s.
      var delta = target - current;
      current = Math.abs(delta) < 0.02 ? target : current + delta * (1 - Math.exp(-dt / 90));
      setPanel(current);
      var busy = false;
      if (ready && playTo) {
        busy = drive();
      } else if (ready && !video.seeking && Math.abs(video.currentTime - current) > 0.02) {
        video.currentTime = current;
      }
      if (busy || Math.abs(target - current) > 0.001 || (ready && video.seeking)) schedule();
      else lastFrame = 0;
    }

    function schedule() {
      if (!ticking) { ticking = true; requestAnimationFrame(render); }
    }

    function onScroll() {
      measure();
      journey.classList.toggle('is-moving', progress > 0.012);
      schedule();
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    video.addEventListener('seeked', schedule);

    function onReady() {
      if (ready) return;
      ready = true;
      facts.videoMs = Date.now() - loadStart;
      loadingEl.hidden = true;
      if (video.duration && isFinite(video.duration)) { DURATION = video.duration; LAST_TIME = DURATION - 0.05; }
      measure();
      current = target;
      video.currentTime = current;
      schedule();
    }

    // Sur iOS, la première image ne se décode qu'après un geste : on amorce.
    function prime() {
      var p = video.play();
      if (p && p.then) p.then(function () { video.pause(); }).catch(function () {});
      window.removeEventListener('touchend', prime);
      window.removeEventListener('click', prime);
    }
    window.addEventListener('touchend', prime, { passive: true });
    window.addEventListener('click', prime);

    // La vidéo est téléchargée en entier avant d'être pilotée : chaque image est
    // alors disponible tout de suite, quel que soit le sens du défilement.
    // Sur ordinateur, on commence par un aperçu léger, puis on passe à la haute
    // définition quand elle est arrivée, sans coupure.
    var first = LITE ? pickSource() : PREVIEW;
    var loadStart = Date.now();
    loadingEl.hidden = false;
    video.addEventListener('loadeddata', onReady);
    facts.video = first.split('/').pop();

    function direct() {
      // Fichier ouvert depuis le disque : la meilleure version, lue directement.
      var src = location.protocol === 'file:' ? pickSource() : first;
      video.preload = 'auto';
      video.src = PARTS[src] ? SMALL : src;
      video.load();
    }

    // Télécharge un fichier (ou ses morceaux) en mémoire.
    function fetchBlob(src, onProgress) {
      var plan = PARTS[src];
      var urls = [src];
      var total = plan ? plan.size : 0;
      var got = 0;
      var began = Date.now();
      if (plan) {
        urls = [];
        for (var n = 1; n <= plan.n; n++) urls.push(src + '.' + n + '.bin');
      }
      return Promise.all(urls.map(function (url) {
        return fetch(url).then(function (res) {
          if (!res.ok || !res.body) throw new Error('vidéo indisponible');
          if (!plan) total = +res.headers.get('Content-Length') || 0;
          var reader = res.body.getReader();
          var chunks = [];
          function pump() {
            return reader.read().then(function (r) {
              if (r.done) return chunks;
              chunks.push(r.value);
              got += r.value.length;
              if (total && onProgress) onProgress(got / total);
              return pump();
            });
          }
          return pump();
        });
      })).then(function (lists) {
        var all = [];
        lists.forEach(function (list) { all = all.concat(list); });
        return {
          url: URL.createObjectURL(new Blob(all, { type: 'video/mp4' })),
          bytes: got,
          ms: Math.max(1, Date.now() - began)
        };
      });
    }

    // La meilleure version qui arrive en un temps raisonnable (débit en octets/s).
    function pickHd(speed) {
      if (saveData) return null;
      var want = pickSource();
      var list = [want];
      if (want === 'assets/video/entree-1080p.mp4') list.push('assets/video/entree-720p.mp4');
      list.push(LIGHT);
      for (var i = 0; i < list.length; i++) {
        var size = PARTS[list[i]] ? PARTS[list[i]].size : SIZES[list[i]];
        if (size / speed <= 45) return list[i];
      }
      return SIZES[LIGHT] / speed <= 150 ? LIGHT : null;
    }

    // Remplace l'aperçu par la haute définition : la nouvelle vidéo est préparée
    // à part, calée sur l'image en cours, puis mise à la place de l'ancienne.
    function swapTo(url, name) {
      var next = video.cloneNode(false);
      var done = false;
      next.removeAttribute('src');
      next.muted = true;
      next.preload = 'auto';

      function place() {
        if (done) return;
        done = true;
        var old = video;
        next.addEventListener('seeked', schedule);
        if (old.parentNode) old.parentNode.replaceChild(next, old);
        video = next;
        old.removeAttribute('src');
        old.load();
        facts.video = name.split('/').pop();
        facts.hdMs = Date.now() - loadStart;
        schedule();
      }

      next.addEventListener('loadeddata', function () {
        next.addEventListener('seeked', place);
        next.currentTime = Math.min(Math.max(0, current), LAST_TIME);
        setTimeout(place, 1500);
      });
      next.addEventListener('error', function () { done = true; });
      next.src = url;
      next.load();
    }

    function fetchVideo() {
      loadStart = Date.now();
      fetchBlob(first, function (part) {
        loadingPct.textContent = Math.min(99, Math.round(part * 100));
      }).then(function (got) {
        video.src = got.url;
        video.load();
        if (LITE) return;
        var hd = pickHd(got.bytes / got.ms * 1000);
        facts.hd = hd ? hd.split('/').pop() : 'aucune';
        if (!hd) return;
        fetchBlob(hd).then(function (file) { swapTo(file.url, hd); }).catch(function () {});
      }, direct);
    }

    if (!(window.fetch && window.ReadableStream && location.protocol !== 'file:')) {
      direct();
    } else if (sound.loaded) {
      // Sur téléphone, la musique passe d'abord : la vidéo ne lui prend pas la
      // connexion. Cinq secondes d'attente au plus.
      var begun = false;
      var begin = function () { if (!begun) { begun = true; fetchVideo(); } };
      sound.loaded.then(begin);
      setTimeout(begin, 5000);
    } else {
      fetchVideo();
    }

    video.addEventListener('error', function () {
      if (this !== video) return; // ancienne vidéo, déjà remplacée
      loadingEl.hidden = true;
      journey.classList.add('is-static');
    });

    measure();
    setPanel(target);
    schedule();
  }

  /* ======================================================================
     Navigation
     ====================================================================== */
  var nav = $('.nav');
  var menu = document.getElementById('menu-principal');
  var toggle = $('.nav__toggle');

  function updateNav() {
    var end = journey.offsetTop + journey.offsetHeight - window.innerHeight * 0.5;
    var past = window.scrollY > end || (journey.classList.contains('is-static') && window.scrollY > 40);
    nav.classList.toggle('is-solid', past && !menu.classList.contains('is-open'));
  }
  window.addEventListener('scroll', updateNav, { passive: true });
  window.addEventListener('resize', updateNav);
  updateNav();

  function setMenu(open) {
    menu.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    $('.nav__toggle-label', toggle).textContent = open ? 'Fermer' : 'Menu';
    root.style.overflow = open ? 'hidden' : '';
    // Menu ouvert : le clavier reste dans l'en-tête, la page derrière est inerte.
    Array.prototype.forEach.call(document.querySelectorAll('main, .footer'), function (el) { el.inert = open; });
    updateNav();
  }
  toggle.addEventListener('click', function () { setMenu(toggle.getAttribute('aria-expanded') !== 'true'); });
  // Fenêtre élargie menu ouvert : le bouton Menu disparaît, on referme pour rendre la page.
  window.addEventListener('resize', function () {
    if (toggle.getAttribute('aria-expanded') === 'true' && !toggle.offsetWidth) setMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { setMenu(false); toggle.focus(); }
  });

  // Liens internes : depuis la visite, on saute directement à la section
  // (faire défiler 30 s de vidéo en accéléré serait désagréable).
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    var id = a.getAttribute('href').slice(1);
    var dest = id ? document.getElementById(id) : null;
    if (!dest) return;
    if (toggle.getAttribute('aria-expanded') === 'true') setMenu(false);
    var journeyEnd = journey.offsetTop + journey.offsetHeight - window.innerHeight;
    var crossing = window.scrollY < journeyEnd || id === 'top' || dest === journey;
    if (!crossing) return;
    e.preventDefault();
    var y = (id === 'top' || dest === journey) ? 0
      : dest.getBoundingClientRect().top + window.scrollY - (nav.offsetHeight - 1);
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, y);
    root.style.scrollBehavior = '';
    history.replaceState(null, '', id === 'top' ? location.pathname : '#' + id);
    if (id !== 'top' && dest !== journey) {
      dest.setAttribute('tabindex', '-1');
      dest.focus({ preventScroll: true });
    }
  });

  // Rubrique active dans la navigation
  var navLinks = $$('ul a', menu);
  var navSections = navLinks.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  if ('IntersectionObserver' in window) {
    var navIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var i = navSections.indexOf(en.target);
        if (i < 0) return;
        if (en.isIntersecting) {
          navLinks.forEach(function (l) { l.removeAttribute('aria-current'); });
          navLinks[i].setAttribute('aria-current', 'location');
        } else {
          navLinks[i].removeAttribute('aria-current');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    navSections.forEach(function (s) { if (s) navIO.observe(s); });
  }

  /* ======================================================================
     La carte : les rubriques arrivent l'une après l'autre au défilement
     ====================================================================== */
  (function initCarte() {
    var tabs = $$('.tab');
    var blocks = $$('[data-carte]');
    if (!tabs.length || !blocks.length) return;
    var tabList = tabs[0].parentNode;
    var discs = blocks.map(function (b) { return $('.carte__disc', b); });
    var active = -1;

    // Ordre d'apparition des lignes de chaque rubrique.
    blocks.forEach(function (b) {
      $$('.carte__title, .carte__list > .label, .dishes li', b).forEach(function (el, i) {
        el.style.setProperty('--i', i);
      });
    });

    // Une rubrique s'anime quand elle entre à l'écran, et se remet en place
    // quand elle en est complètement sortie (pour rejouer au retour).
    if ('IntersectionObserver' in window) {
      var enter = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) en.target.classList.add('is-in'); });
      }, { rootMargin: '0px 0px -18% 0px', threshold: 0.08 });
      var leave = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (!en.isIntersecting) en.target.classList.remove('is-in'); });
      }, { rootMargin: '25% 0px 25% 0px', threshold: 0 });
      blocks.forEach(function (b) { enter.observe(b); if (!LITE) leave.observe(b); });
    } else {
      blocks.forEach(function (b) { b.classList.add('is-in'); });
    }

    function setActive(i) {
      if (i === active) return;
      active = i;
      tabs.forEach(function (t, k) {
        if (k === i) t.setAttribute('aria-current', 'location'); else t.removeAttribute('aria-current');
        if (k !== i) t.style.removeProperty('--p');
      });
      // L'onglet actif reste visible dans la barre (elle défile sur mobile).
      var r = tabs[i].getBoundingClientRect(), lr = tabList.getBoundingClientRect();
      if (r.left < lr.left + 8 || r.right > lr.right - 8) {
        tabList.scrollTo({ left: tabList.scrollLeft + r.left - lr.left - 20, behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    }

    var queued = false;
    function frame() {
      queued = false;
      var vh = window.innerHeight;
      var line = vh * 0.5; // la rubrique qui traverse le milieu de l'écran est l'active
      var current = 0;
      var fill = 0;
      blocks.forEach(function (b, i) {
        var r = b.getBoundingClientRect();
        if (r.top <= line) {
          current = i;
          fill = Math.min(1, Math.max(0, (line - r.top) / Math.max(1, r.height)));
        }
        if (reduceMotion || LITE || r.bottom < -80 || r.top > vh + 80) return;
        // Le plat tourne et grossit légèrement pendant qu'il traverse l'écran.
        var p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
        discs[i].style.setProperty('--turn', ((p - 0.5) * 70).toFixed(1) + 'deg');
        discs[i].style.setProperty('--zoom', (0.9 + 0.1 * Math.min(1, p * 2.4)).toFixed(3));
      });
      setActive(current);
      if (!LITE) tabs[current].style.setProperty('--p', fill.toFixed(3));
    }
    function queue() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    queue();
  })();

  /* ======================================================================
     Sections épinglées : la page défile, les images glissent sur le côté
     ====================================================================== */
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  var pinning = (function () {
    var list = [];
    var ticking = false;
    var last = 0;

    function measure(p) {
      var vh = p.sticky.offsetHeight;
      var travel = p.el.offsetHeight - vh;
      p.target = travel > 0 ? clamp01(-p.el.getBoundingClientRect().top / travel) : 0;
    }

    function frame(now) {
      ticking = false;
      var dt = last ? Math.min(100, now - last) : 16;
      last = now;
      var again = false;
      list.forEach(function (p) {
        if (!p.on) return;
        var d = p.target - p.value;
        if (d === 0) return;
        // Lissage : le glissement rattrape le défilement en douceur.
        if (Math.abs(d) < 0.0004) p.value = p.target;
        else { p.value += d * (1 - Math.exp(-dt / 130)); again = true; }
        p.update(p.value);
      });
      if (again) schedule(); else last = 0;
    }
    function schedule() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }

    function onScroll() {
      list.forEach(function (p) { if (p.on) measure(p); });
      schedule();
    }

    function layout() {
      list.forEach(function (p) {
        p.el.classList.remove('is-pinned');
        p.host.classList.remove('has-pin');
        p.el.style.height = '';
        p.on = false;
        if (reduceMotion) { p.mode(false); return; }
        p.el.classList.add('is-pinned');
        p.host.classList.add('has-pin');
        var room = p.sticky.clientHeight - parseFloat(getComputedStyle(p.sticky).paddingTop);
        var travel = p.travel();
        // Si le contenu ne tient pas dans l'écran, on garde le défilement classique.
        if (p.inner.offsetHeight > room - 6 || travel < 60) {
          p.el.classList.remove('is-pinned');
          p.host.classList.remove('has-pin');
          p.mode(false);
          return;
        }
        p.el.style.height = Math.round(p.sticky.offsetHeight + travel) + 'px';
        p.on = true;
        p.mode(true);
        measure(p);
        p.value = p.target;
        p.update(p.value);
      });
    }

    var lw = window.innerWidth, lh = window.innerHeight, timer = 0;
    window.addEventListener('resize', function () {
      // Sur mobile, la barre d'adresse fait varier la hauteur : on l'ignore.
      if (window.innerWidth === lw && Math.abs(window.innerHeight - lh) < 120) return;
      lw = window.innerWidth; lh = window.innerHeight;
      clearTimeout(timer);
      timer = setTimeout(layout, 160);
    });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('load', layout);

    return {
      add: function (p) { p.on = false; p.value = 0; p.target = 0; list.push(p); },
      layout: layout
    };
  })();

  /* ======================================================================
     Sliders : les quatre coins, la galerie
     ====================================================================== */
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  var HOLD = 0.07; // la première et la dernière image restent posées un instant

  $$('[data-slider]').forEach(function (slider) {
    var track = $('[data-slider-track]', slider);
    var items = $$(':scope > li', track);
    var prev = $('[data-slider-prev]', slider);
    var next = $('[data-slider-next]', slider);
    var indexEl = $('[data-slider-index]', slider);
    var totalEl = $('[data-slider-total]', slider);
    var captionEl = $('[data-slider-caption]', slider);
    var bar = $('[data-slider-progress]', slider);
    var pinEl = $('[data-pin]', slider);
    var sticky = pinEl ? $('.pin__sticky', pinEl) : null;
    var roman = slider.getAttribute('data-numerals') === 'roman';
    var current = -1;
    var pinned = false;
    var x = 0;                 // glissement en mode épinglé (px)
    var offsets = [], widths = [], visible = 0, max = 0;

    if (totalEl) totalEl.textContent = two(items.length);

    function metrics() {
      var pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
      var first = items[0].offsetLeft;
      offsets = items.map(function (it) { return it.offsetLeft - first; });
      widths = items.map(function (it) { return it.offsetWidth; });
      visible = track.clientWidth - 2 * pad;
      var n = items.length - 1;
      max = Math.max(0, offsets[n] + widths[n] - visible);
    }

    function pos() { return pinned ? x : track.scrollLeft; }

    function nearest() {
      var p = pos();
      if (p >= max - 4) return items.length - 1;
      var best = 0, bestDist = Infinity;
      offsets.forEach(function (o, i) {
        var d = Math.abs(o - p);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      return best;
    }

    function update() {
      var p = pos();
      prev.disabled = p <= 4;
      next.disabled = p >= max - 4;
      if (bar && !pinned) bar.style.transform = 'scaleX(' + (max ? clamp01(p / max) : 0).toFixed(4) + ')';
      var i = nearest();
      if (i === current) return;
      current = i;
      if (indexEl) indexEl.textContent = roman ? ROMAN[i] : two(i + 1);
      if (captionEl) {
        var img = $('img', items[i]);
        captionEl.textContent = img ? (img.getAttribute('data-caption') || '') : '';
      }
    }

    function go(i) {
      i = Math.max(0, Math.min(items.length - 1, i));
      var left = Math.min(offsets[i], max);
      var behavior = reduceMotion ? 'auto' : 'smooth';
      if (pinned) {
        // En mode épinglé, c'est la page qui défile jusqu'à l'image voulue.
        var top = pinEl.getBoundingClientRect().top + window.scrollY;
        var travel = pinEl.offsetHeight - sticky.offsetHeight;
        var q = max ? left / max : 0;
        window.scrollTo({ top: top + travel * (HOLD + (1 - 2 * HOLD) * q), behavior: behavior });
      } else {
        track.scrollTo({ left: left, behavior: behavior });
      }
    }

    prev.addEventListener('click', function () { go(nearest() - 1); });
    next.addEventListener('click', function () {
      var i = nearest();
      go(offsets[i] > pos() + 4 ? i : i + 1);
    });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(nearest() + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(nearest() - 1); }
    });

    var raf = 0;
    track.addEventListener('scroll', function () {
      if (raf || pinned) return;
      raf = requestAnimationFrame(function () { raf = 0; update(); });
    }, { passive: true });
    window.addEventListener('resize', function () { metrics(); update(); });

    // Glisser à la souris (hors mode épinglé ; au doigt, le défilement natif suffit).
    var drag = null;
    track.addEventListener('pointerdown', function (e) {
      if (pinned || e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, left: track.scrollLeft, moved: false };
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; track.classList.add('is-dragging'); }
      if (drag.moved) track.scrollLeft = drag.left - dx;
    });
    window.addEventListener('pointerup', function () {
      if (!drag) return;
      var moved = drag.moved;
      drag = null;
      if (moved) { track.classList.remove('is-dragging'); go(nearest()); }
    });

    if (pinEl) {
      pinning.add({
        el: pinEl,
        host: slider,
        sticky: sticky,
        inner: $('.pin__inner', pinEl),
        // Longueur de défilement : à peu près la distance que les images parcourent.
        travel: function () { metrics(); return max / (1 - 2 * HOLD); },
        mode: function (on) {
          pinned = on;
          if (on) track.scrollLeft = 0;
          else {
            x = 0;
            track.style.transform = '';
            items.forEach(function (it) { it.style.removeProperty('--k'); });
          }
          metrics();
          current = -1;
          update();
        },
        update: function (v) {
          var q = clamp01((v - HOLD) / (1 - 2 * HOLD));
          x = q * max;
          track.style.transform = 'translate3d(' + (-x).toFixed(1) + 'px,0,0)';
          if (bar) bar.style.transform = 'scaleX(' + q.toFixed(4) + ')';
          // Chaque photo glisse un peu moins vite que son cadre (effet de profondeur).
          for (var i = 0; !LITE && i < items.length; i++) {
            var c = (offsets[i] + widths[i] / 2 - x - visible / 2) / visible;
            items[i].style.setProperty('--k', Math.max(-1, Math.min(1, c)).toFixed(3));
          }
          update();
        }
      });
    }

    metrics();
    update();
  });

  pinning.layout();

  // Écran de diagnostic : seulement si l'adresse se termine par ?diag.
  if (/[?&]diag\b/.test(location.search)) {
    var diag = document.createElement('script');
    diag.src = 'assets/js/diag.js?v=5';
    document.body.appendChild(diag);
  }
})();
