-- Limit błędnych haseł pokoju liczony też na konto: zgadujący nie blokuje dołączania znajomym.
ALTER TABLE players ADD COLUMN join_fail_window INTEGER NOT NULL DEFAULT 0;   -- numer bieżącego okna czasu
ALTER TABLE players ADD COLUMN join_fail_count  INTEGER NOT NULL DEFAULT 0;   -- błędne próby konta w tym oknie
-- Paczkę postaci wolno wysłać tylko, gdy wynik nią rozegrany wszedł do najlepszej trójki.
ALTER TABLE bests ADD COLUMN skin_ok INTEGER NOT NULL DEFAULT 0;
