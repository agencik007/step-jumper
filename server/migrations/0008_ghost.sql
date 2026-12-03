-- DUCH na wieży dnia: tor ruchu nagrywany przy weryfikacji (znika razem z porcją) i odciski torów przeciw kopiom.
-- próbki położenia bohatera w tej porcji (src/track.ts), od razu w base64: podanie ducha nie koduje wtedy setek kilobajtów
ALTER TABLE run_chunks ADD COLUMN track TEXT;
ALTER TABLE runs ADD COLUMN print TEXT;                 -- odcisk toru w budowie (JSON), tylko mode = 'daily'

-- Pierwszy właściciel toru na danej wieży. Klucz główny rozstrzyga także dwie kopie zatwierdzane jednocześnie.
CREATE TABLE daily_prints (
  day       TEXT NOT NULL,
  print     TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  PRIMARY KEY (day, print)
);
