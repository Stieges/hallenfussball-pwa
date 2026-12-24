#!/usr/bin/env node
// Einstieg (.husky/pre-commit). Ohne Abfrage „bin ich das Hauptmodul?“, wie scripts/vor-push/start.mjs.
import { starte } from './test-lauf.mjs'

await starte()
