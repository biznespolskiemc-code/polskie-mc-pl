# POLSKIEMC.PL — logowanie PIN (GitHub Pages + Cloudflare + IceHost)

Ta wersja jest dopasowana do obecnej infrastruktury:

- strona i pliki HTML/CSS pozostają w Twoim repozytorium GitHub i nadal mogą być publikowane przez GitHub Pages;
- API logowania działa jako Cloudflare Worker pod `https://auth.polskiemc.pl`;
- dane PIN-ów, limitów i sesji są przechowywane w Cloudflare D1;
- plugin Paper na IceHost wydaje jednorazowy PIN w prywatnym GUI przez `/tiertest`.

**Ta paczka zastępuje wcześniejszy wariant PHP/MySQL. Nie wgrywaj starego katalogu `backend/` i nie konfiguruj dla niego bazy MySQL na IceHost.** Dla tego wariantu baza D1 znajduje się w Cloudflare. Nie trzeba zmieniać głównych rekordów DNS `polskiemc.pl` ani przenosić strony z GitHuba.

## 1. Co jest w paczce

- `website/tierlista.html` — tierlista z ekranem logowania bez navbaru, stopki i pozostałych elementów strony;
- `website/style-tierlista.css` — style ekranu logowania;
- `worker/` — Cloudflare Worker i migracja D1;
- `plugin/` — źródła pluginu Paper 26.2 / Java 25;
- `.github/workflows/build-plugin.yml` — automatyczne budowanie JAR-a pluginu w GitHub Actions.

## 2. Jak działa logowanie

1. Gracz wpisuje `/tiertest`.
2. Plugin generuje 8-cyfrowy PIN i przesyła go do Cloudflare Worker przez HTTPS, uwierzytelniając się sekretem serwer-serwer.
3. Worker przechowuje wyłącznie HMAC PIN-u, UUID gracza, nick i czas ważności. Jawny PIN jest wyświetlany wyłącznie graczowi w prywatnym GUI.
4. PIN wygasa po 5 minutach, jest jednorazowy, a nowy PIN zastępuje poprzedni PIN tego UUID.
5. API ogranicza próby z jednego adresu IP: po 10 próbach w oknie 10-minutowym blokuje kolejne próby na 10 minut. Surowe IP nie jest zapisywane — baza przechowuje HMAC adresu.
6. Po poprawnym PIN-ie Worker wydaje losowy token sesji 256-bit i zapisuje w D1 tylko jego HMAC. Przeglądarka otrzymuje cookie `HttpOnly; Secure; SameSite=Lax`, ważne 30 dni.
7. Cookie jest współdzielone wyłącznie w obrębie domeny `polskiemc.pl`, aby żądania strony do subdomeny `auth.polskiemc.pl` mogły używać sesji. CORS dopuszcza tylko dokładnie wskazane originy — bez `*`.

## 3. Dodanie plików do GitHuba

Zrób kopię repozytorium. Następnie:

1. Skopiuj katalog `worker/` do głównego katalogu repozytorium.
2. Skopiuj katalog `plugin/` do głównego katalogu repozytorium.
3. Skopiuj `.github/workflows/build-plugin.yml` do `.github/workflows/` w repozytorium.
4. Zawartość `website/` skopiuj do folderu strony z tierlistą — tam, gdzie obecnie znajdują się `tierlista.html` i `style-tierlista.css`. Zastąp tylko te dwa pliki. Nie usuwaj `../style-index.css`, obrazków ani innych plików strony.
5. Zapisz zmiany w repozytorium.

Nie dodawaj sekretów do GitHuba. W repozytorium znajdują się jedynie publiczna konfiguracja i placeholder ID bazy D1.

## 4. Utworzenie bazy D1

1. Zaloguj się do Cloudflare.
2. Otwórz **Workers & Pages → D1 SQL Database** i utwórz bazę o nazwie `polskiemc-auth`.
3. Otwórz bazę i skopiuj jej **Database ID**.
4. W pliku `worker/wrangler.toml` zamień `WSTAW_ID_BAZY_D1` na skopiowane ID.
5. W konsoli SQL tej bazy wykonaj całą zawartość pliku `worker/migrations/0001_initial.sql`.

Powstaną tabele `auth_pins`, `auth_sessions`, `auth_issue_limits` i `auth_ip_limits`.

## 5. Utworzenie Workera i podpięcie repozytorium

1. W Cloudflare przejdź do **Workers & Pages → Create application → Worker**.
2. Wybierz połączenie z GitHub i repozytorium POLSKIEMC.PL.
3. Ustaw katalog projektu / root directory na `worker`.
4. Upewnij się, że plik `wrangler.toml` jest w katalogu głównym tego projektu.
5. Ustaw instalację zależności jako `npm install`, a komendę deploy jako `npm run deploy`.
6. Zapisz konfigurację i wykonaj wdrożenie.

Plik `worker/wrangler.toml` zawiera domenę niestandardową `auth.polskiemc.pl`. Cloudflare powinien utworzyć dla niej rekord DNS i certyfikat. Jeżeli w DNS istnieje już rekord `auth`, usuń go dopiero po upewnieniu się, że nie obsługuje innej usługi, albo wybierz inną wolną subdomenę i zmień ją konsekwentnie w `wrangler.toml`, HTML i konfiguracji pluginu.

**Nie zmieniaj rekordów `@` ani `www`** — obsługują obecną stronę GitHub Pages.

## 6. Sprawdzenie bazy D1 w Workerze

Konfiguracja `wrangler.toml` zawiera binding:

- nazwa bindingu: `DB`;
- baza: `polskiemc-auth`.

