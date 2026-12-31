# Ranking de mazos por comunidad · diseño aprobado (31/12/2026)

**Para qué:** que la gente participe ordenando mazos en una tier list y que la media de todos sea la tabla oficial.

**Decidido con Jesús**
- Ver la tabla es libre. Votar y agregar mazos pide entrar con cuenta (una persona, un voto por mazo).
- Filas S, A, B, C y D. El mazo se llama como su comandante y enseña su foto.
- Agregar: solo el comandante; la decklist es opcional y, si la hay, cualquiera la abre.
- Se clasifica arrastrando las fotos (ratón o dedo) o tocando una y eligiendo fila. Se guarda solo.

**Reglas**
- S = 5 … D = 1. Fila de la comunidad = media redondeada (≥4,5 S, ≥3,5 A, ≥2,5 B, ≥1,5 C, resto D), con nota y votos.
- Lo no clasificado no cuenta. Los mazos sin votos salen aparte.
- Un comandante (o pareja) sale una sola vez. Si alguien lo repite con decklist y no tenía, se le añade.
- Borra un administrador siempre; quien lo agregó, solo si no ha votado nadie más.

**Fuera de alcance:** comentarios, temporadas, rankings por bracket, publicar tu ranking por separado.

**Enfoques**
1. *Tablas propias con funciones de Supabase (elegido)*: la media sale de la base de datos y nadie ve los votos ajenos.
2. Reutilizar `decks` publicados: obligaría a tener el mazo guardado, justo lo que no se quiere.
3. Guardar el ranking de cada uno como un JSON: más simple, pero la media se calcularía en el navegador con los votos de todos a la vista.
