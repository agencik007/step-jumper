# Duch najlepszego gracza na WIEŻY DNIA (0.26.0)

## Cel
W biegu na wieży dnia obok gracza biegnie duch konkretnego rywala: jego nick, miejsce i wygląd.

## Rozważone warianty
- **A. Gra dostaje zapis sterowania lidera** – najprostsze, ale każdy może go pobrać i wysłać jako swój.
- **B. Gra dostaje sam tor ruchu** (wybrane) – sterowanie nie opuszcza serwera; tor trzeba nagrać przy weryfikacji.
- **C. Duch własnego najlepszego biegu** – bez ryzyka, ale to nie jest duch najlepszego gracza.

## Ustalenia
- Duch to najlepszy dziś *inny* gracz z zapisanym torem (lider widzi więc ducha z miejsca #2); w podpisie jego prawdziwe miejsce.
- Duch rusza razem z graczem (od pierwszego ruchu obu bohaterów, nie od zerowego kroku – inaczej czekałby tyle,
  ile jego gracz stał na starcie); dalej biegnie krok w krok, więc pauza go zatrzymuje.
- Podpis nad duchem, znacznik na krawędzi ekranu z różnicą pięter, wizytówka w prawej kolumnie.
- Własna postać z KREATORA tylko wtedy, gdy jej paczka jest na serwerze (trójka, za zgodą); inaczej postać wbudowana.
- Przełącznik w OPCJACH, domyślnie włączony. Bez sieci albo bez rywala – brak ducha, bez komunikatu o błędzie.
- `src/sim/` bez zmian.

## Serwer
- Tor: próbka co 4 kroki (x, y, flagi), nagrywana przy weryfikacji porcji, w `run_chunks.track` (znika razem z porcją).
- Odcisk toru: skrót lądowań (piętro, krok liczony od pierwszego skoku); tabela `daily_prints` z kluczem (dzień, odcisk) –
  pierwszy właściciel wygrywa także przy jednoczesnej wysyłce. Własne powtórzenie dozwolone. Mniej niż 5 lądowań – bez odcisku.
- `GET /v1/daily/ghost` (z tokenem): dane rywala i tor, nigdy sterowanie.

## Ograniczenia
Z toru i znanej wieży program może odtworzyć sterowanie. Odcisk odrzuca wierną kopię; bieg o choć jednym innym
lądowaniu przejdzie.