W ustawieniach Workera sprawdź **Bindings → D1 Database**. Jeśli panel poprosi o ręczne dodanie, dodaj bazę `polskiemc-auth` pod nazwą bindingu `DB`. Nazwa bindingu musi być dokładnie `DB`.

## 7. Dodanie sekretów w Cloudflare

W panelu Workera otwórz **Settings → Variables and Secrets → Add** i dodaj poniższe wartości jako **Secret**, nie zwykłe tekstowe Variables:

| Nazwa sekretu | Zastosowanie |
|---|---|
| `PLUGIN_API_KEY` | Uwierzytelnia plugin Minecraft wobec API |
| `PIN_PEPPER` | HMAC PIN-u |
| `SESSION_PEPPER` | HMAC tokenów sesji |
| `RATE_LIMIT_PEPPER` | HMAC adresów IP do limitowania prób |

Każdy sekret powinien być losowy i niezależny, najlepiej 32 bajty / 64 znaki hex. Możesz wygenerować cztery niezależne wartości lokalnie poleceniem `openssl rand -hex 32` (uruchom osobno dla każdego sekretu).

Zachowaj wartość `PLUGIN_API_KEY` — będzie potrzebna także w konfiguracji pluginu na IceHost. Pozostałe trzy sekrety pozostają wyłącznie w Cloudflare.

Po dodaniu sekretów uruchom ponowne wdrożenie Workera, jeśli panel tego wymaga. Sekrety są dostępne w kodzie Workera przez `env`, ale nie są częścią plików HTML ani repozytorium.

## 8. Test API

Otwórz:

`https://auth.polskiemc.pl/health`

Oczekiwana odpowiedź:

```json
{"ok":true,"service":"polskiemc-tier-auth"}
```

Jeżeli otrzymasz błąd, sprawdź kolejno: domenę Workera, binding `DB`, ID bazy, wykonanie migracji i sekrety. Nie testuj jeszcze PIN-u, dopóki `/health` nie zwraca `ok: true`.

## 9. Budowanie pluginu przez GitHub Actions

Workflow jest w `.github/workflows/build-plugin.yml`.

1. Zapisz zmiany w repozytorium i otwórz zakładkę **Actions** na GitHubie.
2. Wybierz workflow **Build POLSKIEMC TierAuth**.
3. Po zakończonym zadaniu otwórz jego podsumowanie i pobierz artifact `POLSKIEMC-TierAuth`.
4. W archiwum znajdziesz JAR pluginu.

Workflow kompiluje plugin przy użyciu Java 25 i zapisuje JAR jako artifact. Jeżeli kompilacja się nie powiedzie, otwórz log zadania i sprawdź komunikat Gradle — nie instaluj nieudanego lub pustego artefaktu.

## 10. Konfiguracja pluginu na IceHost

1. Wgraj JAR do folderu `plugins/` serwera Paper.
2. Uruchom serwer raz, aby plugin utworzył `plugins/POLSKIEMC-TierAuth/config.yml`.
3. Wpisz w `plugin-api-key` tę samą wartość, którą zapisałeś w sekrecie `PLUGIN_API_KEY` w Cloudflare.
4. Sprawdź, czy `api-url` ma wartość `https://auth.polskiemc.pl/minecraft/pin/issue`.
5. Zapisz plik i zrestartuj serwer.

Plugin wykonuje wyłącznie wychodzące połączenie HTTPS — nie wymaga otwierania dodatkowego portu ani VPS-a.

## 11. Test logowania

1. Wejdź na serwer Minecraft i wpisz `/tiertest`.
2. Sprawdź, czy prywatne GUI pokazuje 8-cyfrowy PIN.
3. Otwórz tierlistę na `https://polskiemc.pl/tierlista/tierlista` i kliknij **ZALOGUJ SIĘ** (na telefonie **Konto**).
4. Wpisz PIN.
5. Po zalogowaniu odśwież stronę — konto powinno pozostać zalogowane.
6. Spróbuj ponownie użyć tego samego PIN-u — musi zostać odrzucony.
7. Wyloguj się i sprawdź, czy sesja została unieważniona.

## 12. Ważne informacje

- Wcześniejszy pakiet PHP/MySQL nie jest zgodny z GitHub Pages — korzystaj z tej wersji Cloudflare Worker + D1.
- Nie wstawiaj `PLUGIN_API_KEY`, pepperów, PIN-u ani tokenu sesji do HTML, CSS, JS ani publicznego repozytorium.
- `PLUGIN_API_KEY` znajduje się w konfiguracji pluginu po stronie serwera Minecraft, nie w kliencie gracza.
- Logowanie NavAuth jest celowo pozostawione jako przyszła opcja. Nie próbujemy odczytywać ani przechowywać hasła NavAuth.
- PIN nie zmienia jeszcze danych rankingu ani uprawnień w grze — służy wyłącznie do uwierzytelnienia konta na tierliście.

### Ręczne czyszczenie starych rekordów

Raz na jakiś czas możesz wykonać w konsoli SQL D1:

```sql
DELETE FROM auth_pins
WHERE expires_at < unixepoch() - 86400
   OR (used_at IS NOT NULL AND used_at < unixepoch() - 86400);

DELETE FROM auth_sessions
WHERE expires_at < unixepoch() - 2592000
   OR (revoked_at IS NOT NULL AND revoked_at < unixepoch() - 2592000);

DELETE FROM auth_ip_limits
WHERE window_started_at < unixepoch() - 172800
  AND (blocked_until IS NULL OR blocked_until < unixepoch());

DELETE FROM auth_issue_limits
WHERE last_issued_at < unixepoch() - 2592000;
```
