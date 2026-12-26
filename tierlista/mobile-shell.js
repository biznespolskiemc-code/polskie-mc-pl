/* POLSKIEMC.PL — wspólny Liquid Glass + mobilna nawigacja */
(() => {
  "use strict";

  const nav = document.getElementById("mobileGlassNav");
  const glow = document.querySelector(".mobile-bottom-glow");
  if (!nav) return;

  function initLiquidGlassSpring() {
    // Główna tierlista ma już oryginalny, inline'owy silnik. Nie dubluj jego eventów.
    if (nav.dataset.springEngine === "inline" || nav.dataset.spring !== "true") return;

    const ind = document.getElementById("glassIndicator");
    if (!ind || nav.dataset.springInitialized === "true") return;

    const items = [...nav.querySelectorAll(".glass-item")];
    if (!items.length) return;
    nav.dataset.springInitialized = "true";

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let xs = [], w = 0;
    let x = 0, v = 0, target = 0;
    let pressed = 0, dragging = false, moved = false;
    let startX = 0, pid = null, suppressClick = false;
    let raf = 0, last = 0, navigating = false;

    const clean = path => path.replace(/index\.html$/, "").replace(/\.html$/, "").replace(/\/+$/, "") || "/";
    const here = clean(location.pathname);
    const isAuthTrigger = el => el.classList.contains("glass-auth-trigger");
    let pageIndex = items.findIndex(el => !isAuthTrigger(el) && clean(new URL(el.href, location.href).pathname) === here);
    // Podstrony konta (ustawienia, rekrutacja, Tier Test) wskazują zakładkę Konto.
    if (pageIndex < 0) pageIndex = items.findIndex(isAuthTrigger);
    let active = -1;

    function measure() {
      const navRect = nav.getBoundingClientRect();
      const firstRect = items[0].getBoundingClientRect();
      if (navRect.width <= 0 || firstRect.width <= 0) return false;
      xs = items.map(item => item.getBoundingClientRect().left - navRect.left);
      w = firstRect.width;
      ind.style.width = w + "px";
      return true;
    }

    function setActive(index) {
      if (index < 0 || index >= items.length || index === active) return;
      active = index;
      items.forEach((item, n) => {
        item.classList.toggle("active", n === index);
        if (n === index) item.setAttribute("aria-current", "page");
        else item.removeAttribute("aria-current");
      });
    }

    function nearest(pointerX) {
      const rel = pointerX - nav.getBoundingClientRect().left;
      let best = 0, distance = Infinity;
      items.forEach((_, index) => {
        const currentDistance = Math.abs(rel - (xs[index] + w / 2));
        if (currentDistance < distance) { distance = currentDistance; best = index; }
      });
      return best;
    }

    function render() {
      const stretch = Math.min(Math.abs(v) / 1800, 0.4);
      const scaleX = 1 + stretch + pressed * 0.07;
      const scaleY = 1 - stretch * 0.4 + pressed * 0.07;
      ind.style.transform = `translate3d(${x}px,0,0) scale(${scaleX},${scaleY})`;
    }

    function tick(time) {
      const dt = Math.min((time - last) / 1000 || 0.016, 0.032);
      last = time;
      const spring = dragging ? 520 : 230;
      const damping = dragging ? 40 : 19;
      v += (-spring * (x - target) - damping * v) * dt;
      x += v * dt;
      pressed += ((dragging ? 1 : 0) - pressed) * Math.min(1, dt * 14);
      render();
      const settled = Math.abs(v) < 2 && Math.abs(x - target) < 0.1 && Math.abs(pressed - (dragging ? 1 : 0)) < 0.01;
      if (settled && !dragging) {
        x = target; v = 0; pressed = 0; render(); raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
    }

    function run() {
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }

    function snapTo(index, instant = false) {
      if (index < 0 || index >= xs.length) return;
      target = xs[index];
      if (instant || reduce) { x = target; v = 0; pressed = 0; render(); }
      else run();
    }

    function go(index) {
      if (index < 0 || index >= items.length) return;
      ind.style.opacity = "1";
      setActive(index);
      snapTo(index);
      if (isAuthTrigger(items[index])) {
        const accountButton = document.getElementById("pageAccountButton") || document.getElementById("authOpenButton");
        if (accountButton) accountButton.click();
        else items[index].click();
        return;
      }
      if (index === pageIndex || navigating) return;
      navigating = true;
      window.setTimeout(() => location.assign(items[index].href), reduce ? 0 : 300);
    }

    items.forEach((item, index) => {
      item.addEventListener("click", event => {
        if (suppressClick) {
          event.preventDefault();
          suppressClick = false;
          return;
        }
        if (isAuthTrigger(item)) {
          // page-account.js obsługuje kliknięcie przycisku Konto; tutaj poruszamy tylko szkło.
          ind.style.opacity = "1";
          setActive(index);
          snapTo(index);
          return;
        }
        event.preventDefault();
        go(index);
      });
    });

    nav.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (!xs.length) return;
      ind.style.opacity = "1";
      pid = event.pointerId;
      startX = event.clientX;
      moved = false;
      dragging = false;
      pressed = 0.0001;
      run();
    });

    nav.addEventListener("pointermove", event => {
      if (event.pointerId !== pid) return;
      if (!moved && Math.abs(event.clientX - startX) > 6) {
        moved = true;
        dragging = true;
        try { nav.setPointerCapture(pid); } catch (_) {}
      }
      if (!moved) return;
      const rect = nav.getBoundingClientRect();
      target = Math.max(xs[0], Math.min(xs[xs.length - 1], event.clientX - rect.left - w / 2));
      setActive(nearest(event.clientX));
      run();
    });

    nav.addEventListener("pointerup", event => {
      if (event.pointerId !== pid) return;
      const wasDragged = moved;
      pid = null; dragging = false; moved = false;
      if (wasDragged) {
        suppressClick = true;
        window.setTimeout(() => { suppressClick = false; }, 80);
        go(nearest(event.clientX));
      } else {
        run();
      }
    });

    nav.addEventListener("pointercancel", event => {
      if (event.pointerId !== pid) return;
      pid = null; dragging = false; moved = false;
      setActive(pageIndex);
      if (pageIndex < 0) ind.style.opacity = "0";
      else snapTo(pageIndex);
    });

    function init() {
      if (!measure()) return;
      setActive(pageIndex);
      if (pageIndex < 0) {
        ind.style.opacity = "0";
        snapTo(0, true);
      } else {
        ind.style.opacity = "1";
        snapTo(pageIndex, true);
      }
    }

    init();
    window.addEventListener("load", init);
    window.addEventListener("resize", init, { passive: true });
    window.addEventListener("pageshow", event => { navigating = false; if (event.persisted) init(); });
    if ("ResizeObserver" in window) new ResizeObserver(init).observe(nav);
  }

  initLiquidGlassSpring();

  // Ukrywanie paska podczas przewijania w dół (wspólne dla wszystkich podstron).
  let lastY = Math.max(0, window.scrollY || 0);
  let locked = false;
  const show = () => {
    nav.classList.remove("is-hidden");
    if (glow) glow.classList.remove("is-hidden");
  };
  const hide = () => {
    nav.classList.add("is-hidden");
    if (glow) glow.classList.add("is-hidden");
  };

  function onScroll() {
    if (locked || !window.matchMedia("(max-width: 800px)").matches) return;
    locked = true;
    requestAnimationFrame(() => {
      const currentY = Math.max(0, window.scrollY || 0);
      const delta = currentY - lastY;
      if (currentY < 72 || delta < -5) show();
      else if (currentY > 115 && delta > 5) hide();
      lastY = currentY;
      locked = false;
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("touchstart", event => {
    if (!window.matchMedia("(max-width: 800px)").matches) return;
    const touch = event.touches && event.touches[0];
    if (touch && touch.clientY > window.innerHeight - 78) show();
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (window.matchMedia("(max-width: 800px)").matches) show();
    else { nav.classList.remove("is-hidden"); if (glow) glow.classList.remove("is-hidden"); }
  }, { passive: true });
})();
