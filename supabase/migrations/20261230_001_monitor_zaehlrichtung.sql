-- supabase/migrations/20261230_001_monitor_zaehlrichtung.sql
-- Hallenmonitor und Zuschauer-Seite folgen der Zaehlrichtung der Uhr (@ZM-139, @ZM-145; Befund C-MONITOR-UHR-OHNE-ZAEHLWEISE).
--   (Z) CREATE OR REPLACE public_view.config_for(jsonb,text,text,boolean): Text aus 20261118_008 wortgleich plus genau EINE
--       Bedingung -- aus matchCockpitSettings geht zusaetzlich timerDirection heraus, und zwar nur mit dem Wert
--       "countdown" oder "elapsed". Alles andere (anderer Text, anderer JSON-Typ, fehlt) bleibt weg; die App zaehlt dann
--       rueckwaerts. Keine Ton-, Bedien- oder Spielregel-Einstellung kommt zusaetzlich heraus.
--   Signatur, IMMUTABLE, PARALLEL SAFE, search_path und Rechte unveraendert. Keine Tabellen-, Policy-, Trigger- oder
--   Rechte-Aenderung, keine Bestandsdaten.
-- Fail-fast: config_for in der Fassung 20261118_008 (md5(prosrc) 4aed3d4925b10e80c0bed72e8dd840d0) oder dieser Datei
--   (Kennzeichen "20261230_001 (Z)"). Sonst Abbruch ohne Aenderung.
-- Reihenfolge: VOR oder NACH dem Ausrollen der App moeglich -- ohne den Schluessel zaehlt die App rueckwaerts, alte
--   App-Staende uebergehen den zusaetzlichen Schluessel.
-- RUECKWEG: supabase/rollbacks/20261230_001_monitor_zaehlrichtung_rollback.sql (config_for woertlich aus 20261118_008).
-- Beweis: scripts/public-payload-check.sh (Positivliste mit (Z), Gegenproben G20/G21). Sicherheitskern
--   public-read-core-unchanged auf die neue Fassung gezogen.
-- Produktion: Einspielen durch die Hauptsitzung nach Freigabe; dieser Branch spielt nichts ein. Wiederholbar.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regprocedure('public_view.config_for(jsonb,text,text,boolean)') IS NULL THEN
    RAISE EXCEPTION '20261230_001_monitor_zaehlrichtung: Voraussetzungen fehlen – zuerst 20261117_104 und 20261118_008 einspielen';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public_view.config_for(jsonb,text,text,boolean)'))) <> '4aed3d4925b10e80c0bed72e8dd840d0'
     AND position('20261230_001 (Z)' IN (SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public_view.config_for(jsonb,text,text,boolean)'))) = 0 THEN
    RAISE EXCEPTION '20261230_001_monitor_zaehlrichtung: public_view.config_for hat eine unbekannte Fassung (erwartet 20261118_008, das 20261117_104 voraussetzt) – erst klären';
  END IF;
END;
$$;

-- config nach Positivliste. Zielgruppe 'viewer' (Zuschauer-Link) oder 'screen' (Bildschirm eines Monitors).
CREATE OR REPLACE FUNCTION public_view.config_for(p_config jsonb, p_audience text, p_monitor_id text,
                                                  p_rankings_visible boolean)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
DECLARE
  c_config_keys constant text[] := ARRAY[
    'sportId', 'tournamentType', 'tournamentSystem', 'mode', 'groupSystem', 'breakBetweenPhases', 'gamePeriods',
    'halftimeBreak', 'gameDuration', 'breakDuration', 'roundLogic', 'numberOfRounds', 'placementLogic',
    'fieldAssignments', 'groups', 'fields', 'finals', 'playoffConfig', 'minRestSlots', 'isKidsTournament',
    'hideScoresForPublic', 'hideRankingsForPublic', 'publicLiveScore', 'publicEvents', 'publicScorers', 'resultMode',
    'ageClass', 'organizer', 'bibColor', 'spectatorDisplay', 'hostTeamIds', 'openingMode', 'placementsToPlayOut',
    'forfeitScore', 'monitorReferees'];
  v_config jsonb := CASE WHEN jsonb_typeof(p_config) = 'object' THEN p_config ELSE '{}'::jsonb END;
  v_out jsonb;
  v_contact jsonb := v_config -> 'contactInfo';
  v_monitor jsonb;
  v_sponsor_ids text[];
BEGIN
  SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) INTO v_out
    FROM jsonb_each(v_config) AS e
   WHERE e.key = ANY (c_config_keys) AND e.value <> 'null'::jsonb;

  -- 20261118_008 (U): Uhr am Monitor und auf der Zuschauer-Seite (@ZM-166, @ZM-137) -- aus matchCockpitSettings NUR die
  -- Uhr-Art und die Laenge der Schlussphase (die Anzeige liest genau diese zwei, tournamentView clockRulesOf); keine Ton-,
  -- Bedien- oder Spielregel-Einstellungen. Nur mit dem passenden JSON-Typ; sonst fehlt der Wert (Vorgabe der App).
  IF jsonb_typeof(v_config -> 'matchCockpitSettings') = 'object' THEN
    v_out := v_out || jsonb_build_object('matchCockpitSettings', (
      SELECT coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
        FROM jsonb_each(v_config -> 'matchCockpitSettings') AS s
       WHERE (s.key = 'clockMode' AND jsonb_typeof(s.value) = 'string')
          OR (s.key = 'finalPhaseMinutes' AND jsonb_typeof(s.value) = 'number')
          OR (s.key = 'timerDirection' AND s.value IN ('"countdown"'::jsonb, '"elapsed"'::jsonb))));  -- 20261230_001 (Z)
    IF v_out -> 'matchCockpitSettings' = '{}'::jsonb THEN
      v_out := v_out - 'matchCockpitSettings';
    END IF;
  END IF;

  -- Gleichstands-Entscheidungen: nur wenn Tabellen oeffentlich sind; ohne Begruendung und ohne Altfelder (Person,
  -- Zeit, Grund). basis ist seit TB v2 der Fingerabdruck der Grundlage (src/core/standings/decisions.ts decisionBasis:
  -- Punkteschema, Kriterien, [Spielkennung, Stand, Status, Nichtantritt] der Spiele des Blocks) -- ohne ihn uebernimmt
  -- die Anzeige die Entscheidung nie (@W2A-059 Z. 3). Durchgereicht wird er nur in genau dieser Form (JSON-Objekt mit
  -- points, criteria, matches[, forfeit]); jeder andere Text (Altwert, frueher Begruendung) wird zu "".
  IF p_rankings_visible AND jsonb_typeof(v_config -> 'standingDecisions') = 'array' THEN
    v_out := v_out || jsonb_build_object('standingDecisions', (
      SELECT coalesce(jsonb_agg(public_view.without_nulls(jsonb_build_object(
               'id', d -> 'id', 'groupId', d -> 'groupId', 'teamIds', d -> 'teamIds', 'order', d -> 'order',
               'kind', d -> 'kind', 'shootout', d -> 'shootout',
               'basis', CASE WHEN jsonb_typeof(d -> 'basis') = 'string' AND pg_input_is_valid(d ->> 'basis', 'jsonb') THEN
                          CASE WHEN jsonb_typeof((d ->> 'basis')::jsonb) = 'object'
                                    AND ((d ->> 'basis')::jsonb ?& ARRAY['points', 'criteria', 'matches'])
                                    AND ((d ->> 'basis')::jsonb - ARRAY['points', 'criteria', 'matches', 'forfeit']) = '{}'::jsonb
                               THEN d -> 'basis' ELSE '""'::jsonb END
                        ELSE '""'::jsonb END)) ORDER BY ord), '[]'::jsonb)
        FROM jsonb_array_elements(v_config -> 'standingDecisions') WITH ORDINALITY AS x(d, ord)
       WHERE jsonb_typeof(d) = 'object'));
  END IF;

  IF p_audience = 'viewer' THEN
    -- Kontaktperson des Veranstalters nur mit Haekchen (@ZM-097, @W1-030..032); nur diese vier Felder.
    IF jsonb_typeof(v_contact) = 'object' AND v_contact -> 'showPublic' = 'true'::jsonb THEN
      v_out := v_out || jsonb_build_object('contactInfo', public_view.without_nulls(jsonb_build_object(
        'name', v_contact -> 'name', 'email', v_contact -> 'email', 'phone', v_contact -> 'phone',
        'website', v_contact -> 'website', 'showPublic', true)));
    END IF;
  ELSIF p_audience = 'screen' THEN
    -- Nur der eigene Monitor und nur die Sponsoren seiner Folien (E-A2, @ME-018).
    SELECT m INTO v_monitor
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_config -> 'monitors') = 'array'
                                     THEN v_config -> 'monitors' ELSE '[]'::jsonb END) AS x(m)
     WHERE m ->> 'id' = p_monitor_id
     LIMIT 1;
    IF v_monitor IS NOT NULL THEN
      v_out := v_out || jsonb_build_object('monitors', jsonb_build_array(v_monitor));
      SELECT coalesce(array_agg(DISTINCT s -> 'config' ->> 'sponsorId'), ARRAY[]::text[]) INTO v_sponsor_ids
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_monitor -> 'slides') = 'array'
                                       THEN v_monitor -> 'slides' ELSE '[]'::jsonb END) AS y(s)
       WHERE s -> 'config' ->> 'sponsorId' IS NOT NULL;
      v_out := v_out || jsonb_build_object('sponsors', (
        SELECT coalesce(jsonb_agg(public_view.without_nulls(jsonb_build_object(
                 'id', sp -> 'id', 'name', sp -> 'name', 'logoUrl', sp -> 'logoUrl', 'logoBase64', sp -> 'logoBase64',
                 'websiteUrl', sp -> 'websiteUrl', 'tier', sp -> 'tier')) ORDER BY ord), '[]'::jsonb)
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_config -> 'sponsors') = 'array'
                                         THEN v_config -> 'sponsors' ELSE '[]'::jsonb END) WITH ORDINALITY AS z(sp, ord)
         WHERE sp ->> 'id' = ANY (v_sponsor_ids)));
    END IF;
  ELSE
    RAISE EXCEPTION 'public_view.config_for: unbekannte Zielgruppe %', p_audience USING ERRCODE = '22023';
  END IF;
  RETURN v_out;
END;
$$;

COMMIT;
