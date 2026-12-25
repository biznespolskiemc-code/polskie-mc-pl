# POLSKIEMC.PL — Profile, ustawienia, Discord i nawigacja mobilna

## WAŻNE: nie wystarczy wrzucić ZIP-a do GitHuba jako pojedynczego pliku

GitHub nie rozpakowuje automatycznie archiwum ZIP. Jeżeli w repozytorium widzisz tylko plik `POLSKIEMC-profiles-discord.zip`, zawartość strony, Workera i workflow **nie została jeszcze zainstalowana**.

1. Pobierz najnowszy ZIP i kliknij go prawym przyciskiem → **Wyodrębnij wszystko**.
2. Otwórz folder wyodrębniony z ZIP-a.
3. Otwórz swoje lokalne repozytorium `polskie-mc-pl` (albo dodawaj pliki przez GitHub „Add file → Upload files”).
4. Skopiuj foldery i pliki z ZIP-a do repozytorium, zachowując ścieżki. Gdy system zapyta, wybierz zastąpienie istniejących plików.
5. Zatwierdź zmiany w gałęzi `main`.

Nie twórz dodatkowego poziomu `POLSKIEMC-profiles-discord-update/` w repozytorium. W katalogu głównym repozytorium mają leżeć bezpośrednio foldery `.github/`, `worker/`, `profile-sync-plugin/` oraz `tierlista/`.

## Co nowego w tej wersji

- Mobilny górny pasek: po lewej „Wróć do strony głównej” w stylistyce przycisku powrotu z logowania, po prawej skrót do Discorda.
- Ciemna, rozmyta poświata od dołu ekranu, pod dolnym paskiem Liquid Glass.
- Dolne menu Liquid Glass znika przy przewijaniu w dół i wraca przy przewijaniu w górę lub dotknięciu dolnej krawędzi.
- Dolna nawigacja ma 4 pozycje: Tierlista, Statystyki, Regulamin, Konto. Tier Test, Ustawienia i Rekrutacja są dostępne z menu konta.
- „Profil” został nazwany „Statystyki”. Na tej stronie pozostaje wyszukiwanie i przeglądanie graczy.
- Ikona Ustawień została odświeżona; przy ikonie nie ma strzałki.
- Na stronie Ustawienia dodano skrót do Rekrutacji. Menu konta zawiera także pozycję Rekrutacja.
- Dodano `tierlista/regulamin.html` oraz `tierlista/rekrutacja.html`. Pełna treść i formularz rekrutacyjny nadal są dostępne przez oficjalne podstrony `polskiemc.pl/regulamin` oraz `polskiemc.pl/rekrutacja`.

## Pliki do skopiowania do repozytorium

Z ZIP-a kopiuj zawartość wszystkich folderów z zachowaniem nazw:
- `tierlista/` — strony, style i skrypty frontendowe, w tym nowe `regulamin.html`, `rekrutacja.html`, `mobile-shell.css` i `mobile-shell.js`.
- `worker/` — API Cloudflare Worker i migracje D1.
- `profile-sync-plugin/` — źródła pluginu synchronizującego UUID/nicki.
- `.github/workflows/build-profile-sync.yml` — workflow do zbudowania pluginu synchronizującego.
- `README-PL.md` — ta instrukcja.

## Co jest w paczce

- `tierlista/` — zaktualizowana tierlista oraz nowe `profile.html`, `ustawienia.html`, style i skrypty.
- `worker/` — rozszerzenie API o katalog graczy, biografie, statystyki tierów i łączenie Discord OAuth.
- `profile-sync-plugin/` — mały plugin Paper, który synchronizuje UUID i nick graczy przy wejściu oraz graczy online podczas startu.
- `.github/workflows/build-profile-sync.yml` — osobny workflow budujący wyłącznie `POLSKIEMC-ProfileSync`.

**Nie instaluj drugiego pluginu TierAuth i nie usuwaj obecnego pluginu POLAKCODE-TIERTEST.** ProfileSync nie rejestruje komend, więc nie koliduje z `/tiertest`.

## 1. Pliki strony na GitHubie

Rozpakuj ZIP i skopiuj zawartość katalogu `tierlista/` do istniejącego katalogu `tierlista/` w repozytorium. Zastąp istniejące pliki o tych samych nazwach i dodaj nowe:

- `tierlista/tierlista.html` — główna tierlista z nową nawigacją;
- `tierlista/profile.html` — strona **Statystyki** (wyszukiwanie i przeglądanie graczy);
- `tierlista/ustawienia.html` — bio, połączenie Discord i skrót do Rekrutacji;
- `tierlista/tiertest.html` — osobna strona instrukcji logowania PIN-em lub połączonym Discordem;
- `tierlista/regulamin.html` i `tierlista/rekrutacja.html` — osobne podstrony w katalogu tierlisty;
- `tierlista/mobile-shell.css` i `tierlista/mobile-shell.js` — górny pasek mobilny, ciemna poświata i ukrywanie Liquid Glass podczas przewijania;
- `tierlista/style-profile.css`, `tierlista/style-tierlista.css`, `tierlista/page-account.js`, `tierlista/profile-page.js`, `tierlista/settings-page.js` — style i logika stron.

