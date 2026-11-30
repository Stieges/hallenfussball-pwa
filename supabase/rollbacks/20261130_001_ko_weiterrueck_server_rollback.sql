-- supabase/rollbacks/20261130_001_ko_weiterrueck_server_rollback.sql
-- Rueckweg zu 20261130_001_ko_weiterrueck_server.sql. Erst die App zurueck, dann die Datenbank.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS matches_advance_knockout ON public.matches;
DROP FUNCTION IF EXISTS public.matches_advance_knockout();
DROP FUNCTION IF EXISTS match_engine.advance_knockout(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS match_engine.knockout_winner_side(public.matches);
COMMIT;
-- Bleibt stehen: bereits besetzte Seiten, bracket_log- und bracket_notices-Zeilen. Danach ist die Datenbank wieder
-- im Stand davor; der Geraete-Weg arbeitet wie vorher.
