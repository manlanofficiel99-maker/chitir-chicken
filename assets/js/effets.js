/* Chitir Chicken · Ouaga 2000 — apparitions au défilement, parallaxe, bandeau */
(function () {
  'use strict';

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  // Écran tactile : version allégée (moins d'éléments animés, pas de parallaxe).
  var LITE = document.documentElement.classList.contains('lite');

  // Les animations en boucle s'arrêtent quand elles sont hors de l'écran.
  if ('IntersectionObserver' in window) {
    var loops = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { en.target.classList.toggle('is-offscreen', !en.isIntersecting); });
    }, { rootMargin: '80px 0px' });
    $$('.marquee, .sticker, .journey__hint').forEach(function (el) { loops.observe(el); });
  }

  /* ---------- Apparitions ---------- */
  function mark(selector, type) {
    $$(selector).forEach(function (el) {
      if (!el.hasAttribute('data-reveal')) el.setAttribute('data-reveal', type);
    });
  }

  // Titres découpés en mots ; l'italique doré (<em>) est conservé.
  (LITE ? [] : $$('.section .title')).forEach(function (h) {
    var label = h.textContent.replace(/\s+/g, ' ').trim();
    var index = 0;
    function wrap(text, into, em) {
      text.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { into.appendChild(document.createTextNode(' ')); return; }
        var outer = document.createElement('span');
        outer.className = 'word';
        var inner = document.createElement(em ? 'em' : 'span');
        inner.className = 'word__in';
        inner.style.setProperty('--w', index++);
        inner.textContent = part;
        outer.appendChild(inner);
        into.appendChild(outer);
      });
    }
    var holder = document.createElement('span');
    holder.setAttribute('aria-hidden', 'true');
    Array.prototype.slice.call(h.childNodes).forEach(function (node) {
      if (node.nodeType === 3) wrap(node.textContent, holder, false);
      else if (node.nodeName === 'EM') wrap(node.textContent, holder, true);
    });
    h.textContent = '';
    h.setAttribute('aria-label', label);
    h.appendChild(holder);
    h.setAttribute('data-reveal', 'split');
  });

  if (LITE) mark('.section .title', 'up');
  mark('.maison__img, .lieu__img, .shot', 'photo');
  // La carte a ses propres animations (voir main.js) : on ne la marque pas ici.
  mark('.section__head .label, .maison .label, .galerie__head .label, .infos .label, .section__lead, ' +
       '.carte__note, .maison__body > *, .infos__actions, .fact', 'up');
  // Le pied de page n'est pas animé : sa dernière ligne, collée au bas de la page,
  // n'atteindrait jamais le seuil d'apparition et resterait invisible.

  function reveal(el, delay) {
    el.style.setProperty('--d', delay + 'ms');
    el.classList.add('is-in');
    // Une fois l'animation finie, l'élément redevient normal.
    setTimeout(function () {
      if (el.getAttribute('data-reveal') === 'split') return;
      el.removeAttribute('data-reveal');
      el.classList.remove('is-in');
      el.style.removeProperty('--d');
    }, delay + (LITE ? 900 : 1900));
  }

  var targets = $$('[data-reveal]');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      // Les éléments qui entrent ensemble apparaissent en cascade.
      var entering = entries.filter(function (e) { return e.isIntersecting; })
        .sort(function (a, b) {
          return a.target.compareDocumentPosition(b.target) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });
      entering.forEach(function (e, i) {
        io.unobserve(e.target);
        reveal(e.target, Math.min(i, 7) * 80);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    targets.forEach(function (t) { io.observe(t); });
  } else {
    targets.forEach(function (t) { reveal(t, 0); });
  }

  /* ---------- Parallaxe et bandeau ---------- */
  if (LITE) return;
  var parallax = $$('[data-parallax]');
  var marquee = document.querySelector('.marquee');
  var mark2 = document.querySelector('.footer__mark');
  var queued = false;
  var lastY = window.scrollY;
  var skew = 0;

  function onFrame() {
    queued = false;
    var vh = window.innerHeight;

    parallax.forEach(function (el) {
      var r = el.parentNode.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) return;
      var offset = ((r.top + r.height / 2) - vh / 2) / vh;
      el.style.transform = 'translate3d(0,' + (-offset * parseFloat(el.getAttribute('data-parallax'))).toFixed(1) + 'px,0)';
    });

    // Le grand « Chitir » du pied de page monte doucement.
    if (mark2) {
      var fr = mark2.getBoundingClientRect();
      if (fr.top < vh) {
        var p = Math.min(1, Math.max(0, (vh - fr.top) / (vh * 0.9)));
        mark2.style.transform = 'translate3d(0,' + ((1 - p) * 28).toFixed(1) + '%,0)';
        mark2.style.opacity = (0.25 + p * 0.75).toFixed(2);
      }
    }

    // Le bandeau se penche un peu selon la vitesse du défilement.
    if (marquee) {
      var y = window.scrollY;
      var v = Math.max(-40, Math.min(40, y - lastY));
      lastY = y;
      skew += (-v * 0.3 - skew) * 0.2;
      marquee.style.setProperty('--skew', skew.toFixed(2) + 'deg');
      if (Math.abs(skew) > 0.05) queue();
    }
  }
  function queue() {
    if (!queued) { queued = true; requestAnimationFrame(onFrame); }
  }
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  queue();
})();
