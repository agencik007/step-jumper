-- WIEŻA DNIA: jedna wieża (ziarno) na dobę UTC dla wszystkich. Biegi to zwykłe wiersze runs z mode = 'daily' –
-- weryfikacja ta sama, a najlepsze wyniki leżą w bests pod okresem 'T:RRRR-MM-DD'.
CREATE TABLE daily_towers (
  day         TEXT PRIMARY KEY,                        -- 'RRRR-MM-DD' (UTC)
  seed        INTEGER NOT NULL,
  sim_version INTEGER NOT NULL,                        -- wersja symulacji w chwili założenia wieży
  created_at  INTEGER NOT NULL
);

ALTER TABLE runs ADD COLUMN day TEXT;                  -- wieża dnia, na którą jest bilet (mode = 'daily')
CREATE INDEX runs_day ON runs(day, score) WHERE day IS NOT NULL;
