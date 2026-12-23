(function () {
  'use strict';

  var FRAME_COUNT = 96;
  var FRAME_DIR = './frames/';
  var canvas = document.getElementById('scrollCanvas');
  var ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  var preloadOverlay = document.getElementById('preloadOverlay');
  var preloadLabel = document.getElementById('preloadLabel');
  var preloadFill = document.getElementById('preloadFill');
  var progressFill = document.getElementById('scrollProgressFill');

  var bitmaps = new Array(FRAME_COUNT);
  var loadedCount = 0;
  var currentFrame = 0;
  var targetFrame = 0;
  var lastDrawnIdx = -1;
  var rafId = null;
  var lastTime = 0;

  var viewWidth = 0;
  var viewHeight = 0;
  var scrollableHeight = 1;
  var lastScrollY = window.scrollY || 0;
  var topNavWrap = document.querySelector('.top-nav-wrap');
  var drawRect = { dx: 0, dy: 0, dw: 0, dh: 0 };

  function frameUrl(index) {
    var num = String(index + 1);
    while (num.length < 4) num = '0' + num;
    return FRAME_DIR + 'frame_' + num + '.webp';
  }

  function updateLayoutMetrics() {
    // Keep DPR = 1 for light, lag-free rendering on mobile and every device
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;
    canvas.width = viewWidth;
    canvas.height = viewHeight;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';

    var scale = Math.max(viewWidth / 1280, viewHeight / 720);
    drawRect.dw = Math.ceil(1280 * scale);
    drawRect.dh = Math.ceil(720 * scale);
    drawRect.dx = Math.round((viewWidth - drawRect.dw) * 0.5);
    drawRect.dy = Math.round((viewHeight - drawRect.dh) * 0.5);

    scrollableHeight = Math.max(1, document.documentElement.scrollHeight - viewHeight);
    lastDrawnIdx = -1;
    drawFrame(Math.round(currentFrame));
  }

  function findNearestLoaded(idx) {
    if (bitmaps[idx]) return bitmaps[idx];
    for (var offset = 1; offset < FRAME_COUNT; offset++) {
      if (idx - offset >= 0 && bitmaps[idx - offset]) return bitmaps[idx - offset];
      if (idx + offset < FRAME_COUNT && bitmaps[idx + offset]) return bitmaps[idx + offset];
    }
    return null;
  }

  function drawFrame(idx) {
    var clamped = idx < 0 ? 0 : (idx >= FRAME_COUNT ? FRAME_COUNT - 1 : idx);
    if (clamped === lastDrawnIdx) return;
    var bmp = findNearestLoaded(clamped);
    if (!bmp) return;
    lastDrawnIdx = clamped;
    ctx.drawImage(bmp, drawRect.dx, drawRect.dy, drawRect.dw, drawRect.dh);
  }

  function tick(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;

    var diff = targetFrame - currentFrame;
    if (Math.abs(diff) < 0.04) {
      currentFrame = targetFrame;
      drawFrame(Math.round(currentFrame));
      rafId = null;
      lastTime = 0;
      return;
    }

    var factor = 1 - Math.exp(-12 * dt);
    currentFrame += diff * factor;
    drawFrame(Math.round(currentFrame));
    rafId = window.requestAnimationFrame(tick);
  }

  function onScroll() {
    var curY = window.scrollY;
    var delta = curY - lastScrollY;
    if (topNavWrap) {
      if (curY > 80 && delta > 6) {
        topNavWrap.classList.add('is-nav-hidden');
        var drawer = document.getElementById('mobileMenuDrawer');
        var menuBtn = document.getElementById('mobileMenuBtn');
        if (drawer && !drawer.classList.contains('hidden')) {
          drawer.classList.add('hidden');
          if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
        }
      } else if (curY <= 40 || delta < -4) {
        topNavWrap.classList.remove('is-nav-hidden');
      }
    }
    lastScrollY = curY;

    var progress = Math.max(0, Math.min(1, curY / scrollableHeight));
    targetFrame = progress * (FRAME_COUNT - 1);
    if (progressFill) {
      progressFill.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
    }
    if (!rafId) {
      lastTime = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function markLoaded() {
    loadedCount += 1;
    var pct = Math.round((loadedCount / FRAME_COUNT) * 100);
    if (preloadLabel) preloadLabel.textContent = 'Loading… ' + pct + '%';
    if (preloadFill) preloadFill.style.width = pct + '%';
    if (loadedCount >= FRAME_COUNT && preloadOverlay) {
      preloadOverlay.classList.add('is-ready');
      updateLayoutMetrics();
    }
  }

  function preloadFrames() {
    var supportsBitmap = typeof window.createImageBitmap === 'function';
    var concurrency = 4;
    var nextToFetch = 0;

    function loadOne(idx) {
      if (supportsBitmap && window.fetch) {
        return fetch(frameUrl(idx))
          .then(function (r) { return r.blob(); })
          .then(function (blob) { return window.createImageBitmap(blob); })
          .then(function (bmp) {
            bitmaps[idx] = bmp;
            if (idx === 0) {
              lastDrawnIdx = -1;
              drawFrame(0);
            }
            markLoaded();
          })
          .catch(function () { markLoaded(); });
      }
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          bitmaps[idx] = img;
          if (idx === 0) {
            lastDrawnIdx = -1;
            drawFrame(0);
          }
          markLoaded();
          resolve();
        };
        img.onerror = function () {
          markLoaded();
          resolve();
        };
        img.src = frameUrl(idx);
      });
    }

    function worker() {
      if (nextToFetch >= FRAME_COUNT) return Promise.resolve();
      var idx = nextToFetch++;
      return loadOne(idx).then(worker);
    }

    loadOne(0).then(function () {
      nextToFetch = 1;
      for (var w = 0; w < concurrency; w++) {
        worker();
      }
    });
  }

  // Mobile 3-dot Menu Toggle
  function initMobileMenu() {
    var btn = document.getElementById('mobileMenuBtn');
    var drawer = document.getElementById('mobileMenuDrawer');
    if (!btn || !drawer) return;

    function closeMenu() {
      drawer.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    }

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var isHidden = drawer.classList.toggle('hidden');
      btn.setAttribute('aria-expanded', isHidden ? 'false' : 'true');
    });

    drawer.addEventListener('click', function (e) {
      if (e.target.closest('a')) closeMenu();
    });

    document.addEventListener('click', function (e) {
      if (!drawer.classList.contains('hidden') && !drawer.contains(e.target) && !btn.contains(e.target)) {
        closeMenu();
      }
    });
  }

  // Interactive Storylines Carousel
  function initStoryCarousel() {
    var viewport = document.getElementById('storyCarouselViewport');
    var prevBtn = document.getElementById('storyPrev');
    var nextBtn = document.getElementById('storyNext');
    var shell = document.getElementById('storyCarouselShell');
    if (!viewport) return;

    var paused = false;
    var stepPx = 276;

    function slideBy(dir) {
      var maxScroll = viewport.scrollWidth - viewport.clientWidth;
      if (maxScroll <= 0) return;
      if (dir > 0 && viewport.scrollLeft >= maxScroll - 8) {
        viewport.scrollTo({ left: 0, behavior: 'smooth' });
      } else if (dir < 0 && viewport.scrollLeft <= 8) {
        viewport.scrollTo({ left: maxScroll, behavior: 'smooth' });
      } else {
        viewport.scrollBy({ left: dir * stepPx, behavior: 'smooth' });
      }
    }

    if (prevBtn) prevBtn.addEventListener('click', function () { slideBy(-1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { slideBy(1); });

    if (shell) {
      shell.addEventListener('mouseenter', function () { paused = true; });
      shell.addEventListener('mouseleave', function () { paused = false; });
      shell.addEventListener('touchstart', function () { paused = true; }, { passive: true });
      shell.addEventListener('touchend', function () { paused = false; }, { passive: true });
    }

    var cards = viewport.querySelectorAll('.story-slide-card');
    viewport.addEventListener('click', function (e) {
      var card = e.target.closest('.story-slide-card');
      if (!card) return;
      var wasExpanded = card.classList.contains('is-expanded');
      for (var i = 0; i < cards.length; i++) cards[i].classList.remove('is-expanded');
      if (!wasExpanded) card.classList.add('is-expanded');
    });

    window.setInterval(function () {
      if (!paused) slideBy(1);
    }, 3600);
  }

  // Scroll Reveal Observer
  function initRevealObserver() {
    var els = document.querySelectorAll('.reveal-up');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) {
      for (var i = 0; i < els.length; i++) els[i].classList.add('is-visible');
      return;
    }
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    for (var j = 0; j < els.length; j++) obs.observe(els[j]);
  }

  // Contact Form Handler (static mailto draft + inline confirmation)
  function initContactForm() {
    var form = document.getElementById('contactForm');
    var status = document.getElementById('contactStatus');
    if (!form) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = (document.getElementById('contactName').value || '').trim();
      var email = (document.getElementById('contactEmail').value || '').trim();
      var msg = (document.getElementById('contactMessage').value || '').trim();
      if (!name || !email || !msg) return;

      var subject = encodeURIComponent('Bhavna Feedback from ' + name);
      var body = encodeURIComponent('Name: ' + name + '\nEmail: ' + email + '\n\n' + msg);
      if (status) {
        status.textContent = 'Opening your email app to send to Aryan…';
        status.classList.remove('hidden');
      }
      window.location.href = 'mailto:aaddisharmarkczw@gmail.com?subject=' + subject + '&body=' + body;
    });
  }

  updateLayoutMetrics();
  preloadFrames();
  initMobileMenu();
  initStoryCarousel();
  initRevealObserver();
  initContactForm();
  window.addEventListener('resize', updateLayoutMetrics, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
})();
