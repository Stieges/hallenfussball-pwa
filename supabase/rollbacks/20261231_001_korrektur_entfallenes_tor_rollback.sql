-- supabase/rollbacks/20261231_001_korrektur_entfallenes_tor_rollback.sql
-- RUECKWEG zu supabase/migrations/20261231_001_korrektur_entfallenes_tor.sql. Liegt bewusst NICHT in supabase/migrations (wird nie
-- automatisch eingespielt). public_view.match_events woertlich aus 20261212_001_golden_goal_fortsetzen.sql: ein durch Korrektur
-- entfallenes Tor ist dann fuer Zuschauer und Monitor wieder sichtbar. Gespeicherte Daten bleiben unveraendert.
-- Danach: public-read-core-unchanged in db_privilege_assertions.sql und pending_assertions_for zurueck, Drift-Check.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regprocedure('public_view.match_events(uuid,boolean,boolean,boolean,boolean)') IS NULL
     OR md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public_view.match_events(uuid,boolean,boolean,boolean,boolean)'))) NOT IN
          ('5a3f3e4f4d0b6e5fe0b19e7b64fea070', '13565ea286a3d28b5a6c5948d9a6e9b7') THEN
    RAISE EXCEPTION 'Rueckweg 20261231_001_korrektur_entfallenes_tor: match_events hat eine unbekannte Fassung -- nichts geaendert';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public_view.match_events(p_match_id uuid, p_goals boolean, p_cards boolean,
                                                    p_kicks boolean, p_numbers boolean)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  WITH ev AS (
    SELECT e.id, e.seq, e.type, e.team_id, e.section, e.clock_ms, e.payload, e.target_event_id
      FROM public.match_events e
     WHERE e.match_id = p_match_id
       AND e.event_format IS NOT NULL
       AND e.review_state IS NULL
  ), shown AS (
    SELECT ev.*,
           CASE WHEN ev.type = 'SHOOTOUT_KICK' THEN 'shooterNumber' ELSE 'playerNumber' END AS number_field
      FROM ev
     WHERE NOT EXISTS (SELECT 1 FROM ev r WHERE r.type = 'RETRACT' AND r.target_event_id = ev.id)
       -- 20261212_001 NEU (@SL-279, @ZM-180 Z. 2): ein Tor, das das Fortsetzen (REOPEN) nach einem Golden Goal zurueckgenommen hat, wird nicht mehr gezeigt.
       -- Das REOPEN nimmt das beendende Tor nur im Spielstand zurueck (Spalte `retracted`), es schreibt keine RETRACT-Zeile. Das Tor gilt als zurueckgenommen,
       -- wenn das naechste zustandsaendernde angenommene Ereignis danach ein REOPEN ist und das Spiel beim Tor nicht beendet war (letztes Anpfiff-, Abschnitts-,
       -- Abpfiff- oder REOPEN-Ereignis davor ist kein MATCH_END): ein Tor ohne Abpfiff davor beendet das Spiel nur als Golden Goal. Ein nachgetragenes Tor nach
       -- dem Abpfiff bleibt sichtbar, ebenso ein Tor, nach dem die Turnierleitung das Spiel direkt eintraegt (RESULT_ENTRY beendet das Spiel ohne Golden Goal, die Engine nimmt
       -- beim folgenden REOPEN kein Tor zurueck). Zurueckgenommene Tore (RETRACT) zaehlen dabei nicht als zustandsaendernd.
       AND NOT (ev.type IN ('GOAL', 'OWN_GOAL')
                AND coalesce((SELECT n.type FROM ev n
                      WHERE n.seq > ev.seq
                        AND n.type IN ('REOPEN', 'MATCH_END', 'MATCH_START', 'SECTION_START', 'RESULT_ENTRY', 'GOAL', 'OWN_GOAL')
                        AND NOT EXISTS (SELECT 1 FROM ev nr WHERE nr.type = 'RETRACT' AND nr.target_event_id = n.id)
                      ORDER BY n.seq LIMIT 1), '') = 'REOPEN'
                AND coalesce((SELECT p.type FROM ev p
                               WHERE p.seq < ev.seq AND p.type IN ('MATCH_START', 'SECTION_START', 'MATCH_END', 'REOPEN')
                               ORDER BY p.seq DESC LIMIT 1), 'MATCH_END') <> 'MATCH_END')
       AND ((p_goals AND ev.type IN ('GOAL', 'OWN_GOAL'))
            OR (p_cards AND ev.type IN ('YELLOW_CARD', 'YELLOW_RED_CARD', 'RED_CARD', 'TIME_PENALTY'))
            OR (p_kicks AND ev.type = 'SHOOTOUT_KICK'))
  )
  SELECT coalesce(jsonb_agg(public_view.without_nulls(jsonb_build_object(
           'id', s.id,
           'type', s.type,
           'team_id', s.team_id,
           'section', s.section,
           'clock_ms', s.clock_ms,
           'number', CASE WHEN p_numbers THEN
                       CASE WHEN amend.found THEN amend.value ELSE s.payload -> s.number_field END END,
           'duration_seconds', CASE WHEN s.type = 'TIME_PENALTY' THEN s.payload -> 'durationSeconds' END,
           'ends_on_goal', CASE WHEN s.type = 'TIME_PENALTY' AND jsonb_typeof(s.payload -> 'endsOnGoal') = 'boolean'
                                THEN s.payload -> 'endsOnGoal' END,
           'scored', CASE WHEN s.type = 'SHOOTOUT_KICK' THEN s.payload -> 'scored' END)) ORDER BY s.seq), '[]'::jsonb)
    FROM shown s
    LEFT JOIN LATERAL (
      SELECT true AS found,
             CASE WHEN coalesce(a.payload -> 'clear', '[]'::jsonb) ? s.number_field THEN NULL
                  ELSE a.payload -> s.number_field END AS value
        FROM ev a
       WHERE a.type = 'AMEND' AND a.target_event_id = s.id
         AND (a.payload ? s.number_field OR coalesce(a.payload -> 'clear', '[]'::jsonb) ? s.number_field)
       ORDER BY a.seq DESC
       LIMIT 1
    ) AS amend ON true;
$$;

COMMIT;
