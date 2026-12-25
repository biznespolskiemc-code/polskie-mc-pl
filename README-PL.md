# POLSKIEMC.PL — Profile, ustawienia konta i połączenie Discord

Pakiet rozszerza istniejącą stronę, Cloudflare Worker + D1 oraz dotychczasowy system PIN. Nie zastępuje Twojego obecnego pluginu `/tiertest`.

## Co jest w paczce

- `tierlista/` — zaktualizowana tierlista oraz nowe `profile.html`, `ustawienia.html`, style i skrypty.
- `worker/` — rozszerzenie API o katalog graczy, biografie, statystyki tierów i łączenie Discord OAuth.
- `profile-sync-plugin/` — mały plugin Paper, który synchronizuje UUID i nick graczy przy wejściu oraz graczy online podczas startu.
- `.github/workflows/build-profile-sync.yml` — osobny workflow budujący wyłącznie `POLSKIEMC-ProfileSync`.

**Nie instaluj drugiego pluginu TierAuth i nie usuwaj obecnego pluginu POLAKCODE-TIERTEST.** ProfileSync nie rejestruje komend, więc nie koliduje z `/tiertest`.

## 1. Pliki strony na GitHubie

Rozpakuj ZIP. Skopiuj zawartość katalogu `tierlista/` z paczki do istniejącego katalogu `tierlista/` w repozytorium i zatwierdź zmiany w `main`.

Zastąp `tierlista.html` i `style-tierlista.css`; dodaj:
- `profile.html`
- `ustawienia.html`
- `style-profile.css`
- `page-account.js`
- `profile-page.js`
- `settings-page.js`

Nie usuwaj istniejących `../style-index.css`, `images/` ani innych zasobów witryny. Nowe strony korzystają z aktualnej nawigacji, stopki i motywu POLSKIEMC.PL.

W menu konta pozycje są ułożone: **Tier Test → Ustawienia → Wyloguj się**. W głównej nawigacji dotychczasowy link „Tier Test” jest zastąpiony przez „Profil”. W profilu istnieje osobna nawigacja: **Tier Test → Profil → Ustawienia**; ikona ustawień to samodzielna ikona koła zębatego bez strzałki.

## 2. Migracja Cloudflare D1 — wykonaj przed wdrożeniem nowego Workera

W panelu Cloudflare otwórz D1 → `polskiemc-auth` → Console. Skopiuj i wykonaj całą zawartość:

`worker/migrations/0002_profiles_discord.sql`

Migracja tworzy tabele `player_profiles`, `player_tiers`, `discord_links` i `discord_oauth_states`. Nie usuwaj obecnych tabel PIN-ów i sesji.

Migracja `0001_initial.sql` dokumentuje istniejące tabele PIN/sesji. Ponieważ zostały już wcześniej utworzone ręcznie, **nie wykonuj jej ponownie**. Wykonaj tylko `0002_profiles_discord.sql` raz.

## 3. Aktualizacja Cloudflare Worker

Skopiuj katalog `worker/` z paczki do głównego katalogu repozytorium, zachowując ścieżki:

- `worker/src/index.js` — zastąp istniejący Worker entrypoint,
- `worker/migrations/0002_profiles_discord.sql` — dodaj tę migrację,
- `worker/package.json` i `worker/wrangler.toml` — zachowaj strukturę z paczki; `wrangler.toml` zawiera Database ID przekazane w rozmowie.

W panelu Cloudflare ustaw Root directory `worker`; plik entrypoint ma ścieżkę `src/index.js`, zgodnie z `main` w `wrangler.toml`.

Po commicie Cloudflare Workers Builds powinien wdrożyć Workera. Sprawdź `https://auth.polskiemc.pl/health`.

## 4. Połączenie Discord OAuth

W Discord Developer Portal utwórz aplikację lub wybierz istniejącą. W sekcji OAuth2 dodaj Redirect URL dokładnie:

`https://auth.polskiemc.pl/auth/discord/callback`

Aplikacja potrzebuje scope `identify`. Nie dodawaj bot tokena, uprawnień serwerowych ani scope `email`.

W Cloudflare → Workers & Pages → `polskiemc-tier-auth` → Settings → Variables and Secrets dodaj:

| Nazwa | Typ | Wartość |
|---|---|---|
| `DISCORD_CLIENT_ID` | Variable | Client ID aplikacji Discord |
| `DISCORD_CLIENT_SECRET` | Secret | Client Secret aplikacji Discord |
| `DISCORD_REDIRECT_URI` | Variable | `https://auth.polskiemc.pl/auth/discord/callback` |

