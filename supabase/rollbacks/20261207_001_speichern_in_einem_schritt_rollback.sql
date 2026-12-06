-- supabase/rollbacks/20261207_001_speichern_in_einem_schritt_rollback.sql
-- Rueckweg zu 20261207_001_speichern_in_einem_schritt.sql. Erst die App zurueck (sie faellt bei fehlender Funktion von selbst auf den
-- alten Weg zurueck), dann die Datenbank. Entfernt Funktion, Ausloeser, Ausloeser-Funktion und die Spalte save_fingerprint.
-- Die Spalte enthaelt nur die Kennung des zuletzt gespeicherten Stands (Hilfswert fuer already_applied); sie zu entfernen verliert
-- keine Turnierdaten. Danach ist das Schema wie vor der Migration und die Migration laesst sich erneut einspielen.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS tournaments_clear_save_fingerprint ON public.tournaments;
DROP FUNCTION IF EXISTS public.tournaments_clear_save_fingerprint();
DROP FUNCTION IF EXISTS public.save_tournament(uuid, integer, text, boolean, jsonb, jsonb, jsonb, jsonb, uuid[], jsonb, jsonb, uuid[]);
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS save_fingerprint;
NOTIFY pgrst, 'reload schema';
COMMIT;
