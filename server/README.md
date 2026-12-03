# Serwer rankingu

Cloudflare Worker (Hono) + baza D1. Gra nie wysyła wyniku, tylko zapis sterowania; serwer odtwarza bieg tą samą
symulacją (`src/sim/`) i sam wylicza wynik.

## Uruchomienie

```
npm run server:migrate     # tworzy tabele w lokalnej bazie (server/.wrangler/)
npm run server:dev         # API na http://localhost:8787, bez konta Cloudflare
npm test                   # testy, w tym API na lokalnej bazie D1 w pamięci

SMOKE_URL=http://localhost:8787 npx vitest run tests/server/smoke   # pełna ścieżka na działającym serwerze
```

Wdrożenie (jednorazowo):

1. `npx wrangler login`
2. `npx wrangler d1 create step-jumper` i wpisanie zwróconego `database_id` do `wrangler.jsonc`
3. `npm run server:deploy` – migracje na zdalnej bazie + wdrożenie Workera
4. dopisanie adresu demo web do `ALLOWED_ORIGINS` w `wrangler.jsonc`

Po wdrożeniu `SMOKE_URL=https://… npx vitest run tests/server/smoke` sprawdza całą ścieżkę i sprząta po sobie.

Potem serwer wdraża się sam: `.github/workflows/deploy-server.yml` po każdym scaleniu do `main`, które zmienia
`server/`, `src/sim/` albo zależności (testy → migracje → wdrożenie → test `smoke`). Wymaga sekretów repozytorium
`CLOUDFLARE_API_TOKEN` (uprawnienia „Workers Scripts: Edit” i „D1: Edit”) i `CLOUDFLARE_ACCOUNT_ID`.
Ręcznie: zakładka Actions → „Wdrożenie serwera rankingu” → Run workflow.

Gra (Vercel) i serwer wdrażają się niezależnie, więc przez chwilę mogą mieć różne `SIM_VERSION`. Gra nowsza od
serwera pokazuje wtedy „serwer rankingu jest aktualizowany” i co minutę sprawdza, czy serwer już ją dogonił.

## API

Uwierzytelnianie: `Authorization: Bearer <playerId>.<sekret>` (token z `POST /v1/players`). Błędy mają postać `{ "error": "kod" }`.

