/* POLSKIEMC.PL — ukrywanie Liquid Glass przy przewijaniu w dół */
(() => {
  "use strict";
  const nav = document.getElementById("mobileGlassNav");
  const glow = document.querySelector(".mobile-bottom-glow");
  if (!nav || !glow) return;

  let lastY = Math.max(0, window.scrollY || 0);
  let locked = false;
  const show = () => {
    nav.classList.remove("is-hidden");
    glow.classList.remove("is-hidden");
  };
  const hide = () => {
    nav.classList.add("is-hidden");
    glow.classList.add("is-hidden");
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
  document.addEventListener("touchstart", (event) => {
    if (!window.matchMedia("(max-width: 800px)").matches) return;
    const touch = event.touches && event.touches[0];
    if (touch && touch.clientY > window.innerHeight - 78) show();
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (window.matchMedia("(max-width: 800px)").matches) show();
    else { nav.classList.remove("is-hidden"); glow.classList.remove("is-hidden"); }
  }, { passive: true });
})();
