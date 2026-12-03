// Sprzątanie bazy, uruchamiane raz na dobę przez cron (wrangler.jsonc → triggers).
import { MATCH_TTL } from './match';
import { dayKey, towerDay, towerKey, weekKey } from './periods';

const DAY = 86_400_000;

export const TICKET_TTL = 7 * DAY;     // niewykorzystany bilet (gra offline może trochę poczekać na sieć)
export const UPLOAD_TTL = DAY;         // wysyłka przerwana w połowie
export const RUN_TTL = 90 * DAY;       // zweryfikowane i odrzucone biegi

export async function cleanup(db: D1Database, now: number): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM runs WHERE status = 'issued' AND issued_at < ?").bind(now - TICKET_TTL),
    db.prepare("DELETE FROM runs WHERE status = 'uploading' AND updated_at < ?").bind(now - UPLOAD_TTL),
    // biegi z rankingu (czyjś najlepszy wynik) zostają dłużej – są potrzebne do powtórek
    db.prepare("DELETE FROM runs WHERE status IN ('verified', 'rejected') AND issued_at < ? AND id NOT IN (SELECT run_id FROM bests)").bind(now - RUN_TTL),
    // zostają bieżący i poprzedni tydzień oraz dzisiejszy i wczorajszy dzień
    db.prepare("DELETE FROM bests WHERE period LIKE 'W:%' AND period < ?").bind(weekKey(now - 7 * DAY)),
    db.prepare("DELETE FROM bests WHERE period LIKE 'D:%' AND period < ?").bind(dayKey(now - DAY)),
    // wieża dnia: zostaje dzisiejsza i wczorajsza (starsze bilety i tak są po terminie)
    db.prepare("DELETE FROM bests WHERE period LIKE 'T:%' AND period < ?").bind(towerKey(now - DAY)),
    db.prepare('DELETE FROM daily_towers WHERE day < ?').bind(towerDay(now - DAY)),
    db.prepare('DELETE FROM daily_prints WHERE day < ?').bind(towerDay(now - DAY)),
    // powtórki biegów, które nie są już niczyim najlepszym wynikiem
    db.prepare('DELETE FROM run_chunks WHERE run_id NOT IN (SELECT run_id FROM bests)'),
    // paczki własnych postaci, których nie używa już żaden wynik w rankingu
    db.prepare('DELETE FROM skins WHERE hash NOT IN (SELECT skin FROM bests WHERE skin IS NOT NULL)'),
    // wyścigi w pokojach (z ich tabelami – ON DELETE CASCADE) po dwóch tygodniach; biegi z wyścigów znikają jak zwykłe
    db.prepare('DELETE FROM match_results WHERE match_id IN (SELECT id FROM matches WHERE ends_at < ?)').bind(now - MATCH_TTL),
    db.prepare('DELETE FROM matches WHERE ends_at < ?').bind(now - MATCH_TTL),
    // pokoje znajomych, w których nie został już nikt
    db.prepare('DELETE FROM rooms WHERE NOT EXISTS (SELECT 1 FROM players p WHERE p.room_id = rooms.id)'),
  ]);
}