| Metoda i ścieżka | Opis | Odpowiedź |
|---|---|---|
| `POST /v1/players` `{platform: "android"\|"web"}` | anonimowe konto urządzenia; limit 10/min na IP | `201 {playerId, token}` |
| `GET /v1/me` | moje konto | `{playerId, nick, createdAt, room: {name} \| null}` |
| `PATCH /v1/me` `{nick}` | nick 3–16 znaków, unikalny bez względu na wielkość liter | `{nick}` · `400 nick_length/nick_chars/nick_blocked` · `409 nick_taken` |
| `DELETE /v1/me` | usuwa konto, biegi i wyniki | `204` |
| `POST /v1/runs` `{simVersion, mode?, match?}` | bilet: ziarno wieży; maks. 180/h, nadmiar ponad 5 niewykorzystanych przepada. `mode: "match"` + `match` – bilet na bieg w wyścigu (wieża wyścigu, `maxTicks` do jego końca; nadmiar ponad 2 niewykorzystane przepada). `mode: "daily"` – bilet na dzisiejszą wieżę dnia (wspólne ziarno; nadmiar ponad 6 niewykorzystanych przepada) | `201 {runId, seed, simVersion, chunkTicks}` (wyścig: także `match, maxTicks, startsAt, endsAt, now`; wieża dnia: `day, endsAt, now`) · `409 update_required` · `403 banned` · `429 too_many_runs` · `404 match_not_found` · `409 match_over` |
| `PUT /v1/runs/:id/chunks/:seq[?end=time]` (binarnie, `encodeInputs`) | porcja zapisu: dokładnie `chunkTicks` kroków, krótsza tylko ostatnia (kończąca grę). `?end=time` – ostatnia porcja biegu z wyścigu uciętego zegarem: może być krótsza, a serwer kończy bieg `timeUp` (combo zaliczone); najwcześniej 3 s przed końcem wyścigu | `{nextSeq, ticks, over}` · powtórka: `{nextSeq, duplicate: true}` · `409 seq` · `413` · `422 rejected` |
| `POST /v1/runs/:id/finish` `{score, char, skin?, style?, control?, appVersion?}` | zatwierdzenie; `skin` – skrót SHA-256 paczki własnej postaci (tylko z `char: "custom"`). Bieg z wyścigu nie trafia do rankingu (`bests`) i nie zostaje z niego powtórka | `{status: "verified", score, floor, combo, ticks, improved, ranks, needSkin?}` (`needSkin` – bieg wszedł do trójki, a serwer nie ma tej paczki); wyścig: `{status, score, floor, combo, ticks, match: {id, score, runs, place}}`; wieża dnia: `{…, daily: {day, improved, rank, total, best, above}, needSkin?}` · `422 rejected` |
| `GET /v1/leaderboards/:okres?limit=50` | `all` / `week` / `day` / `lastweek` (zamknięty poprzedni tydzień) / `tower` / `lasttower` (wieża dnia; `replay` dopiero po zamknięciu dnia), cache 30 s | `{period, entries: [{rank, nick, tag, score, floor, combo, char, country, replay?, skin?}]}` (bez nicku gra pokazuje „Gracz {tag}”; `replay` – identyfikator powtórki, `skin` – skrót paczki własnej postaci, oba tylko miejsca 1–3) |
| `GET /v1/leaderboards/:okres/me` | moje miejsce ± 5 sąsiadów | `{period, rank, entries: [... , me]}` |
| `GET /v1/daily/ghost` (z tokenem) | duch na wieży dnia: najlepszy dziś inny gracz z nagranym torem (z 5 z góry tabeli) – bez zapisu sterowania | `{day, ghost: null \| {rank, nick, tag, score, floor, combo, char, country, skin?, ticks, every, track: [base64]}}` |
| `GET /v1/replays/:id` | powtórka biegu z rankingu, cache 1 dzień | `{runId, seed, simVersion, ticks, score, floor, combo, char, style, nick, tag, finishedAt, skin?, chunks: [base64 encodeInputs]}` · `404` |
| `PUT /v1/skins/:hash` (binarnie, ZIP do 1,5 MB) | paczka własnej postaci; tylko gdy skrót SHA-256 zgadza się z zawartością, a wynik gracza rozegrany tą postacią wszedł do najlepszej trójki (zapisane w `bests.skin_ok` – można wysłać także później) | `201 {hash}` · `400 bad_skin/hash_mismatch` · `403 not_needed` · `413` |
| `GET /v1/skins/:hash` | pobranie paczki postaci (ZIP), cache na zawsze (zawartość pod skrótem się nie zmienia) | `200 application/zip` · `404` |
| `POST /v1/rooms` `{name, password}` | nowy pokój znajomych (gracz musi mieć nick – inaczej `400 nick_required`); nazwa 3–20 znaków (zasady jak nick), unikalna bez względu na wielkość liter, hasło 4–32 znaki; twórca od razu w środku (i poza poprzednim pokojem) | `201 {room: {name, members}}` · `400 room_length/room_chars/room_blocked/room_pass` · `409 room_taken` · `403 banned` |
| `POST /v1/rooms/join` `{name, password}` | dołączenie (też tylko z nickiem: `400 nick_required`); gracz jest najwyżej w jednym pokoju, więc wychodzi z poprzedniego | `{room: {name, members}}` · `404 room_not_found` · `403 room_password` · `409 room_full` (50 graczy) · `429 room_locked` (złe hasła) / `room_busy` (za dużo prób z sieci) |
| `DELETE /v1/rooms/me` | wyjście z pokoju; pusty pokój znika i zwalnia nazwę | `204` |
| `GET /v1/rooms/me` | mój pokój i jego gracze | `{room: null}` · `{room: {name, members: [{nick, tag, me?}]}}` |
| `GET /v1/live` (WebSocket, token w podprotokole) | pokój na żywo: lista obecnych i ich stan – opis niżej | `101` |
| `GET /v1/rooms/me/leaderboards/:okres` | ranking pokoju: te same najlepsze wyniki co w rankingu ogólnym, tylko graczy z pokoju (wszyscy) | `{period, room: {name}, rank, entries: [... , me?]}` · `404 no_room` |
| `POST /v1/rooms/me/matches` `{minutes: 2\|3\|5\|10, scoring: "best"\|"sum"}` | nowy wyścig w moim pokoju; start za 15 s; naraz najwyżej jeden – wtedy `409` z bieżącym (gra do niego dołącza) | `201 {match, now}` · `400 bad_request` · `404 no_room` · `409 match_running {match, now}` |
| `GET /v1/rooms/me/match` | bieżący wyścig pokoju (albo skończony w ostatnich 10 min) i czas serwera | `{match: M \| null, now}` |
| `GET /v1/rooms/me/matches/:id` | tabela wyścigu; `final` po 20 s od końca (czas na ostatnie biegi) – wtedy zapisana w `match_results` i już się nie zmienia | `{match: M, final, now, entries: [{place, nick, tag, score, runs, floor, combo, me?}]}` · `404 match_not_found` |