Nie usuwaj istniejących `../style-index.css`, `images/` ani innych zasobów witryny. Nowe strony korzystają z tych samych zasobów.

W menu konta kolejność to **Tier Test → Ustawienia → Rekrutacja → Wyloguj się**. Górna nawigacja desktopowa zawiera **Tierlista → Statystyki → Regulamin**. Dolny pasek mobilny na wszystkich podstronach ma cztery pozycje: **Tierlista → Statystyki → Regulamin → Konto**; na stronach konta (Ustawienia, Rekrutacja i Tier Test) aktywna jest pozycja Konto. Na telefonie u góry jest skrót do strony głównej po lewej i Discord po prawej.

`regulamin.html` przedstawia skrót zasad i odsyła do pełnej wersji na stronie głównej; `rekrutacja.html` opisuje role i wymagania, a przycisk formularza prowadzi do istniejącego formularza. `tiertest.html` jest osobną podstroną opisującą aktualny proces uzyskania PIN-u przez `/tiertest` i logowania do konta. W ten sposób strona nie udaje systemu zapisów ani oceniania tierów, którego obecne API nie obsługuje.

## 2. Migracja Cloudflare D1 — wykonaj przed wdrożeniem nowego Workera

W panelu Cloudflare otwórz D1 → `polskiemc-auth` → Console. Skopiuj i wykonaj całą zawartość:

`worker/migrations/0002_profiles_discord.sql`

Migracja 0002 tworzy tabele `player_profiles`, `player_tiers`, `discord_links` i `discord_oauth_states`. Migracja 0003 dodaje jednorazowe stany OAuth używane wyłącznie do logowania Discord. Nie usuwaj obecnych tabel PIN-ów i sesji.

Migracja `0001_initial.sql` dokumentuje istniejące tabele PIN/sesji. Ponieważ zostały już wcześniej utworzone ręcznie, **nie wykonuj jej ponownie**. Wykonaj `0002_profiles_discord.sql` tylko raz (jeżeli nie była wcześniej wykonana), a następnie `0003_discord_login.sql` tylko raz.

## 3. Aktualizacja Cloudflare Worker

Skopiuj katalog `worker/` z paczki do głównego katalogu repozytorium, zachowując ścieżki:

- `worker/src/index.js` — zastąp istniejący Worker entrypoint,
- `worker/migrations/0002_profiles_discord.sql` i `worker/migrations/0003_discord_login.sql` — dodaj obie migracje (wykonaj tylko te, których jeszcze nie ma w D1),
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

Po połączeniu konta w Ustawieniach przycisk „Zaloguj się przez Discord” umożliwia logowanie do przypisanego profilu Minecraft. Logowanie akceptuje wyłącznie Discord ID zapisane wcześniej w tabeli `discord_links`; nie tworzy automatycznie nowego profilu i nie łączy kont po samym nicku.

Przed wdrożeniem tej wersji wykonaj dodatkowo migrację `worker/migrations/0003_discord_login.sql` w D1 `polskiemc-auth`. Nie usuwaj istniejących tabel ani danych.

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

## Kolejność uruchomienia

1. Najpierw rozpakuj ZIP i skopiuj pliki jak opisano wyżej; sam upload pliku ZIP nie wystarczy.
2. W Cloudflare D1 `polskiemc-auth` upewnij się, że migracja `0002_profiles_discord.sql` była wykonana, a następnie wykonaj **raz** `0003_discord_login.sql`. Migracji `0001_initial.sql` nie wykonuj ponownie, bo tabele PIN/sesji są już utworzone.
3. Sprawdź `worker/wrangler.toml`: `database_id` musi być ID Twojej bazy D1.
4. Po commicie Cloudflare Workers Builds powinien wdrożyć folder `worker/`; sprawdź `https://auth.polskiemc.pl/health`.
5. Dodaj ustawienia Discord OAuth do sekretów/zmiennych Workera zgodnie z sekcją Discord w dalszej części instrukcji.
6. Na GitHubie otwórz Actions → `Build POLSKIEMC ProfileSync` → Run workflow (albo poczekaj na workflow po commicie). Pobierz artefakt i dopiero wtedy wgraj JAR do `plugins/` na IceHost.
7. W `plugins/POLSKIEMC-ProfileSync/config.yml` wpisz lokalnie tę samą wartość `PLUGIN_API_KEY`, którą ma istniejący plugin PIN. Nie commituj klucza do GitHuba.
8. Otwórz `https://polskiemc.pl/tierlista/profile.html` i `https://polskiemc.pl/tierlista/ustawienia.html`. Sprawdź na telefonie skróty u góry, dolne Liquid Glass i reakcję paska na przewijanie.

Nie zmieniaj rekordów DNS głównej domeny `@` ani `www`. Nowe strony statyczne są pod GitHub Pages; API pozostaje pod `auth.polskiemc.pl`.


### Nawigacja Liquid Glass (26.12.2026)

Wszystkie podstrony w `tierlista/` korzystają ze wspólnego silnika wskaźnika sprężynowego w `tierlista/mobile-shell.js`. Główna `tierlista.html` zachowuje dotychczasowy silnik inline. Strona ustawień pokazuje teraz rozpoznany status HTTP/CORS zamiast ogólnego komunikatu o migracji.
