/* Chitir Chicken — écran de diagnostic.
   Chargé seulement quand l'adresse se termine par ?diag. Il affiche, en bas de
   l'écran, ce que le téléphone vit vraiment : connexion, musique, vidéo, fluidité.
   Une capture d'écran de ce bandeau suffit pour comprendre un souci. */
(function () {
  'use strict';

  var facts = window.CHITIR_FACTS || {};
  var video = document.querySelector('.journey__video');
  var conn = navigator.connection || {};

  var box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:6px 8px;' +
    'font:11px/1.4 monospace;color:#fff;background:rgba(0,0,0,.85);pointer-events:none;white-space:pre-wrap';
  document.body.appendChild(box);

  function sec(ms) { return (ms / 1000).toFixed(1).replace('.', ',') + ' s'; }

  // Blocages de la page (plus de 50 ms sans pouvoir répondre).
  var blocks = { n: 0, max: 0 };
  try {
    new PerformanceObserver(function (list) {
      list.getEntries().forEach(function (e) {
        blocks.n++;
        if (e.duration > blocks.max) blocks.max = e.duration;
      });
    }).observe({ entryTypes: ['longtask'] });
  } catch (e) {}

  // Images par seconde, et le minimum pendant le défilement.
  var frames = 0, fps = 0, fpsMin = 0, lastFps = performance.now(), lastScroll = 0;
  window.addEventListener('scroll', function () { lastScroll = performance.now(); }, { passive: true });
  function loop(now) {
    frames++;
    if (now - lastFps >= 1000) {
      fps = Math.round(frames * 1000 / (now - lastFps));
      frames = 0;
      lastFps = now;
      if (now - lastScroll < 1200 && (!fpsMin || fps < fpsMin)) fpsMin = fps;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Musique : on compare le temps joué au temps réel pour compter les trous.
  var music = { played: 0, holes: 0, holeMs: 0, events: {} };
  var hooked = null, lastT = 0, lastWall = 0;
  function hook(tag) {
    hooked = tag;
    ['waiting', 'stalled', 'pause', 'error'].forEach(function (name) {
      tag.addEventListener(name, function () {
        if (tag.loop) music.events[name] = (music.events[name] || 0) + 1;
      });
    });
  }
  setInterval(function () {
    var tag = facts.tag;
    var now = performance.now();
    if (tag && tag !== hooked) hook(tag);
    if (tag && tag.loop && !tag.paused && !document.hidden && tag.currentTime > 1) {
      var wall = (now - lastWall) / 1000;
      var got = tag.currentTime - lastT;
      if (lastWall && got >= 0 && wall < 2) {
        music.played += got;
        if (wall - got > 0.15) { music.holes++; music.holeMs += (wall - got) * 1000; }
      }
      lastT = tag.currentTime;
      lastWall = now;
    } else {
      lastWall = 0;
    }
  }, 250);

  function count(name) { return music.events[name] || 0; }

  function draw() {
    var lines = [];
    var net = conn.effectiveType ? conn.effectiveType + (conn.downlink ? ' ' + String(conn.downlink).replace('.', ',') + ' Mb/s' : '') : 'inconnu';
    lines.push('Diagnostic v5 · réseau ' + net +
      (navigator.hardwareConcurrency ? ' · ' + navigator.hardwareConcurrency + ' cœurs' : '') +
      (navigator.deviceMemory ? ' · ' + navigator.deviceMemory + ' Go' : ''));

    var m = 'Musique : ';
    if (!facts.tag) m += facts.musiqueMs ? 'prête en ' + sec(facts.musiqueMs) + ', pas lancée' : 'pas lancée';
    else if (!facts.musique) m += 'en attente du fichier';
    else {
      m += facts.musique + (facts.musiqueMs ? ' (' + sec(facts.musiqueMs) + ')' : '') +
        ' · ' + Math.round(music.played) + ' s jouées · ' + music.holes + ' trou(s)' +
        (music.holes ? ' = ' + sec(music.holeMs) : '') +
        ' · pauses ' + count('pause') + ', attentes ' + (count('waiting') + count('stalled')) +
        (count('error') ? ', erreurs ' + count('error') : '');
    }
    lines.push(m);

    var v = 'Vidéo : ' + (facts.video || '?') + (facts.videoMs ? ' (' + sec(facts.videoMs) + ')' : ' en chargement');
    if (video && video.getVideoPlaybackQuality) {
      var q = video.getVideoPlaybackQuality();
      v += ' · images perdues ' + q.droppedVideoFrames + '/' + q.totalVideoFrames;
    }
    lines.push(v);

    lines.push('Page : ' + blocks.n + ' blocage(s)' + (blocks.n ? ', le pire ' + Math.round(blocks.max) + ' ms' : '') +
      ' · ' + fps + ' images/s' + (fpsMin ? ' (mini ' + fpsMin + ' en défilant)' : ''));

    box.textContent = lines.join('\n');
  }
  draw();
  setInterval(draw, 1000);
})();