Powody odrzucenia biegu (`reason`): `corrupt`, `empty_chunk`, `chunk_too_long`, `short_chunk`, `inputs_after_end`,
`not_over`, `score_mismatch`, `too_fast` (bieg krótszy w czasie rzeczywistym niż liczba kroków / 120; w wyścigu czas liczy się
najwcześniej od 3 s przed startem), `sim_version`, `too_long`
(także bieg z wyścigu dłuższy niż `maxTicks`), `cut_early` (ucięcie zegarem przed końcem wyścigu), `match_closed` (bieg z wyścigu
zatwierdzany po czasie na wysyłkę albo przez gracza, który nie jest już w pokoju wyścigu), `day_closed` (bieg z wieży dnia
zatwierdzany później niż godzinę po północy UTC), `copy` (inny gracz ma już na tej wieży bieg z tym samym wynikiem
i liczbą kroków).

`M = {id, scoring, minutes, startsAt, endsAt, by: {nick, tag}}` – czasy w ms od epoki, w zegarze serwera (`now` w odpowiedzi
pozwala grze ustawić swój zegar wyścigu).

### Wieża dnia

Jedno ziarno na dobę UTC (tabela `daily_towers`, migracja 0007) – losuje je pierwsza prośba o bilet. Biegi to wiersze
`runs` z `mode = 'daily'` i `day`; najlepsze wyniki leżą w `bests` pod okresem `T:RRRR-MM-DD`. Bieg liczy się do wieży
z dnia biletu i jest przyjmowany do godziny po północy (`DAILY_GRACE_MS`, `src/periods.ts`). Dopóki dzień nie jest
zamknięty, ranking nie podaje powtórek, a `GET /v1/replays/:id` odpowiada `404`. Sprzątanie zostawia dzisiejszą
i wczorajszą wieżę. Wynik nie trafia do pokoju na żywo.

**Tor i odcisk toru** (`src/track.ts`, migracja 0008): przy weryfikacji porcji biegu z wieży powstają próbki położenia
bohatera co 4 kroki (`run_chunks.track`, od razu w base64 – kodowanie przy podawaniu ducha przekraczałoby limit procesora) i skrót kolejnych lądowań (piętro, krok liczony od pierwszego skoku).
`daily_prints` (klucz: dzień i skrót) pamięta pierwszego właściciela; ten sam tor od innego gracza to `copy` – także
z dodaną na starcie bezczynnością i przy jednoczesnej wysyłce. Własne powtórzenie jest dozwolone, a bieg o mniej niż
5 lądowaniach nie ma odcisku. Ducha da się obejrzeć w ciągu dnia: z toru program mógłby odtworzyć sterowanie, więc
odcisk odrzuca wierną kopię, ale nie bieg o innym choć jednym lądowaniu.

