(() => {
  "use strict";
  const API = "https://auth.polskiemc.pl";
  const locked = document.getElementById("settingsLocked");
  const content = document.getElementById("settingsContent");
  const loginLink = document.getElementById("settingsLoginLink");
  const bioInput = document.getElementById("profileBio");
  const counter = document.getElementById("bioCounter");
  const saveButton = document.getElementById("saveBioButton");
  const bioFeedback = document.getElementById("bioFeedback");
  const discordName = document.getElementById("discordName");
  const discordDescription = document.getElementById("discordDescription");
  const discordConnect = document.getElementById("discordConnectButton");
  const discordDisconnect = document.getElementById("discordDisconnectButton");
  const discordFeedback = document.getElementById("discordFeedback");
  const discordState = document.getElementById("discordState");

  function feedback(node, text, kind = "") {
    node.textContent = text;
    node.className = "settings-feedback" + (kind ? ` ${kind}` : "");
  }

  function updateCounter() {
    const chars = Array.from(bioInput.value);
    if (chars.length > 50) bioInput.value = chars.slice(0, 50).join("");
    const length = Array.from(bioInput.value).length;
    counter.textContent = String(length);
    counter.style.color = length > 50 ? "#ff8298" : "";
    saveButton.disabled = length > 50;
  }

  async function request(url, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        method: options.method || "GET",
        mode: "cors",
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}) },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      });
    } catch (cause) {
      const error = new Error("network_or_cors_error");
      error.cause = cause;
      error.kind = "network";
      throw error;
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `HTTP ${response.status}`);
      error.status = response.status;
      error.code = data.error || "http_error";
      throw error;
    }
    return data;
  }

  function renderDiscord(profile) {
    const discord = profile.discord || { connected: false };
    discordConnect.hidden = true;
    discordDisconnect.hidden = true;
    const avatar = discordState.querySelector(".discord-avatar");
    avatar.replaceChildren();
    avatar.style.backgroundImage = "";
    avatar.style.backgroundColor = "#5865f2";
    if (discord.connected) {
      discordName.textContent = discord.username || "Połączone konto Discord";
      discordDescription.textContent = "Konto Discord jest przypisane do tego profilu Minecraft.";
      if (discord.avatarUrl) {
        avatar.style.backgroundImage = `url("${discord.avatarUrl}")`;
        avatar.style.backgroundSize = "cover";
        avatar.style.backgroundPosition = "center";
      }
      discordDisconnect.hidden = false;
    } else {
      const logo = document.createElement("img");
      logo.src = "../images/dc2.png";
      logo.alt = "";
      logo.setAttribute("aria-hidden", "true");
      avatar.appendChild(logo);
      discordName.textContent = "Discord niepołączony";
      discordDescription.textContent = profile.discordReady
        ? "Połącz konto, aby logować się przez Discord bez wpisywania PIN-u."
        : "Połączenie Discord wymaga konfiguracji aplikacji OAuth w Cloudflare.";
      discordConnect.hidden = !profile.discordReady;
      if (!profile.discordReady) feedback(discordFeedback, "Administrator musi dodać DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET i DISCORD_REDIRECT_URI w Workerze.");
    }
  }

  async function load() {
    try {
      const profile = await request(`${API}/auth/profile`);
      locked.classList.remove("is-visible");
      content.classList.remove("is-hidden");
      bioInput.value = profile.bio || "";
      updateCounter();
      renderDiscord(profile);
      const status = new URLSearchParams(location.search).get("discord");
      const messages = {
        linked: ["Konto Discord zostało połączone.", "success"],
        already_linked: ["To konto Discord jest już przypisane do innego profilu Minecraft.", "error"],
        unlink_first: ["Najpierw odłącz obecne konto Discord.", "error"],
        cancelled: ["Łączenie konta Discord zostało anulowane.", "error"],
        invalid_state: ["Nie udało się potwierdzić żądania Discord. Spróbuj ponownie.", "error"],
        not_configured: ["Logowanie Discord nie jest jeszcze skonfigurowane w Cloudflare.", "error"],
        token_error: ["Discord nie zaakceptował wymiany kodu OAuth.", "error"],
        profile_error: ["Nie udało się pobrać profilu Discord.", "error"],
        error: ["Nie udało się połączyć konta Discord.", "error"],
      };
      if (status && messages[status]) feedback(discordFeedback, messages[status][0], messages[status][1]);
    } catch (error) {
      if (error.status === 401) {
        locked.classList.add("is-visible");
        content.classList.add("is-hidden");
        return;
      }
      locked.classList.add("is-visible");
      content.classList.add("is-hidden");
      locked.querySelector("strong").textContent = "Nie udało się pobrać ustawień";
      const detail = locked.querySelector("p");
      if (error.status === 403 || error.code === "origin_not_allowed") {
        detail.textContent = `Cloudflare odrzucił domenę ${location.origin}. Sprawdź APP_ORIGINS w Workerze.`;
      } else if (error.status === 503 || error.code === "service_unavailable") {
        detail.textContent = "Worker zwrócił HTTP 503. Sprawdź dziennik błędów Workera i zapytania do D1.";
      } else if (error.status === 404) {
        detail.textContent = "API zwróciło HTTP 404. Sprawdź adres auth.polskiemc.pl i wdrożenie Workera.";
      } else if (error.kind === "network") {
        detail.textContent = `Telefon nie może odczytać odpowiedzi z API (błąd sieci lub CORS). Domena strony: ${location.origin}.`;
      } else if (error.status) {
        detail.textContent = `API zwróciło HTTP ${error.status} (${error.code || "unknown_error"}).`;
      } else {
        detail.textContent = `Nieoczekiwany błąd odpowiedzi API (${error.message || "unknown_error"}). Domena strony: ${location.origin}.`;
      }
      loginLink.hidden = true;
    }
  }

  bioInput.addEventListener("input", updateCounter);
  saveButton.addEventListener("click", async () => {
    updateCounter();
    if (Array.from(bioInput.value).length > 50) return;
    saveButton.disabled = true;
    feedback(bioFeedback, "Zapisywanie…");
    try {
      const result = await request(`${API}/auth/profile/bio`, { method: "POST", body: { bio: bioInput.value } });
      bioInput.value = result.bio || "";
      updateCounter();
      feedback(bioFeedback, "Biografia została zapisana.", "success");
    } catch (error) {
      feedback(bioFeedback, error.status === 401 ? "Sesja wygasła. Zaloguj się ponownie." : "Nie udało się zapisać biografii.", "error");
    } finally {
      updateCounter();
    }
  });

  discordDisconnect.addEventListener("click", async () => {
    discordDisconnect.disabled = true;
    feedback(discordFeedback, "Odłączanie Discord…");
    try {
      await request(`${API}/auth/discord/unlink`, { method: "POST", body: {} });
      feedback(discordFeedback, "Konto Discord zostało odłączone.", "success");
      await load();
    } catch {
      feedback(discordFeedback, "Nie udało się odłączyć konta Discord.", "error");
    } finally {
      discordDisconnect.disabled = false;
    }
  });

  load();
})();
