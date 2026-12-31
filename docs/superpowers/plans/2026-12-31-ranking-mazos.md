# Ranking de mazos · plan

**Goal:** apartado `#ranking` con la tabla de la comunidad y `#ranking/mio` con la tier list propia.
**Architecture:** `supabase/ranking.sql` guarda mazos y votos; `js/ranking.js` pinta las dos pestañas, el arrastre y los diálogos; `app.js` solo enruta.
**Tech Stack:** JS sin compilar, Supabase (RLS y RPC), Pointer Events, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-31-ranking-mazos-design.md`

## Global Constraints
- Textos en español; colores y letras con las variables de la web; tema claro y oscuro.
- Sin dependencias nuevas en la web. Nadie puede leer los votos de otra persona ni quién agregó un mazo.

## Review Focus
- Un guardado que falla: la foto vuelve a su fila y se avisa.
- Cambiar de pestaña con un voto en vuelo: la tabla espera al guardado.
- Deslizar la página con el dedo encima de una foto: desplaza, no arrastra.
- Falta ejecutar el SQL: se explica, no sale un error crudo.
- Decklist de otro comandante: se avisa y no se guarda.

### Task 1: base de datos (`supabase/ranking.sql`)
- Tablas `ranking_decks` y `ranking_votes(deck_id, user_id, tier 1..5, pos)`.
- `ranking_board()`, `ranking_deck_list(p_id)`, `ranking_add(p_cmds, p_text)`, `ranking_delete(p_id)`.
- [ ] Prueba con Postgres local: anónimo no vota ni agrega, no se leen votos ajenos, media, duplicados y borrado.

### Task 2: pantalla (`js/ranking.js`, `css/ranking.css`)
- `initRanking(helpers)`, `showRanking()`, `tierOf(avg) -> 1..5`.
- [ ] `tests/humo/ranking.mjs` con Supabase y Scryfall simulados, a 390 y 1366 px. Primero falla, luego pasa.

### Task 3: navegación y textos
- `index.html`, `app.js` (ruta, herramientas), `changelog.js`, `README.md`, `.vercelignore` (`docs/`).
- [ ] `humo.mjs`, `inspirarme.mjs` y `ranking.mjs` en verde.
