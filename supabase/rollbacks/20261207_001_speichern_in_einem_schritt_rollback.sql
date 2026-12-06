-- supabase/rollbacks/20261207_001_speichern_in_einem_schritt_rollback.sql
-- Rueckweg zu 20261207_001_speichern_in_einem_schritt.sql. Erst die App zurueck (sie faellt bei fehlender Funktion von selbst auf den
-- alten Weg zurueck), dann die Datenbank. Entfernt Funktion, Ausloeser, Ausloeser-Funktion und die Spalte save_fingerprint.
-- Stellt ausserdem tournaments_guard_lifecycle in der Fassung 20261119_001 wieder her (md5 3958921a7e64a12f2d4b87e530b28d73).
-- Die Spalte enthaelt nur die Kennung des zuletzt gespeicherten Stands (Hilfswert fuer already_applied); sie zu entfernen verliert
-- keine Turnierdaten. Danach ist das Schema wie vor der Migration und die Migration laesst sich erneut einspielen.
BEGIN;
SET LOCAL lock_timeout = '5s';
-- Nur ausfuehren, wenn kein Turnier laeuft: DROP COLUMN und CREATE OR REPLACE brauchen kurz eine harte Sperre auf tournaments.
DROP TRIGGER IF EXISTS tournaments_clear_save_fingerprint ON public.tournaments;
DROP FUNCTION IF EXISTS public.tournaments_clear_save_fingerprint();
DROP FUNCTION IF EXISTS public.save_tournament(uuid, integer, text, boolean, jsonb, jsonb, jsonb, jsonb, uuid[], jsonb, jsonb, uuid[]);
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS save_fingerprint;
CREATE OR REPLACE FUNCTION public.tournaments_guard_lifecycle() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  -- 20261119_001 (@VA-019, @VA-015): gathering_id frei -- Zuordnen, Loesen und Loeschen der Veranstaltung auch nach dem Abschluss.
  c_free constant text[] := ARRAY['is_public', 'share_code', 'share_code_created_at', 'version', 'updated_at',
                                  'change_revision', 'owner_id', 'config', 'gathering_id'];
  v_switch boolean := coalesce(current_setting('app.lifecycle_write', true), '') = 'on'
                      AND current_user NOT IN ('authenticated', 'anon');
  v_skip   text[];
BEGIN
  -- W3: Client-Rollen setzen status nur auf 'draft' oder 'published' (completed/live/archived schließen nichts mehr).
  IF current_user IN ('authenticated', 'anon') AND NEW.status NOT IN ('draft', 'published')
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'Nicht erlaubt: status % setzt nur der Server (Turnier %).', NEW.status, NEW.id
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.lifecycle_status := 'draft';
    NEW.finished_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.lifecycle_status, NEW.finished_at) IS DISTINCT FROM (OLD.lifecycle_status, OLD.finished_at) AND NOT v_switch THEN
    RAISE EXCEPTION 'Nicht erlaubt: den Turnier-Zustand setzt nur der Server (Turnier %).', OLD.id
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.lifecycle_status IN ('finished', 'cancelled') AND NOT v_switch THEN
    -- standingDecisions hält tournaments_keep_standing_decisions für Client-Rollen ohnehin auf dem Serverwert.
    v_skip := CASE WHEN current_user IN ('authenticated', 'anon') THEN ARRAY['publicScorers', 'standingDecisions']
                   ELSE ARRAY['publicScorers'] END;
    IF to_jsonb(NEW) - c_free IS DISTINCT FROM to_jsonb(OLD) - c_free
       OR coalesce(NEW.config, '{}'::jsonb) - v_skip IS DISTINCT FROM coalesce(OLD.config, '{}'::jsonb) - v_skip THEN
      RAISE EXCEPTION 'TOURNAMENT_FINISHED: Turnier ist abgeschlossen (Turnier %).', OLD.id USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tournaments_guard_lifecycle() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