### Wyścig w pokoju

Logika: `src/match.ts` (bez bazy – testy `tests/server/match.test.ts`), tabele `matches` i `match_results` (migracja 0005),
biegi to zwykłe wiersze `runs` z `mode = 'match'`, `match_id` i `max_ticks`. Wszyscy dostają tę samą wieżę (ziarno wyścigu),
weryfikacja jest ta sama co w rankingu. Wynik gracza: najlepszy bieg albo suma biegów; remis wygrywa wcześniejszy wynik.
**Budżet czasu**: biegi gracza liczą się w kolejności wydania biletów, póki suma ich kroków mieści się w długości wyścigu
(+2 s zapasu) – dwa urządzenia na jednym koncie grające naraz nie podwoją sumy. Założenie wyścigu wysyła do pokoju
`{t: 'ev', e: 'match', k, match: M, now}`, a każdy zatwierdzony bieg – `{t: 'ev', e: 'mscore', k, nick, tag, match, score, runs, last}`
(`score` – wynik gracza w wyścigu, `last` – ten bieg). Sprzątanie usuwa wyścigi po 15 dniach.

Tydzień i dzień liczone są w UTC (tydzień ISO, od poniedziałku). Remis rozstrzyga wcześniejszy wynik.

Najlepsza trójka zamkniętego tygodnia (`lastweek`) dostaje w grze korony na cały następny tydzień – gra sprawdza swoje
miejsce przez `GET /v1/leaderboards/lastweek/me`.

Własne postacie (KREATOR w grze, `docs/POSTACIE.md`): bieg postacią z kreatora ma `char: "custom"` i skrót paczki (`skin`).
Gdy wejdzie do najlepszej trójki któregoś okresu, serwer prosi o paczkę (`needSkin`), a gra wysyła ją `PUT /v1/skins/:hash`.
Serwer nie rozpakowuje paczki – sprawdza tylko nagłówek ZIP, rozmiar i skrót; obrazki sprawdza i koduje od nowa gra przy wczytaniu.
Paczki trzyma tabela `skins`; sprzątanie usuwa te, których nie używa już żaden wynik w `bests`.

Pokoje znajomych: tabela `rooms`, a członkostwo to kolumna `players.room_id` (jeden pokój naraz). Ranking pokoju nie ma
własnych wyników – to zapytanie o `bests` ograniczone do graczy pokoju, więc weryfikacja biegów i powtórki działają bez zmian.
Hasło: PBKDF2-SHA256 z solą (`auth.ts`). Przed zgadywaniem chronią trzy limity: 10 błędnych haseł
z jednego konta w 10-minutowym oknie (`players.join_fail_*`), 200 na cały pokój (`rooms.fail_*`) – wysoko, żeby jedna
osoba nie blokowała innym – i 10 prób na minutę z jednego adresu IP na pokój (`RL_ROOM_JOIN`, `429 room_busy`; dwa pierwsze – `429 room_locked`).

### Pokój na żywo (lista obecnych)

`GET /v1/live` to WebSocket. Przeglądarka nie doda do niego nagłówka `Authorization`, a token w adresie trafiałby do logów,
więc gra podaje token jako drugi podprotokół: `new WebSocket(url, ['sj', token])` (serwer odpowiada protokołem `sj`).
Worker sprawdza token i członkostwo (`src/live.ts`) i przekazuje połączenie do Durable Object pokoju `RoomHub`
(`src/room-hub.ts`, jeden na pokój, `idFromName(room_id)`); logika obecności jest w `src/hub.ts` (testy: `tests/server/hub.test.ts`).
Błędy przed połączeniem: `401 unauthorized`, `403 banned/origin`, `404 no_room`, `426` (to nie WebSocket).

