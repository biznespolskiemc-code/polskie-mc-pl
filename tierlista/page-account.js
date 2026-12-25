/* Wspólne menu konta dla profile.html i ustawienia.html. */
(() => {
  "use strict";
  const API_BASE = "https://auth.polskiemc.pl";
  const API = {
    session: `${API_BASE}/auth/session`,
    logout: `${API_BASE}/auth/session/logout`,
  };
  const desktop = document.getElementById("pageAccountButton");
  const mobile = document.querySelector(".glass-auth-trigger");
  const menu = document.getElementById("pageAccountMenu");
  const nameNode = document.getElementById("pageAccountName");
  const logout = document.getElementById("pageLogoutButton");
  if (!desktop || !menu || !logout) return;

  let session = null;
  let openTrigger = null;

  function returnToCurrentPage() {
    return `${location.pathname}${location.search}`;
  }

  function loginUrl() {
    const target = encodeURIComponent(returnToCurrentPage());
    return `tierlista.html?login=1&return=${target}`;
  }

  function setAvatar(button, playerName) {
    const image = document.createElement("img");
    image.className = "nav-login-avatar";
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.dataset.fallbackApplied = "false";
    image.src = `https://mc-heads.net/avatar/${encodeURIComponent(playerName)}/64`;
    image.addEventListener("error", () => {
      if (image.dataset.fallbackApplied !== "true") {
        image.dataset.fallbackApplied = "true";
        image.src = "https://mc-heads.net/avatar/Steve/64";
      } else {
        image.remove();
      }
    });
    button.replaceChildren(image);
    button.classList.add("nav-login--logged-in");
    button.title = `Konto: ${playerName}`;
  }

  function render() {
    const loggedIn = Boolean(session?.authenticated && session?.player?.name);
    if (loggedIn) {
      nameNode.textContent = session.player.name;
      setAvatar(desktop, session.player.name);
      desktop.href = "#account";
      desktop.setAttribute("aria-label", `Konto ${session.player.name}`);
      if (mobile) {
        mobile.setAttribute("aria-label", `Konto ${session.player.name}`);
        mobile.dataset.loggedIn = "true";
        const icon = mobile.querySelector(".glass-icon");
        if (icon && !icon.querySelector("img")) {
          const img = document.createElement("img");
          img.className = "page-account-mobile-avatar";
          img.alt = "";
          img.src = `https://mc-heads.net/avatar/${encodeURIComponent(session.player.name)}/64`;
          img.onerror = () => { img.src = "https://mc-heads.net/avatar/Steve/64"; img.onerror = null; };
          icon.replaceChildren(img);
        }
      }
    } else {
      session = null;
      desktop.classList.remove("nav-login--logged-in");
      desktop.textContent = "ZALOGUJ SIĘ";
      desktop.href = loginUrl();
      desktop.removeAttribute("title");
      desktop.setAttribute("aria-label", "Zaloguj się");
      if (mobile) {
        mobile.dataset.loggedIn = "false";
        mobile.setAttribute("aria-label", "Zaloguj się");
        const icon = mobile.querySelector(".glass-icon");
        if (icon && !icon.querySelector("svg")) {
          icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></svg>';
        }
      }
      closeMenu();
    }
  }

  async function loadSession() {
    try {
      const response = await fetch(API.session, {
        method: "GET", credentials: "include", cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const data = await response.json();
      session = response.ok && data?.authenticated === true ? data : null;
    } catch {
      session = null;
    }
    render();
  }

  function positionMenu(trigger) {
    const rect = trigger.getBoundingClientRect();
    const width = menu.offsetWidth || 224;
    const height = menu.offsetHeight || 210;
    const left = Math.max(12, Math.min(rect.right - width, innerWidth - width - 12));
    let top = rect.bottom + 9;
    if (top + height > innerHeight - 10) top = rect.top - height - 9;
    menu.style.left = `${left}px`;
    menu.style.top = `${Math.max(10, Math.min(top, innerHeight - height - 10))}px`;
  }

  function closeMenu() {
    if (menu.hidden) return;
    menu.hidden = true;
    menu.setAttribute("aria-hidden", "true");
    menu.classList.remove("is-open");
    if (openTrigger) openTrigger.setAttribute("aria-expanded", "false");
    openTrigger = null;
  }

  function toggleMenu(trigger) {
    if (!session) {
      location.href = loginUrl();
      return;
    }
    if (!menu.hidden && openTrigger === trigger) {
      closeMenu();
      return;
    }
    closeMenu();
    openTrigger = trigger;
    menu.hidden = false;
    menu.setAttribute("aria-hidden", "false");
    menu.style.visibility = "hidden";
    positionMenu(trigger);
    menu.style.visibility = "visible";
    requestAnimationFrame(() => menu.classList.add("is-open"));
    trigger.setAttribute("aria-expanded", "true");
  }

  desktop.addEventListener("click", (event) => {
    if (!session) return;
    event.preventDefault();
    toggleMenu(desktop);
  });
  if (mobile) mobile.addEventListener("click", (event) => {
    event.preventDefault();
    toggleMenu(mobile);
  });
  document.addEventListener("pointerdown", (event) => {
    if (menu.hidden) return;
    if (menu.contains(event.target) || desktop.contains(event.target) || (mobile && mobile.contains(event.target))) return;
    closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
  window.addEventListener("resize", () => { if (!menu.hidden && openTrigger) positionMenu(openTrigger); });
  window.addEventListener("scroll", closeMenu, true);

  logout.addEventListener("click", async () => {
    logout.disabled = true;
    try {
      await fetch(API.logout, {
        method: "POST", credentials: "include", cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: "{}",
      });
      session = null;
      closeMenu();
      location.reload();
    } catch {
      logout.disabled = false;
      logout.textContent = "Nie udało się wylogować";
    }
  });

  loadSession();
})();
