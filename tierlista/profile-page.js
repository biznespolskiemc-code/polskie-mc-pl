(() => {
  "use strict";
  const API = "https://auth.polskiemc.pl";
  const categories = [
    ["mace", "Mace"], ["breach-swap", "Breach Swap"], ["rocket-mace", "Rocket Mace"],
    ["spear-mace", "Spear Mace"], ["sword", "Sword"], ["axe", "Axe"], ["uhc", "UHC"],
    ["pot", "Pot"], ["crystal", "Crystal"], ["minecart", "Minecart"], ["diamond-smp", "Diamond SMP"],
  ];
  const results = document.getElementById("profileResults");
  const state = document.getElementById("profileState");
  const count = document.getElementById("profileCount");
  const search = document.getElementById("profileSearch");
  const sort = document.getElementById("profileSort");
  const loadMore = document.getElementById("profileLoadMore");
  const listView = document.getElementById("profileListView");
  const detailView = document.getElementById("profileDetailView");
  const detailContent = document.getElementById("profileDetailContent");
  const back = document.getElementById("profileBack");
  let page = 1;
  let pages = 1;
  let total = 0;
  let query = "";
  let timer = null;
  let loading = false;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatDate(timestamp) {
    if (!timestamp) return "Brak danych";
    try { return new Date(timestamp * 1000).toLocaleDateString("pl-PL", { day: "2-digit", month: "short", year: "numeric" }); }
    catch { return "Brak danych"; }
  }

  async function getJson(url) {
    const response = await fetch(url, { method: "GET", credentials: "omit", cache: "no-store", headers: { Accept: "application/json" } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data?.error || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function setState(title, message) {
    state.hidden = false;
    state.replaceChildren(el("strong", "", title), el("p", "", message));
  }

  function makeAvatar(name, className) {
    const image = el("img", className);
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.src = `https://mc-heads.net/avatar/${encodeURIComponent(name)}/96`;
    image.addEventListener("error", () => {
      if (image.dataset.fallback !== "true") {
        image.dataset.fallback = "true";
        image.src = "https://mc-heads.net/avatar/Steve/96";
      }
    });
    return image;
  }

  function makePlayerCard(player) {
    const card = el("a", "profile-result");
    card.href = `profile.html?uuid=${encodeURIComponent(player.uuid)}`;
    card.append(makeAvatar(player.username, "profile-result-avatar"));
    const main = el("div", "profile-result-main");
    main.append(el("div", "profile-result-name", player.username));
    main.append(el("div", "profile-result-bio", player.bio || "Brak biografii"));
    const stats = el("div", "profile-result-stats");
    const hasStats = Boolean(player.hasStats);
    stats.append(el("strong", "profile-result-points", hasStats ? String(player.totalPoints ?? 0) : "—"));
    stats.append(el("span", "profile-result-meta", hasStats ? `${player.activeCategories ?? 0}/11 tierów` : "Brak statystyk"));
    card.append(main, stats);
    return card;
  }

  async function loadPlayers(reset = false) {
    if (loading) return;
    loading = true;
    if (reset) {
      page = 1;
      results.replaceChildren();
      loadMore.hidden = true;
      count.textContent = "SZUKAM...";
      setState("Wyszukiwanie graczy…", "Pobieram listę profili.");
    }
    try {
      const params = new URLSearchParams({ q: query, sort: sort.value, page: String(page), limit: "24" });
      const data = await getJson(`${API}/profiles/search?${params}`);
      total = Number(data.total || 0);
      pages = Number(data.pages || 1);
      count.textContent = `${total} ${total === 1 ? "GRACZ" : "GRACZY"}`;
      if (reset) results.replaceChildren();
      for (const player of data.players || []) results.append(makePlayerCard(player));
      const hasAny = results.children.length > 0;
      state.hidden = hasAny;
      if (!hasAny) {
        setState(query ? "Nie znaleziono gracza" : "Katalog graczy jest pusty", query ? "Sprawdź pisownię nicku albo zmień frazę." : "Profile pojawią się automatycznie, gdy synchronizator profili zostanie zainstalowany na serwerze.");
      }
      loadMore.hidden = page >= pages || !hasAny;
      if (hasAny) loadMore.textContent = page < pages ? "POKAŻ WIĘCEJ" : "KONIEC LISTY";
    } catch (error) {
      count.textContent = "NIEDOSTĘPNE";
      setState("Nie udało się pobrać profili", error.status === 404 ? "Endpoint profili nie został jeszcze wdrożony." : "Sprawdź wdrożenie Cloudflare Worker i tabelę migracji profili.");
    } finally {
      loading = false;
    }
  }

  function addTierRow(container, title, tier) {
    const row = el("div", "profile-tier");
    row.append(el("span", "", title), el("strong", "", tier || "BRAK"));
    container.append(row);
  }

  async function openPlayer(uuid, updateUrl = true) {
    listView.hidden = true;
    detailView.classList.add("is-visible");
    detailContent.replaceChildren();
    detailContent.append(el("div", "profile-state", "Ładowanie profilu…"));
    if (updateUrl) history.pushState({ uuid }, "", `profile.html?uuid=${encodeURIComponent(uuid)}`);
    try {
      const data = await getJson(`${API}/profiles/player?uuid=${encodeURIComponent(uuid)}`);
      const player = data.player;
      detailContent.replaceChildren();
      const head = el("div", "profile-detail-head");
      head.append(makeAvatar(player.username, "profile-detail-avatar"));
      const identity = el("div", "profile-detail-identity");
      identity.append(el("h2", "profile-detail-name", player.username));
      identity.append(el("p", "profile-detail-bio", player.bio || "Ten gracz nie ustawił jeszcze biografii."));
      head.append(identity);
      const stats = el("div", "profile-stat-grid");
      [["PUNKTY", player.hasStats ? (player.totalPoints ?? 0) : "BRAK DANYCH"], ["AKTYWNE TIERY", player.hasStats ? `${player.activeCategories ?? 0}/11` : "BRAK DANYCH"], ["OSTATNIO WIDZIANY", formatDate(player.lastSeenAt)]].forEach(([label, value]) => {
        const card = el("div", "profile-stat");
        card.append(el("span", "", label), el("strong", "", String(value)));
        stats.append(card);
      });
      const title = el("h3", "profile-detail-section-title", "STATYSTYKI TRYBÓW");
      const grid = el("div", "profile-tier-grid");
      const playerTiers = player.tiers || {};
      categories.forEach(([id, label]) => addTierRow(grid, label, playerTiers[id] || null));
      detailContent.append(head, stats, title, grid);
      if (!player.hasStats) {
        const note = el("p", "settings-feedback", "Dane tierów nie zostały jeszcze zsynchronizowane z systemem rankingowym.");
        note.style.marginTop = "12px";
        detailContent.append(note);
      }
    } catch (error) {
      detailContent.replaceChildren();
      const box = el("div", "profile-state");
      box.append(el("strong", "", "Nie znaleziono profilu"), el("p", "", error.status === 404 ? "Ten gracz nie znajduje się jeszcze w katalogu." : "Nie udało się pobrać profilu z API."));
      detailContent.append(box);
    }
  }

  function showList(updateUrl = true) {
    detailView.classList.remove("is-visible");
    listView.hidden = false;
    if (updateUrl) history.pushState({}, "", "profile.html");
  }

  search.addEventListener("input", () => {
    query = search.value.trim();
    clearTimeout(timer);
    timer = setTimeout(() => loadPlayers(true), 250);
  });
  sort.addEventListener("change", () => loadPlayers(true));
  loadMore.addEventListener("click", () => { if (page < pages && !loading) { page += 1; loadPlayers(false); } });
  back.addEventListener("click", () => showList(true));
  window.addEventListener("popstate", () => {
    const uuid = new URLSearchParams(location.search).get("uuid");
    if (uuid) openPlayer(uuid, false); else showList(false);
  });

  const uuid = new URLSearchParams(location.search).get("uuid");
  if (uuid) openPlayer(uuid, false); else loadPlayers(true);
})();