| Kierunek | Wiadomość (JSON) |
|---|---|
| gra → serwer | `{t: 'status', s: 'menu'}` · `{t: 'status', s: 'play', floor, score}` (najwyżej co 5 s w biegu; serwer przyjmuje najwyżej 1/s) · `{t: 'ping'}` (po 30 s ciszy) · `{t: 'ev', e: 'floor' \| 'combo', n}` (setka pięter, combo od 25 pięter; najwyżej 1/s) |
| serwer → gra | `{t: 'list', me, players: [P]}` po połączeniu · `{t: 'up', p: P}` · `{t: 'bye', k}` · `{t: 'ev', e: 'floor' \| 'combo', n, k, nick, tag}` (od gry znajomego) · `{t: 'ev', e: 'score', k, nick, tag, score, floor, best, roomBest, over: [k]}` (od serwera) · `{t: 'ev', e: 'match' \| 'mscore', …}` (wyścig – wyżej) |

`P = {k, nick, tag, s, floor?, score?}`; `k` to stały klucz gracza (skrót identyfikatora – nie zdradza go). Piętro i wynik
w biegu oraz zdarzenia `floor` / `combo` podaje gra i serwer ich nie sprawdza – to tylko podgląd, ranking liczy się z weryfikacji
biegów. Zdarzenie `score` wysyła sam serwer po zatwierdzeniu biegu (`POST /v1/runs/:id/finish` → `HUB_EVENT`), gdy to najlepszy
wynik gracza dziś: `best` – rekord życiowy, `roomBest` – lepszy od najlepszych wyników wszystkich w pokoju, `over` – klucze
graczy pokoju wyprzedzonych w rankingu tygodnia. Zdarzenia gracza nie trafiają do jego własnych urządzeń. Gniazdo bez
wiadomości przez 75 s jest zamykane (kod 4000). Jedno konto ma najwyżej 3 gniazda – kolejne zastępuje najdawniej słyszane
(kod 4002 – gra wraca dopiero po minucie); pokój mieści 100 gniazd (`429`). Wyjście z pokoju, przejście do innego i usunięcie konta zamykają połączenia
gracza (kod 4001 – gra nie łączy się wtedy ponownie). Gra łączy się tylko z kartą na wierzchu.

Koszty (plan Workers Free, stan na 2026 – sprawdź aktualny cennik): każda wiadomość od gry to 1/20 zapytania Durable Object
(100 000 zapytań dziennie), a obiekt pokoju jest aktywny, dopóki ktoś w nim gra (wiadomości co kilka sekund nie pozwalają
mu zasnąć). Czas aktywności to 128 MB × sekundy: godzina gry w jednym pokoju ≈ 450 GB-s z dziennych 13 000 GB-s,
czyli ok. 29 „pokojogodzin” dziennie za darmo. Pomiar: panel Cloudflare → Durable Objects → step-jumper-api.

Powtórki: przyjęte porcje zapisu trafiają do tabeli `run_chunks`. Zostają tylko dla biegów, które są czyimś najlepszym
wynikiem w którymś okresie (`bests`); zatwierdzenie biegu od razu usuwa porcje biegów gracza, które rekordem nie są.

## Koszt procesora

Darmowy plan Workers daje 10 ms CPU na zapytanie, a weryfikacja porcji to najdroższa część API. Na Cloudflare
porcja 6000 kroków kosztowała 4–15 ms CPU (lokalnie w Node ok. 1 ms – serwery liczą wolniej), dlatego porcja ma
2000 kroków. Pomiar: `npx wrangler tail step-jumper-api --format json` (pole `cpuTime`) podczas testu `smoke`.
`tests/server/cpu.test.ts` pilnuje tylko, żeby koszt lokalny nie urósł.

## Dane

Schemat: `migrations/`. Serwer nie zapisuje adresu IP (służy tylko jako klucz limitu) ani tokenu (tylko jego skrót
SHA-256). Cron raz na dobę (`src/cleanup.ts`) usuwa bilety starsze niż 7 dni, przerwane wysyłki starsze niż dzień,
biegi starsze niż 90 dni (poza biegami, które są czyimś rekordem – potrzebne do powtórek), rankingi tygodniowe i dzienne
starsze niż poprzedni okres, powtórki, które nie są już niczyim rekordem, paczki postaci, których nie używa żaden wynik, oraz pokoje znajomych bez graczy.