`DISCORD_REDIRECT_URI` jest też wpisany w `wrangler.toml`. Nie wklejaj Client Secret do GitHuba, HTML, JavaScriptu ani konfiguracji pluginu. Po dodaniu ustawień wdroż nową wersję Workera.

Ten etap **łączy konto Discord z profilem Minecraft**. Samo logowanie Discordem jako alternatywna metoda będzie osobnym kolejnym etapem — obecny pakiet nie pokazuje, że Discord-login już działa.

## 5. Katalog graczy — zbuduj ProfileSync

Samo `/tiertest` dodaje do katalogu tylko osoby, które poprosiły o PIN. Żeby wyszukiwanie zawierało graczy, do repozytorium dodaj katalog `profile-sync-plugin/` i workflow `.github/workflows/build-profile-sync.yml`.

Na GitHubie otwórz Actions → **Build POLSKIEMC ProfileSync** → Run workflow (albo wykonaj commit zmian w `profile-sync-plugin/`). Po zakończeniu pobierz artefakt **POLSKIEMC-ProfileSync** z danego uruchomienia.

Wgraj JAR `POLSKIEMC-ProfileSync` do `plugins/` na IceHost. Uruchom serwer, a następnie w `plugins/POLSKIEMC-ProfileSync/config.yml` wpisz lokalnie tę samą wartość `PLUGIN_API_KEY`, którą ma już Twój obecny plugin PIN:

```yaml
api-url: "https://auth.polskiemc.pl/minecraft/player/sync"
plugin-api-key: "WKLEJ_TEN_SAM_KLUCZ_CO_PLUGIN_API_KEY_W_CLOUDFLARE"
sync-online-on-start: true
```

Nie commituj tego klucza do GitHuba i nie wysyłaj go nikomu. ProfileSync nie dodaje komend. Synchronizuje graczy online przy starcie i każdego gracza, gdy dołącza do serwera. Osoba, która nie wejdzie na serwer po instalacji, nie pojawi się w katalogu, dopóki nie dołączy.

## 6. Statystyki tierów — ważne ograniczenie

API ma endpoint do przyjmowania rzeczywistych tierów:

`POST https://auth.polskiemc.pl/minecraft/player/tiers/sync`

Nagłówek: `Authorization: Bearer PLUGIN_API_KEY`

Przykładowe body:

```json
{
  "uuid": "00000000-0000-4000-8000-000000000001",
  "username": "PrzykladowyGracz",
  "tiers": {
    "mace": "HT1",
    "sword": "LT2",
    "axe": null
  }
}
```

Kategorie: `mace`, `breach-swap`, `rocket-mace`, `spear-mace`, `sword`, `axe`, `uhc`, `pot`, `crystal`, `minecart`, `diamond-smp`. Tiery: `LT6`, `HT6`, `LT5`, `HT5`, `LT4`, `HT4`, `LT3`, `HT3`, `LT2`, `HT2`, `LT1`, `HT1`.

**ProfileSync synchronizuje nicki i UUID, ale nie odczytuje automatycznie wyników z Twojego systemu tierowego.** Obecna tierlista ma demonstracyjne losowe dane w JavaScript, więc nie importujemy ich jako prawdziwych wyników. Do rzeczywistych statystyk trzeba podłączyć plugin lub istniejący system, który zna prawdziwe tiery i wywoła powyższy endpoint. Do tego czasu profile pokażą `BRAK` przy tierach.

## 7. Test po wdrożeniu

1. Otwórz `https://polskiemc.pl/tierlista/profile.html` — wyszukiwarka pobiera katalog z D1.
2. Zaloguj się istniejącym PIN-em i wejdź w `ustawienia.html`.
3. Zapisz biografię — interfejs i Worker ograniczają ją do 50 znaków (znaków Unicode).
4. Po skonfigurowaniu Discord OAuth kliknij „Połącz Discord”. Po autoryzacji wrócisz do ustawień z wynikiem.
5. Dołącz do serwera Minecraft po instalacji ProfileSync. Nick powinien pojawić się w katalogu.

## Bezpieczeństwo

- Istniejący jednorazowy PIN pozostaje weryfikowany po stronie Workera.
- Sesja jest przechowywana w ciasteczku `HttpOnly`, `Secure`, `SameSite=Lax`.
- Biografia jest zwykłym tekstem i wyświetla się przez `textContent`.
- Discord korzysta z Authorization Code + PKCE, `state` i scope `identify`; Client Secret pozostaje wyłącznie po stronie Workera. Discord dokumentuje `iss` w odpowiedzi OAuth i wymianę kodu z typem `application/x-www-form-urlencoded`.
