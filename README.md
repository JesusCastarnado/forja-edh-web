# Forja EDH

## Correo de novedades

En Admin → Correo de novedades, elegir una fecha del historial, editar asunto y texto, revisar destinatarios y enviar primero una prueba al propio administrador. Cada envío de campaña requiere confirmación. Solo participan cuentas verificadas que activen el correo en Mis mazos. Las bajas no afectan a la autenticación. No se suscriben cuentas anteriores automáticamente. Cada envío se identifica por su asunto y contenido: si ya se usaron, no se repite a nadie ni se añaden suscripciones posteriores, y «Revisar destinatarios» avisa de que hay que cambiarlos para hacer un envío nuevo.

Aplicar `supabase/novedades.sql` en la base de Forja tras el esquema principal. Definir solo en el servidor las variables FORJA_MAIL_FROM (dirección verificada, sin nombre), FORJA_SMTP_HOST, FORJA_SMTP_PORT (465 o 587), FORJA_SMTP_USER y FORJA_SMTP_PASS. Comprobar que el proveedor permite comunicaciones a suscriptores. No modificar la configuración de Supabase Auth. Si se usa el mismo remitente de los códigos, vigilar límites y reputación. La prueba SMTP solo llega al administrador autenticado. No habilitar credenciales de producción en vistas previas.

Mantener la pestaña abierta durante el envío. El panel solicita un destinatario por vez, con pausa de un segundo. La campaña se identifica por el asunto y contenido exactos, sin espacios extremos. Para reanudar, volver a usar ambos sin cambios. Cambiarlos inicia otra campaña. Los envíos inciertos quedan reservados para evitar duplicados y se deben verificar en el proveedor. Los totales indican aceptación SMTP, no lectura ni entrega final. La baja usa un enlace personal de forjaedh.com y requiere confirmación sin iniciar sesión.

## Mazo activo y navegación · 21/12/2026

El selector en Analizar, Comparar, Colección, Probar mano y Simulador utiliza el mazo de Analizar. Permite abrir una copia de un guardado, pegar una lista o probar Krenko. Cambiar de lista pide confirmación si se reemplaza trabajo. Las entradas manuales de Comparar se mantienen independientes. Jugar recupera la lista del navegador mediante `jugar.html#activo` y exige seleccionarla antes de jugar. No se envían cartas en la URL.

Inspirarme separa los precios disponibles y pendientes por moneda y rango, con consulta individual al abrir cada lista. El análisis enfoca el resumen. El contador permite empezar con los valores de la mesa antes de personalizar nombres. En el buscador se pueden volver a desplegar los ejemplos.

Constructor y analizador de mazos de **Magic: The Gathering** para el formato **Commander (EDH)**.

- **Web publicada:** https://forjaedh.com
  - La dirección antigua (forja-edh-web.vercel.app) lleva a la nueva, a la misma página y pestaña (`#mazos`, `jugar.html#sala=…`). Lo hace `js/dominio.js` en el navegador, porque lo que va detrás de `#` no llega al servidor. Además se lleva lo guardado en el navegador: mazos, colección, contador de vidas y ajustes. `migrar.html` lo junta con lo que ya hubiera en forjaedh.com: por mazo y por carta gana el cambio más reciente, y del resto se queda lo que hubiera. No viajan la sesión (hay que volver a entrar; con cuenta, la nube lo trae todo) ni las partidas online guardadas. `migrar.html` solo acepta datos que vengan de la dirección antigua.
- **Cartas, imágenes, precios (en $ o en €) y novedades:** en directo desde [Scryfall](https://scryfall.com).
- **Combos:** con los datos gratuitos de [Commander Spellbook](https://commanderspellbook.com).
- **Sinergia con el comandante:** con los datos públicos de [EDHREC](https://edhrec.com) de cada comandante.
- **IA:** Claude. En local usa tu cuenta de Claude; en la web publicada está desactivada (o con clave de API si la configuras).
- **Mis mazos en la nube:** [Supabase](https://supabase.com), entrando con GitHub o con tu email.

Todo funciona con planes gratuitos: Vercel, Supabase, Scryfall y Commander Spellbook no cuestan nada, y la IA en local va incluida en tu suscripción de Claude.

---

## Colección y filtros

En Colección, «Mis cartas» y «Deseos» comparten búsqueda, tipo, identidad de color, orden y vista de galería o lista. La vista se recuerda en el navegador. «Añadir carta» abre la búsqueda de Scryfall para la pestaña activa. «Importar» reúne la carga de listas y archivos, la descarga y el vaciado con confirmación. Las cantidades, deseos y sincronización conservan el formato anterior.

En Inspirarme, «Temáticas» abre una lista con búsqueda y casillas. «Cualquiera» incluye mazos con una o más de las temáticas elegidas y «Todas» exige que coincidan todas. El recuento refleja el resto de filtros y las páginas cargadas. Cada etiqueta se puede quitar de forma independiente.

## Construir → Inspirarme

Con un solo comandante, la galería carga automáticamente una página de Archidekt por visitas y permite pedir más. Se muestran mazos públicos listados de Commander con 100 cartas según la fuente. La búsqueda por pareja se mantiene en Forja y en archivos. Las etiquetas y el bracket de Archidekt pueden faltar. Los filtros se aplican sobre las páginas cargadas. El precio y la nota de cada lista de Archidekt se calculan al abrirla y se incorporan a la galería. El visor usa el importador de Archidekt y descarta las cartas de categorías excluidas aunque tengan otra etiqueta. Los catálogos de EDHREC y Moxfield siguen siendo manuales.

La galería consulta los mazos publicados en Forja en lotes de 100. Filtra por fuente, temática, bracket, intervalo de precio y nombre o autor antes de paginar de 12 en 12. La recomendación usa cartas pendientes conocidas, nota de Forja, visitas y fecha, sin atribuir votos a proveedores externos. Los brackets de la galería son orientativos y se revisan al abrir la lista.

«Añadir archivos» admite el índice JSON de EDHREC de ese comandante (tabla con urlhash, tags, bracket, price en USD y savedate) y listas .txt de Moxfield. Los índices muestran fichas enlazadas, sin la lista completa. En Forja y Moxfield se infiere la temática del título o nombre de archivo. No se convierte entre monedas. Las importaciones se conservan por comandante en memoria hasta recargar o cerrar la pestaña. Un nuevo índice de EDHREC sustituye al anterior para ese comandante. Las consultas de cartas y combos usan los servicios habituales. Los archivos de EDHREC y Moxfield no se sincronizan automáticamente.

Elige comandante y, si procede, pareja. Abre un mazo público de Forja, consulta el mazo medio de EDHREC o busca listas de jugadores en EDHREC y Moxfield. Para listas externas copia el texto exportado y pégalo en Inspirarme. En Moxfield usa Export → Copy for MTGA. Si faltan las etiquetas de comandante, se usa la selección del buscador.

La vista visual agrupa por tipo, permite ampliar cartas, copiar texto, guardar una copia independiente y editar paso a paso. Si hay cartas sin reconocer solo se permite copiar el original. Se pide confirmación antes de reemplazar un borrador, incluso con el mismo comandante.

## Índice

1. [Qué puedes hacer](#qué-puedes-hacer)
2. [Usarla: web publicada o en local](#usarla-web-publicada-o-en-local)
3. [La IA](#la-ia)
4. [Mis mazos y la nube](#mis-mazos-y-la-nube)
5. [Cómo está hecha](#cómo-está-hecha)
6. [Montarla desde cero](#montarla-desde-cero)
7. [Costes y límites](#costes-y-límites)
8. [Problemas frecuentes](#problemas-frecuentes)
9. [Próximas funciones](#próximas-funciones)
10. [Notas](#notas)

---

## Qué puedes hacer

### Mi taller

Al abrir la web sin dirección de sección o con `#inicio`, puedes **Analizar una lista** o **Construir un mazo**. En Analizar también puedes pedir un mazo de ejemplo, que es el del **comandante del día**. La web espera a que lo pidas para que el ejemplo no sustituya tu lista.

**Comandante del día** (`js/daily.js`): Inicio enseña cada día un comandante distinto, el mismo para todos ese día, con su ilustración, el porqué y los botones «Montar su mazo» (lo genera en Analizar, avisando antes si vas a perder el mazo que tienes ahí) y «Ver en EDHREC». Tres de cada cuatro días es una **novedad**: un comandante que se estrena (no una reimpresión) en las colecciones de los últimos 60 días, de los más jugados. El cuarto día alterna uno de los **más populares** de EDHREC y uno **curioso** de una lista propia (Zedruu, Phelddagrif, Gonti…). Si no hay novedades, cada día sale uno popular. Las listas se recorren en orden para no repetir, y el elegido se guarda en el navegador hasta el día siguiente. Sin conexión con Scryfall, el ejemplo vuelve a ser Edgar Markov.

**Programarlo desde Admin**: en **Admin → Comandante del día** ves la cola de los próximos 7, 14, 30 o 60 días (o hasta la fecha que elijas): cada día con su ilustración, el comandante, el porqué y si es **Elegido** por ti o **Automático** (novedad, popular o curioso). «Elegir» o «Cambiar» fija uno para ese día (comandante con autocompletado, porqué y «Propuesto por»), y «Automático» lo devuelve a la elección de la web. El de hoy cambia al momento: la portada consulta siempre lo programado antes de usar lo guardado en el navegador. Encima salen las **propuestas pendientes** de Sugerencias: «Añadir a la cola» la pone en el primer día libre a partir de mañana (o en el día que elijas), la marca como «¡Hecha!» y responde a quien la mandó con el día en que saldrá; «Descartar» la marca como descartada. Lo programado está en la tabla `daily_commanders` de Supabase (cualquiera la lee; solo los administradores la cambian). Si la tabla no existe o no hay conexión, la web elige sola y Admin avisa de que falta ejecutar `supabase/schema.sql`.

- **Continuar edición** recupera el último mazo de Analizar o el borrador de Paso a paso. La portada muestra el nombre, las cartas y, cuando están disponibles, los colores y el arte del comandante. Si falla Scryfall puedes volver a abrir el texto guardado y reintentar el análisis.
- **Mazos recientes** muestra los tres últimos guardados en tarjetas, con la ilustración y el nombre separados. Pulsa la imagen o el nombre para abrir la lista y el lápiz para editarla paso a paso. Si falta la ilustración aparece un símbolo de cartas.
- **Preparar la partida** reúne Comparar mazos, Probar mano y el acceso directo al simulador (`#simulador`). **En la mesa** abre Jugar online o el contador de vidas.
- En escritorio (desde 981 px), la barra lateral mantiene los accesos en el mismo sitio. El botón junto a **Forja EDH** permite plegarla y dejar solo los iconos. El navegador recuerda tu elección. Con la barra plegada, la instalación se identifica con un icono de descarga. **Herramientas** abre el menú junto al botón. **Comunidad** se abre desde **Mis mazos**. **Cuenta y ajustes** queda al pie. En tablet las pestañas se deslizan y en móvil (hasta 760 px) la barra inferior incluye **Más**.
- Con teclado, **Saltar al contenido** lleva al área de trabajo. Las flechas recorren los menús de herramientas y cuenta. Escape los cierra y devuelve el foco. Se conservan las rutas anteriores, el tema del sistema y la elección del modo de construcción.

La ilustración del comandante se funde con el fondo a ambos lados. En móvil y tablet la cabecera ocupa todo el ancho y los botones respetan los márgenes de seguridad del dispositivo.

En ventanas de portátil la barra lateral y Mi taller ajustan sus espacios a la altura disponible. En Paso a paso, si no caben tres columnas de cartas junto al mazo, la lista pasa debajo. Con poca altura el resumen se desplaza junto con las cartas.

Los títulos y nombres de mazo usan Alegreya, las descripciones de cabecera usan Crimson Text y los controles conservan Source Sans 3. Si Google Fonts no está disponible, se usan fuentes del sistema. El estilo común está en `css/styles.css`. La navegación y la portada se definen en `css/taller.css`. La mesa y el contador mantienen pantallas de juego independientes, controles táctiles y menús compactos. En el contador, Escape vuelve a la partida.

### Sinergia con el comandante (en toda la web)

Todo lo que sugiere cartas mira primero **qué encaja con tu comandante**, no solo qué es popular en general. Usa los datos de EDHREC de ese comandante: en qué porcentaje de sus mazos se juega cada carta y su **sinergia** (cuánto más se juega con él que con otros comandantes de sus colores). La popularidad general solo desempata.

- **Generar automático**, **Paso a paso** (con la etiqueta «Sinergia» y el «% de mazos» en cada carta), **Sugerencias rápidas** (también propone cortar lo que casi nadie juega con tu comandante) y **A presupuesto** ordenan así las cartas.
- La IA (**Optimizar**, **Que la IA lo genere**, **A presupuesto con IA** y **¿Encaja esta carta?**) recibe la lista de cartas con sinergia que te faltan y las del mazo que casi nadie juega con tu comandante, con la orden de preferir la sinergia a los staples genéricos.
- Si EDHREC no tiene datos de un comandante (muy nuevo o poco jugado), se usa el texto del comandante (tipos de criatura y temas como fichas, contadores o cementerio).

### Analizar

Pegas la lista de tu mazo (de Moxfield, Archidekt, ManaBox o cualquier texto «1 Nombre de carta») y obtienes:

- **Nota** (de D a A+) y **nivel** (precon, mejorado, fuerte, competitivo).
- **Bracket estimado** con las reglas oficiales del [14 de diciembre de 2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026), y un panel que dice **por qué**: qué cartas lo suben y qué quitar para bajar al anterior.

  | Bracket | Game Changers | Maná rápido (GC) | Combos de 2 cartas | Turnos extra | Destrucción masiva de tierras |
  |---|---|---|---|---|---|
  | B1 Exhibition, B2 Battlecruiser | 0 | 0 | No | 1 carta | No |
  | B3 Clash | hasta 3 | 0 | No | 1 carta | No |
  | B4 High-Power | hasta 6 | hasta 3 | Sí | Sí | No |
  | B5 Unlimited (incluye cEDH) | Sin límite | Sin límite | Sí | Sí | Sí |

  B1 depende de la intención del mazo, así que lo mínimo que se estima es B2. Los Game Changers los marca Scryfall; la lista de maná rápido es la oficial y la de destrucción de tierras es propia (no hay una oficial). En Mis mazos, Comunidad y Filtraciones el bracket se vuelve a calcular con las reglas actuales, no se usa el que se guardó. Construir no cuenta los combos hasta que analizas el mazo.
- **Curva de maná**, tipos de carta y símbolos de maná por color.
- **Esqueleto**: tierras, ramp, robo, removal y barridos frente a las cifras recomendadas.
- **Mano inicial**: probabilidad de tener 2–4 tierras, 3 o más, y ramp en mano.
- **Avisos**: cartas fuera de la identidad de color, prohibidas, repetidas o no encontradas.
- **Precio** aproximado del mazo (en dólares o en euros).
- **Combos** (de Commander Spellbook): los que el mazo ya tiene completos, con los pasos para hacerlos, y los que se quedan **a una carta**, con un botón para añadirla. Los combos infinitos de dos cartas cuentan para el bracket (B4 como mínimo).
- **Tu colección**: cuántas cartas del mazo tienes, cuántas te faltan y cuánto cuestan, con «Copiar las que faltan» (texto plano, una carta por línea, en el formato que elijas: «1 Sol Ring», «1x Sol Ring» o solo los nombres; las de dos caras, con el nombre de delante; si el navegador no deja copiar, el texto sale a la vista y seleccionado) y «Añadir a la lista de deseos».
- Vista de **lista** o **visual** con las imágenes. Al pasar el ratón ves la carta y al pulsarla, su ficha. En las dos se pueden quitar cartas: con la «×» de la fila en la lista, o con la «×» que sale en la esquina de cada carta en la visual (en el móvil se ve siempre).
- **Ficha de una carta** (en toda la web): la carta en grande con su texto, precio, legalidad, favorita y «Añadir a un mazo». Si es de **dos caras**, se ve una sola carta que **se gira** al tocarla o con «↻ Girar carta». En los mazos compartidos y de la comunidad, también la imagen del comandante abre su ficha.

Además, en el panel **Optimizar** las opciones van en dos grupos: **Con IA** (Optimizar con IA, Guía del mazo y el bracket objetivo) y **Sin IA, al momento** (Sugerencias rápidas, Ajustar a 100, A presupuesto y Mejorar con mi colección). Arriba, junto a la lista, «Analizar mazo» es el botón principal, seguido de «Guardar en Mis mazos» y de «Copiar lista» con su formato al lado. Si el mazo tiene menos de 8 cartas, «Mano inicial» explica que faltan cartas en vez de mostrar porcentajes vacíos.

- **Optimizar con IA**: lee cómo está montado el mazo y qué pide el comandante, te deja elegir el estilo (reforzar el actual, otro arquetipo o «a mi manera») y el **presupuesto de la mejora** (lo máximo que quieres gastar sumando las cartas nuevas), y propone cortes y añadidos. Cada añadido muestra su precio y su sinergia; los que se pasan del presupuesto se descartan. Cada añadido se comprueba en Scryfall: que exista, que sea legal y que esté en tu identidad de color.
- **Guía del mazo** (IA): cómo se juega el mazo, para ti o para compartir (sustituye a la antigua «Radiografía», que hacía casi lo mismo): el mazo en una frase, cómo gana, mulligan, primeros turnos, medio juego, cómo cerrar, cartas clave, combos, qué le cuesta y consejos. Puedes **copiarla** o, si el mazo está en Mis mazos, **guardarla con él**: entonces se ve en Mis mazos («Más» → «Ver la guía»), en Analizar («Ver su guía») y en el **enlace compartido**, para que tus amigos sepan jugarlo. Si cambias el mazo, la guía avisa de que es de una versión anterior.
- **Importar por enlace**: pega en el cuadro de la lista el enlace de un mazo público de **Archidekt** y pulsa «Analizar mazo»: se trae solo, con su comandante (sin sideboard ni maybeboard). **Moxfield** no deja leer sus mazos desde otras webs, así que al pegar un enlace suyo te explica cómo copiarlo: en Moxfield, «Export» → «Copy for MTGA», y pegar la lista.
- **Copiar lista** en el formato que quieras: *para Moxfield / Arena* (secciones Commander y Deck), *para Archidekt* (`1x Carta` con la etiqueta `[Commander]`) o *texto simple* (`*CMDR*` en el comandante).
- **Sugerencias rápidas** (sin IA): rellena lo que le falta al esqueleto con las cartas más jugadas en tus colores.
- **Ajustar a 100** (sin IA): si el mazo tiene más de 100 cartas (por ejemplo, porque has añadido unas ideas), propone qué quitar y por qué hasta dejarlo en 100. Primero lo obligatorio (fuera de colores, no legal, copias repetidas); después, de una en una y recalculando el esqueleto tras cada corte, lo que menos se juega con tu comandante según EDHREC, lo que sobra del esqueleto (más de 38 tierras, ramp o robo de sobra) y lo más caro de coste, sin bajar de los mínimos ni tocar las piezas de los combos que ya tienes. Cada carta lleva su motivo; puedes desmarcar las que quieras conservar y marcar otras de «Otras que podrías quitar». Nada se quita hasta que pulsas «Quitar las marcadas». También se abre con el enlace «ajustar» que sale junto a «Sobran N».
- **Fichas del mazo**: todas las fichas y emblemas que crean las cartas del mazo (según Scryfall), con qué cartas las crean. En Jugar, el botón «Ficha» enseña primero las de tu mazo.
- **A presupuesto**: escribes un precio máximo («déjamelo en 100 €») y propone cambios carta por carta, de la más cara a la más barata, hasta bajar de esa cifra. Sin IA cambia cada carta por una de las más jugadas que cumple la misma función (ramp por ramp, robo por robo, una criatura del tema por otra del tema…) y cuesta mucho menos; con IA, Claude elige los cambios pensando en la sinergia, y la web comprueba que cada cambio sea legal, esté en tus colores y salga más barato. Nada se aplica hasta que pulsas «Cambiar» o «Aplicar todos».
- **Mejorar con mi colección** (sin IA): mira las cartas de tu **Colección** que son de los colores de tu comandante y no están en el mazo, y propone cambios carta por carta: sale la que peor encaja con tu comandante (según EDHREC, los temas de su texto y lo jugada que es) y entra una tuya que cumple la misma función (ramp por ramp, robo por robo, tierra por tierra, una criatura del tema por otra del tema…) y encaja claramente mejor. No toca las piezas de tus combos ni las básicas, y marca las Game Changers que entrarían (pueden subir el bracket). Si ninguna carta tuya lo mejora, te lo dice. Nada se aplica hasta que pulsas «Cambiar» o «Aplicar todos».
- **Novedades para tu mazo**: cartas nuevas (no reimpresiones) de los últimos 5 meses en tus colores, previews incluidas. Primero salen las que encajan con tu comandante, con la razón: «Sinergia +X %» (EDHREC) o su tema, por ejemplo «Tema «vampire»» (la tribu del comandante manda sobre temas genéricos como las fichas). Después, el resto de novedades.
- **Editar paso a paso**: abre el mazo en el constructor guiado.
- **Guardar en Mis mazos** / **Guardar cambios**.

### Construir

Eliges comandante (y partner o fondo si lo tiene), tema, bracket y **presupuesto del mazo** (lo que quieres que cueste entero, comandante incluido; vacío = sin límite), y:

- **Que la IA lo genere**: Claude arma las 99 (o 98 con dos comandantes) teniendo en cuenta las cartas nuevas.
- **Generar automático** (sin IA): las cartas más jugadas según EDHREC, con cuotas de ramp, robo e interacción y las tierras repartidas según tus colores.
- **🎉 FIESTA** (IA, debajo de los botones): la IA elige un comandante de tu **colección** y le monta el mazo solo con tu **bulk**, las cartas de tu colección, más tierras básicas.
  - Solo puede elegir entre tus comandantes que tengan al menos 40 cartas tuyas en sus colores. Los ve en otro orden cada vez y elige el que dé el mazo más divertido, no el más fuerte. Los 5 últimos que eligió no vuelven a salir mientras queden al menos 3 más (se recuerda en el navegador).
  - Rellena Comandante y Tema con su elección, y en el resultado explica por qué lo eligió.
  - Si la IA propone una carta que no tienes, se descarta; si faltan cartas, se completa con tu colección (sin IA) y con básicas.
- **Presupuesto total**: con presupuesto, las cartas se eligen con un tope por carta holgado y, si el mazo aun así se pasa, se cambian las más caras por alternativas baratas con la misma función (lo mismo que «A presupuesto» de Analizar) hasta bajar del total. La IA recibe también el presupuesto y lo que cuesta el comandante. Al terminar te dice cuánto cuesta el mazo y cuántas cartas se cambiaron; si no se puede bajar del total sin perder la función de las cartas (por ejemplo, porque el comandante ya es muy caro), te lo avisa.
- **Mi colección**: *Primero las que tengo* pone delante las cartas que marcaste en Colección (salvo que otra tenga mucha más sinergia con el comandante) y *Solo las que tengo* usa únicamente las tuyas, más tierras básicas. Tus cartas entran como candidatas aunque no estén entre las más jugadas. Con IA, Claude recibe tus cartas de esos colores, y en modo «solo» se descartan las que proponga y no tengas. Al terminar te dice cuántas cartas tuyas usa y cuántas te faltan (con su precio); en el panel «Tu colección» de Analizar puedes pasarlas a la lista de deseos.
- Lista de **comandantes nuevos** de los últimos 4 meses.

### Paso a paso

Un constructor guiado:

1. **Eliges comandante**: buscador, filtro por colores («exactos» o «que contengan»), estilos (Fichas, Contadores +1/+1, Agresivo, Aristócratas, Cementerio, Artefactos, Hechizos, Tierras, Voltron, Vida) y los más jugados.
2. **Montas el mazo por categorías**, cada una con su objetivo. **Los objetivos se adaptan a tu comandante**: con los datos de EDHREC se calcula cuántas cartas de cada categoría lleva de media un mazo real de ese comandante (sumando, por categoría, en qué porcentaje de sus mazos aparece cada carta) y se reparte el espacio sin tierras en esas proporciones. Por ejemplo, Kinnan pide unas 21 de aceleración y ningún barrido; Light-Paws (voltron de auras), 13 de protección y solo 4 de aceleración. En cada paso se ve el objetivo adaptado y el general («con Kinnan se suelen jugar 21; lo general son 10»), y con **«Usar las generales»** vuelves a las cifras de siempre (la elección se recuerda). Si EDHREC no tiene datos suficientes del comandante, se usan las generales:

   | Paso | Objetivo general |
   |---|---|
   | Aceleración (ramp) | 10 |
   | Robo de cartas | 10 |
   | Removal puntual | 8 |
   | Barridos | 3 |
   | Protección | 4 |
   | Recursión | 3 |
   | Tutores | 2 |
   | Plan del comandante | 23 (22 con dos comandantes) |
   | Tierras | 36 |

   En cada paso salen sugerencias en tus colores. Un clic añade la carta y otro la quita. Las que ya tienes en el mazo de ese paso salen las primeras («En tu mazo»), aunque no estén entre las sugerencias, para quitarlas rápido; si quitas una, se queda en su sitio hasta que cambies de paso, por si quieres volver a ponerla. Las que encajan con el texto de tu comandante llevan la etiqueta **Sinergia**.
3. **Modo libre**: busca cualquier carta en tu identidad de color (por nombre, tipo o con la sintaxis de Scryfall).
   - **Filtro por tipo** (en cada paso y en el modo libre): encima de las cartas, unas píldoras con icono para criatura, artefacto, encantamiento, instantáneo, conjuro, planeswalker, tierra y batalla, cada una con cuántas cartas hay de ese tipo. Se pueden marcar varias (sale la carta si es de cualquiera de ellas; una criatura artefacto cuenta en las dos); «Todas» quita el filtro. Solo salen los tipos que hay en ese paso y la elección se recuerda. En el móvil es una fila que se desliza.
4. **Completar con básicas**: rellena las tierras que faltan según tus símbolos de maná.
5. **¿Encaja esta carta?**: escribe una carta que te guste y la IA te dice si encaja en el mazo (*Buena idea*, *Depende* o *Mejor no*), con razones a favor y en contra, qué cartas quitarías para meterla y alternativas mejores, cada una con su botón para añadir o quitar. Antes de llamar a la IA comprueba gratis que la carta exista, sea legal y entre en los colores de tu comandante.
6. **Mi colección** (en «Filtrar»): *Primero las que tengo* pone tus cartas delante en las sugerencias de cada paso y *Solo las que tengo* esconde el resto. Las tuyas llevan la etiqueta **La tengo**, y debajo ves cuántas cartas del mazo son tuyas y cuánto costaría lo que falta. El Autorrellenar (con y sin IA) respeta esta opción.
7. **Autorrellenar**: cuando ya has puesto las cartas que tenías claras (10, 15, 85…) y no sabes qué más meter, completa el mazo hasta 100:
   - **Con IA**: Claude mira tu comandante y **las cartas que ya has puesto** (tribus, tipos y mecánicas que se repiten) y elige las que faltan, cubriendo primero las categorías que van cortas y manteniendo tu bracket y tu precio máximo por carta. También recibe las cartas con más sinergia según EDHREC.
   - **Rápido (sin IA)**: las que más encajan con el comandante en las categorías que faltan, y luego para el plan del comandante.
   - En los dos casos te enseña la **propuesta agrupada por categoría**, con el motivo de cada carta y el coste total, y **no añade nada hasta que pulsas «Añadir las marcadas»**; puedes desmarcar las que no quieras. Cada carta de la IA se comprueba en Scryfall (que exista, sea legal, esté en tus colores, no esté repetida y respete el precio); si alguna no vale, su hueco se cubre con las que más encajan. Los huecos de tierras que queden se rellenan con básicas según tus colores.

Arriba ves siempre las cartas que llevas (de 100), el precio, el coste medio, el bracket y los Game Changers; a la derecha, tu mazo por categorías y la curva. El borrador se guarda solo. Con **Analizar mazo** pasas a la pestaña Analizar, con **Guardar en Mis mazos** lo guardas y con **+ Nuevo mazo** vuelves a elegir comandante para empezar otro (si el actual tiene cambios sin guardar, te ofrece guardarlo antes).

También sirve para **editar mazos que ya tienes**: desde Analizar o desde Mis mazos, pulsa «Editar paso a paso» y se abre en el primer paso incompleto.

### Buscador

Un buscador de cartas aparte, que no mira ningún mazo (`#buscar`). Pides las cartas en español, como se lo dirías a un amigo, y salen ordenadas por lo que más se juega en Commander (o por precio, coste o novedad).

- **Qué entiende** (sin IA, `js/nlsearch.js`): colores sueltos (rojo, azul…), gremios y clanes (Gruul, Dimir, Esper, Jund…; busca cartas que caben en un mazo de esos colores), «mono»; tipos (criatura, artefacto, instantáneo…) y tribus (elfos, zombis, dragones…); coste («barata», «de coste 2», «por 3 o menos»), precio («menos de 2 €»), fuerza; y lo que hace la carta: barridos (de artefactos, encantamientos, criaturas o cementerios), mill (a un oponente o a toda la mesa), ping y daño, drenar, robo, tutores, contrahechizos, descarte, wheel, ramp, buscar tierras, tesoros, fichas, reanimar, recuperar del cementerio, blink, sacrificar, «cuando muere», contadores +1/+1, proliferar, combate adicional, robar el control, copiar hechizos, clonar, enderezar, duplicar, «al entrar», removal, ganar vida, protección, vuela, prisa, arrollar y toque mortal. También acepta sintaxis de Scryfall tal cual (`o:"draw a card" t:instant`).
- Enseña **qué ha entendido** en pastillas (colores, «Hace…», tipo, coste) y las palabras que no ha entendido. La búsqueda de Scryfall se puede ver y editar a mano, o abrir en Scryfall.
- **Afinar con IA** (si tienes la IA): Claude lee la petición y escribe la búsqueda; sale su explicación.
- Hay ejemplos para pulsar y un interruptor «Solo legales en Commander».
- **Favoritas**: en la ficha de cualquier carta (aquí o en cualquier parte de la web), «☆ Favorita» la guarda; salen en la pestaña «★ Favoritas» del buscador. Se guardan con la colección: en este navegador y, si has iniciado sesión, también en la nube (tabla `collections`, sin SQL nuevo), así que te salen en todos tus dispositivos.
- **Añadir a un mazo**: en la ficha, «Añadir a un mazo ▾» lista tus mazos de «Mis mazos» (y el de Analizar si no está guardado) y la añade con un clic. Avisa si ya está o si se sale de los colores del comandante; la versión anterior queda en el historial del mazo.

### Filtraciones

Un apartado de **Explorar** (`#filtraciones`, también en Herramientas, en «Más» del móvil y con el enlace «Todas las filtraciones →» de «Comandantes nuevos» en Construir) con lo que se sabe de las colecciones que aún no han salido (`js/leaks.js`):

- **Cartas**: todas las cartas nuevas (no reimpresiones) de las colecciones que aún no han salido, según Scryfall (que solo publica las previews oficiales, no las filtraciones), agrupadas por el día en que se filtraron (preview), las de hoy arriba. Debajo, **Nuevas en mazos filtrados**: las cartas marcadas como nuevas en las listas filtradas que Scryfall aún no tiene (con la imagen de la filtración si el artículo la trae, y el enlace a su mazo). Se pueden buscar por nombre, tipo o texto, quedarse con una colección y ver «Solo comandantes». Al pulsar una se abre su ficha.
- **Mazos**: primero los **mazos completos filtrados**. Salen de dos sitios: los que se publican enteros en [Card Game Base](https://cardgamebase.com) (los lee `api/filtraciones.js` con la API pública de WordPress de esa web: artículos de los últimos 75 días con una tabla de mazo, sin guías de mejora; caché de 1 hora) y los que añades tú desde Admin (si un mazo está en los dos, gana el tuyo). Las cifras de los de Card Game Base se calculan con Scryfall al verlos. Las cartas nuevas que Scryfall aún no tiene salen con la imagen que trae el artículo (se busca por el nombre de la carta en su texto alternativo o en el nombre del archivo); al pulsarla se abre en grande, porque los artículos no escriben el texto de las cartas. En local con `dev/serve.ps1` no hay `/api/filtraciones`, así que solo salen los de Admin. Pulsa «Ver el mazo» y lo ves entero (`#filtraciones/mazo/<id>`): el comandante, las cifras, todas las cartas por tipo con su imagen, y los botones «Abrir en Analizar» (avisa si vas a perder el mazo que tienes ahí), «Guardar una copia» (en Mis mazos), «Copiar lista» y «Fuente». Si alguna carta aún no está en Scryfall, lo dice. Debajo salen los **mazos de Commander que vienen** (colecciones de tipo Commander de Scryfall que aún no han salido): cada uno abre todas sus cartas reveladas, reimpresiones incluidas, con los comandantes arriba (`#filtraciones/set/<código>`). Scryfall no dice a qué mazo va cada carta, por eso salen juntas.
- **Añadir un mazo filtrado** (solo administradores): en **Admin → Mazos filtrados**, pega la lista (como en Analizar, con el comandante) o el enlace de un mazo público de Archidekt, y si quieres el nombre, la colección, el enlace de la fuente y una nota. Se calculan las cifras y aparece al momento en Filtraciones; «Quitar» lo borra. Están en la tabla `leaked_decks` de Supabase (cualquiera la lee; solo los administradores la cambian). Si no existe, Admin avisa de que falta ejecutar `supabase/schema.sql`. Moxfield no deja leer sus mazos desde otras webs: copia la lista desde Moxfield y pégala.

### Ranking de mazos

Un apartado de **Explorar** (`#ranking`, también en Herramientas y en «Más» del móvil) con la tier list de la comunidad (`js/ranking.js`):

- **Comunidad**: cada mazo en su fila (S, A, B, C o D) según la media de los votos de todos, con su nota y cuántos votos tiene. S vale 5 puntos y D vale 1; la media se redondea (4,5 o más es S; 3,5 o más, A; 2,5 o más, B; 1,5 o más, C). Los mazos sin votos salen aparte. Se ve sin cuenta.
- **Mi ranking** (`#ranking/mio`): arrastras cada mazo a su fila con el ratón o, en el móvil, manteniéndolo pulsado. También puedes tocarlo (o pulsar Intro) y elegir la fila. Se guarda solo. Lo que no clasifiques no cuenta. Hace falta cuenta: un voto por persona y mazo.
- **Agregar mazo**: basta con elegir el comandante (o la pareja). La decklist es opcional: una lista o el enlace de un mazo de Archidekt. Cada comandante sale una sola vez; si lo repites con decklist y no tenía, se le añade. Hace falta cuenta.
- **Ficha**: al pulsar un mazo ves su nota, tu voto y, si la tiene, la decklist, que se puede copiar o abrir en Analizar.
- **Quitar**: los administradores, siempre; quien lo agregó, mientras no lo haya votado nadie más.

Necesita ejecutar `supabase/ranking.sql` en Supabase (después de `schema.sql`); si falta, la pantalla lo dice. Nadie puede leer los votos de otra persona ni quién agregó un mazo: la web solo recibe las medias.

### Mis mazos

Tus mazos guardados, cada uno con el arte del comandante, una franja con sus colores y sus cifras con nombre y siempre en el mismo orden (**Cartas**, **Bracket**, **Nota** y **Precio**), para compararlos de un vistazo; en las tarjetas estrechas, en dos filas de dos. Debajo, la fecha, cuántas cartas te faltan (si tienes colección) y si está en la comunidad.

- **Añadir**: «+ Crear mazo» (te lleva a Paso a paso para elegir comandante), «Pegar lista» (también admite el enlace de un mazo de Archidekt), «Importar archivo» (.txt de Moxfield, Archidekt o ManaBox, varios a la vez, o una copia .json) o guardando desde Analizar / Paso a paso. Si aún no tienes mazos, el aviso trae los botones «Crear mazo» y «Pegar lista».
- **En cada mazo**: **Abrir** y **Editar paso a paso** a la vista; el resto, en el menú **Más**: Compartir enlace, Publicar en la comunidad (o Quitar de la comunidad), Copiar lista, Renombrar, Duplicar, Ver la guía (si la tiene), Historial y Borrar. El menú se cierra al elegir, al pulsar fuera o con Esc.
- **Historial de versiones**: cada vez que guardas un mazo con cambios en la lista, la versión anterior se guarda en su historial (las últimas 20, también en la nube). **Historial**, en el menú «Más» de cada mazo, muestra las versiones con su fecha, qué cartas entraron y salieron en cada una y, si las hay, notas como «Sugerencias de Pablo». Desde cada versión puedes **Comparar con la actual** (abre la pestaña Comparar) o **Restaurarla**; la versión que había pasa al historial, así que también se puede deshacer.
- **Buscar** por nombre o comandante.
- **Exportar copia**: descarga todos tus mazos en un .json.
- **Nube**: entra con GitHub o con tu email y se sincronizan entre dispositivos (ver [Mis mazos y la nube](#mis-mazos-y-la-nube)).
- **Compartir y recibir sugerencias**: «Más» → «Compartir enlace» te da un enlace; tus amigos marcan qué quitarían y qué añadirían, y tú decides qué aplicar (ver [Compartir un mazo](#compartir-un-mazo-y-recibir-sugerencias)).
- Si tienes la colección rellena, cada mazo dice **cuántas cartas te faltan**.
- **Publicar**: lo pone en la **Comunidad** con el nombre de autor que elijas (por defecto, tu usuario de GitHub). Se publica desde «Más» → «Publicar en la comunidad», y «Quitar de la comunidad» lo quita.

#### Comunidad

La segunda pestaña de «Mis mazos» (`#comunidad`): los mazos que ha publicado todo el mundo, con su comandante, colores, precio, bracket, nota, autor y cuántas sugerencias tienen.

- **Buscar** por nombre, comandante o autor.
- **Ver y sugerir**: abre el mazo carta a carta y le marcas qué quitarías y qué añadirías, igual que con un enlace compartido. No hace falta cuenta. Su dueño lo recibe en «Mis mazos» como cualquier otra sugerencia.
- **Guardar una copia**: lo copia a tus mazos para jugarlo o modificarlo.
- De cada mazo solo se ve el nombre, los comandantes, la lista y el autor que eligió su dueño; nunca su email ni su cuenta.

### Comparar

Eliges dos de tus mazos (o el de Analizar) o pegas dos listas, y ves:

- El **porcentaje de cartas en común**.
- Una tabla con cartas, precio, coste medio, nota, bracket, Game Changers, tierras, ramp, robo, removal, barridos y tutores de cada uno, y la diferencia.
- Las dos **curvas de maná** superpuestas.
- Las cartas **solo en A**, **solo en B** y **en los dos** (con las cantidades distintas marcadas), agrupadas por tipo y con lo que valen.

### Colección

Las cartas que tienes físicamente y tu lista de deseos.

- **Añadir** con el buscador, o **importar** una lista «4 Lightning Bolt» o un CSV de ManaBox, Moxfield o Deckbox (sumando a lo que tienes o reemplazando las cantidades).
- Cantidad con − y +, filtro, orden por nombre, precio o recientes, y valor total.
- **Lista de deseos**: lo que buscas, con lo que cuesta en total, «Ya la tengo» y «Copiar lista de la compra».
- **Arte de cada carta** (para los ludópatas): el botón «🎨 Arte» de cada fila, o el de la ficha de cualquier carta, enseña todas sus ediciones en papel (Scryfall, `unique=prints`) y eliges la que tienes, y si es foil (✦). Se guarda en la colección (campo `p: { s, n, f }` de cada carta, en la misma tabla `collections`, sin SQL nuevo) y la fila enseña la edición y su precio (el foil, si lo es). Si la carta está en el mazo de Analizar, también se guarda ahí: va en su lista como «1 Sol Ring (CMM) 400 *F*», así que viaja con Mis mazos y la nube, sale en «Copiar lista» con el formato Moxfield / MTG Arena y, si el mazo está guardado y sin otros cambios, se guarda solo sin crear una versión en el historial. Las cartas enseñan tu arte en todas partes (el del mazo si está en él; si no, el de tu colección). Al importar listas con edición o CSV de ManaBox y Moxfield (columnas de set y número), se respeta la que traen. Una carta tiene un solo arte aunque tengas varias copias.
- Descargar la colección en .txt (con la edición de cada carta, si la has elegido).
- Se guarda en el navegador y, si entras con tu cuenta, en la nube (necesita la tabla `collections` de `supabase/schema.sql`).

### Instalar como app en el móvil

Forja EDH se puede instalar como una app más, con su icono y a pantalla completa (sin la barra del navegador):

- **Android (Chrome)** y **ordenador (Chrome o Edge)**: aparece el botón **Instalar app** (o la opción «Instalar» / «Añadir a pantalla de inicio» del menú del navegador).
- **iPhone / iPad**: abre la web en **Safari**, pulsa **Compartir** (el cuadrado con la flecha) y elige **Añadir a pantalla de inicio**. El botón **Instalar app** de arriba lo explica.

Al mantener pulsado el icono hay accesos directos a Paso a paso, Mis mazos y Probar mano. La app siempre carga la versión más reciente de la web; si no hay conexión, abre la última que se guardó (para buscar cartas sí hace falta internet). En pantallas pequeñas la cabecera es más compacta, las pestañas se deslizan y la mano de Probar mano y las sugerencias de Paso a paso caben mejor.

Por dentro: `manifest.json` (nombre, colores, iconos de `icons/`) y `sw.js` (service worker con estrategia «red primero»).

### Apoyar la web (Bizum y PayPal)

El botón **☕ Apoyar** de Cuenta y ajustes abre una ventana con dos formas de ayudar: el número de **Bizum** con un botón para copiarlo (se envía desde la app del banco) y un enlace a **PayPal.me**, donde quien quiera elige la cantidad y paga con su cuenta o con tarjeta. Los dos datos están en `js/config.js` (`BIZUM` y `PAYPAL`): si dejas uno vacío, desaparece esa opción, y si dejas los dos, desaparece el botón. Ojo: son públicos, los ve cualquiera que abra la web.

### Sugerencias

El botón **Sugerencias y fallos** en Cuenta y ajustes abre un formulario para mandar ideas o avisar de fallos: eliges si es una idea, algo que no funciona u otra cosa, lo escribes y, si quieres, pones tu nombre. No hace falta cuenta. Si has entrado con tu cuenta en «Mis mazos», debajo ves las que has enviado, si ya se han leído y la respuesta.

El cuarto tipo, **Comandante del día**, sirve para proponer uno: se elige el comandante (con autocompletado de Scryfall) y se escribe por qué. También se llega desde «¿Tienes uno para otro día? Propónlo», en la tarjeta del comandante del día de Inicio. Se guarda como una idea con la página `comandante-del-dia` (así no hace falta cambiar la tabla) y el texto «Comandante del día: … / Por qué: …»; en Admin y en «Tus sugerencias» sale con la etiqueta «Comandante del día».

Los administradores las ven en la pantalla **Admin**, arriba del todo: nuevas, pendientes o todas; les cambian el estado (Enviada, Leída, ¡Hecha!, Descartada), las responden o las borran. Se guardan en la tabla `feedback` de Supabase: quien envía no puede leer las de los demás.

Para activarlo hay que ejecutar en Supabase la parte de `supabase/schema.sql` que empieza por «Sugerencias para la web» (o el archivo entero, que se puede ejecutar varias veces).

### Novedades

El botón **Novedades** abre la lista de lo último que se ha añadido a la web, agrupado por fecha y con un enlace para ir a probar cada cosa. El botón muestra cuántas novedades no has visto todavía (se recuerda en tu navegador). Se puede enlazar directamente: https://forjaedh.com/#novedades

Para añadir una novedad, se pone **arriba** en `js/changelog.js` con el siguiente número de `id`, la fecha, un título, un texto corto pensado para quien visita la web y la pestaña donde está (`ir`).

### Probar mano

- Roba 7 cartas con las imágenes reales y haz mulligan con la regla de Commander (el primero es gratis; luego eliges qué cartas van al fondo).
- **Juega los primeros turnos** en solitario: cada turno robas (puedes elegir si se roba en el turno 1, como en multijugador), bajas una tierra y lanzas hechizos si te llega el maná. El maná lo dan las tierras y las piedras o criaturas de maná (las criaturas, a partir del turno siguiente). Los hechizos de ramp que buscan tierras las ponen solas en el campo, y el comandante se lanza desde la zona de mando con su impuesto. Hay un registro de todo lo que pasa.
- **Simular partidas**: tu mazo juega solo 1.000 o 10.000 partidas contra un rival que no hace nada (de 40, 30 o 20 vidas), en segundo plano (un Web Worker) y con barra de progreso. Cada partida: mulligan si la mano tiene menos de 2 o más de 5 tierras (hasta dos, poniendo al fondo las tierras de más o lo más caro); cada turno roba, baja tierra (mejor una que entre enderezada) y lanza lo mejor que pueda pagar: rampa primero, el comandante con su impuesto, las amenazas, el robo y el daño directo; y ataca con todo. Gana al dejar al rival sin vidas, con 21 de daño de comandante o con 10 de veneno. Te dice:
  - **En qué turno ganas**: la media, la mediana, el turno de tus partidas más rápidas (el 10 %), el porcentaje que gana antes del turno 6, 8 y 10, y una gráfica con el reparto.
  - **Cómo ganas**: combate, daño de comandante, veneno o daño directo.
  - **Cómo arranca**: mulligans, dos mulligans, corto de tierras (≤2 en el turno 4), inundado (≥10 tierras vistas en el turno 8), turno medio del comandante y si sale en el turno 4 o antes; y, turno a turno, tierras, maná, si llevas una tierra por turno y si el comandante ya está en juego.
  - **Qué cartas te hacen ganar**: qué parte del daño hasta ganar hace cada carta.
  - Es una **aproximación** (`js/sim.js`): de cada carta usa su coste, si es tierra (y si entra girada), el maná que da, la rampa que busca tierras, la fuerza de las criaturas con prisa, doble daño e infectar, lo que roba, el daño directo a los rivales y las fichas que crea (de un permanente, solo lo que hace al entrar). El resto del texto (disparos, mejoras, costes reducidos…) no cuenta, las criaturas de maná no atacan y los dioses cuentan como criaturas. Sirve para comparar versiones de tu mazo, no para predecir una partida real.
- **Contra rivales**: añade de 1 a 3 rivales en «Rivales» (se recuerdan). Cada uno puede ser **uno de Mis mazos**, el **mazo medio de EDHREC** del comandante que escribas, o **aleatorio** (el mazo medio de un comandante popular, sorteado en cada simulación; los de EDHREC pasan por `/api/edhrec?c=…&medio=1`). Jugáis todos contra todos, sorteando quién empieza, y gana el último que queda (a 0 vidas, con 10 de veneno o con 21 de daño de un mismo comandante). Si tras 25 rondas quedan varios, es un empate. Te dice:
  - **Tu mazo**: qué porcentaje gana (y si es más o menos de lo que le tocaría con todos iguales), en qué ronda gana, tu puesto medio y los empates.
  - **Cada mazo**: cuánto gana, en qué ronda, su puesto medio, cuántas veces cae y en qué ronda, cómo gana sobre todo y cuánto gana cuando empieza.
  - **Quién elimina a quién** y **cuánto dura la partida**.
  - Además de lo del modo en solitario, cada mazo ataca a quien más daño puede meter (el que tiene menos con qué bloquear, con prioridad a quien puede eliminar y algo más al que más amenaza); cada criatura ataca si no va a morir contra el mejor bloqueador de ese rival, si es evasiva o si no hay quien la bloquee. El que defiende bloquea donde le sale bien y se sacrifica criaturas solo si el golpe sería letal. Cuentan vuela, alcance, amenaza, arrollar, toque mortal, vínculo vital, vigilancia, indestructible y doble daño. La eliminación quita la mayor amenaza enemiga (más el comandante), los barridos se lanzan si los rivales tienen mucha más fuerza en la mesa y el daño directo va al rival con menos vidas (o a todos, si la carta lo dice). Los comandantes que mueren vuelven a la zona de mando. No se simulan los contrarrestos, los disparos ni la política de mesa.
- **Combos**: antes de simular se buscan en Commander Spellbook (`/api/combos`, como en «Combos» del análisis) los combos de cada mazo que ganan la partida (los que producen «win the game», «lose the game» o daño, pérdida de vidas o molienda infinitos; los de maná infinito solos no cuentan). En la partida, en cuanto un mazo tiene todas las piezas en juego o en la mano y maná para bajar las que le faltan, gana (en solitario) o elimina a todos (contra rivales); nadie lo contrarresta. Los tutores buscan la pieza que falta del combo más cercano, y las piezas se juegan antes que el resto. El resultado dice qué parte de las victorias es por combo y, de cada combo, en qué porcentaje de partidas gana con él. Si Commander Spellbook no responde, se simula sin combos y se avisa.

### Contador de vidas (para jugar en persona)

Página aparte, `vidas.html`, pensada para el móvil en el centro de la mesa. Se abre desde «Más» (o la fila de pestañas en el móvil) y desde el icono de la app instalada (mantenlo pulsado).

- **Preparar**: de 2 a 6 jugadores, 20, 30 o 40 vidas, nombre y color de cada uno, y si quieres su **comandante** (buscándolo o eligiendo uno de tus mazos de «Mis mazos»): su arte sale de fondo en el panel. Si juega con **dos comandantes** (partner, fondo…), marca «Dos comandantes»; al elegir un mazo con dos se marca solo.
- **Forma de la mesa**: para cada número de jugadores hay tres formas de sentarse, con un dibujo del móvil y una flecha hacia cada asiento. Con 2: enfrente, a los dos lados o juntos; con 3: uno enfrente y dos a los lados, dos a los lados y uno abajo, o dos enfrente de uno; con 4: dos a cada lado, uno en cada lado de la mesa o dos enfrente de dos; con 5 y 6, variantes parecidas (con cabeceras o tres enfrente de tres). Se recuerda la elegida para cada número de jugadores. Las formas que en tu pantalla dejan algún panel muy estrecho (p. ej. tres enfrente de tres en un móvil) llevan el aviso «Pequeño en esta pantalla».
- **Todo a la vista**: el número de vidas y el nombre van en el hueco libre de cada panel, sin taparse con el mapa, el veneno ni el asa: entre el veneno y el mapa, entre el asa y ellos, o arriba apartándose del asa, lo que deje el número más grande. Si el botón central tapara el asa de un panel, el asa pasa a la otra esquina; si tapara un número, un nombre, el mapa o el veneno, el botón busca el punto libre más cercano al centro por las rayas entre paneles (también en el iPhone desde Safari, donde la pantalla es más baja por las barras del navegador). El asa y los botones de veneno e impuesto miden al menos 32 px, y los nombres, 12 px.
- **Mesa**: cada panel está **girado hacia su jugador** según esa forma. Para **cambiar a alguien de sitio**, mantén pulsada el **asa de seis puntos** (⠿) de su panel y suéltala sobre otro: esos dos jugadores se cambian de sitio con sus vidas y contadores. Toca la **mitad de arriba** de tu panel para **sumar** y la de **abajo** para **restar**; si **mantienes pulsado**, va **de 10 en 10**. Un número al lado enseña el cambio acumulado (−3, +10…).
- **Mapa de la mesa (daño de comandante), abajo a la derecha de cada panel**: la mesa en pequeño, con la misma forma que la pantalla. Cada casilla es un asiento y enseña, con el color de ese jugador, el daño de comandante que te ha hecho; la tuya dice «Tú». Si ese rival juega con dos comandantes, su casilla se parte en dos, una por comandante, porque los 21 de daño cuentan por separado para cada uno. Si las casillas quedan demasiado pequeñas para el dedo (en los paneles de lado, con muchos jugadores o con partners), el mapa pequeño solo se mira: al tocarlo se abre en grande dentro del panel («¿De quién es el daño?»), eliges la casilla y se cierra; tocando fuera también se cierra.
- **Veneno e impuesto de comandante, abajo a la izquierda**: dos casillas con el veneno (☠) y el impuesto (+2 por cada vez que lanzas el comandante).
- **Para cambiarlos**, toca su casilla: el panel pasa a llevar ese contador (con el borde de su color) y los botones grandes lo suman o restan. El daño de comandante va de 1 en 1 o, manteniendo pulsado, de 10 en 10, y también resta vidas; el veneno y el impuesto van siempre de 1 en 1. Toca «Tú» o la misma casilla para volver a las vidas (vuelve solo a los 10 segundos sin tocarlo).
- Quien llega a 0 vidas, 10 de veneno o 21 de daño de un mismo comandante sale como **Eliminado**; esas cifras se ven en rojo. Si quitas jugadores a mitad de partida, el daño que habían hecho deja de contar.
- **Deshacer**: en el botón central, «↶ Deshacer» devuelve el último cambio y debajo se ven los últimos cambios («Jugador 3: vidas 40 → 37»; el de arriba es el que se deshace). Los toques seguidos al mismo contador del mismo jugador cuentan como un solo cambio, así que si alguien toca un panel sin querer, un «Deshacer» lo arregla. También se puede deshacer «Reiniciar vidas». Se guardan los 60 últimos cambios, también si recargas.
- **Botón central**: **¿Quién empieza?** (los paneles se iluminan hasta pararse en uno), **dados** de 6 y de 20, **moneda**, deshacer, reiniciar vidas y cambiar jugadores.
- La **pantalla no se apaga** mientras juegas (donde el navegador lo permite), todo se **guarda** (si recargas o cierras, sigues donde estabas) y **funciona sin conexión** (el service worker guarda la página desde la primera visita).

### Jugar online

El botón **Jugar** (arriba) abre una página aparte, `jugar.html`, para jugar partidas de Commander con amigos, cada uno desde su casa. Funciona como una mesa de verdad: **no aplica las reglas**, cada uno mueve sus cartas y los demás lo ven al momento.

1. **Elige tu mazo** (de «Mis mazos» o pegando una lista) y escribe tu nombre.
2. **Crea una sala** (2 a 4 jugadores, pública o privada) o **únete**: a una de la lista de salas abiertas, con su código de 6 letras o con el enlace que te pasen (`jugar.html#sala=CÓDIGO`). Quien llega cuando la partida ya ha empezado, mira, y si queda sitio puede pulsar **Pedir entrar** y elegir su mazo: al anfitrión le sale la solicitud («Dejarle entrar» o «Rechazar») y, si acepta, el nuevo jugador roba su mano inicial (con mulligan) y juega después del último de la ronda.
3. El anfitrión (quien creó la sala) elige las vidas y pulsa **Empezar**: se sortea el orden y cada uno roba 7 con **mulligan** de Commander (el primero gratis; luego eliges qué cartas van al fondo).

En la mesa:
- **Arrastra** las cartas entre la mano, el campo, el cementerio, el exilio, la biblioteca y la zona de mando. Doble clic en una carta de la mano (o en tu comandante) la juega.
- **Clic** en un permanente lo gira o lo endereza. **Clic derecho** (pulsación larga en el móvil): contadores, boca abajo, copiar como ficha, mandar a otra zona…
- **Biblioteca**: clic para robar; clic derecho (pulsación larga en el móvil) para robar varias, barajar, buscar, **adivinar X**, **escrutar X**, mirar las X de arriba, moler, revelar, exiliar la de arriba o **manifestar** (la de arriba al campo boca abajo, como una 2/2). Con **«Jugar con la de arriba revelada»** (para Future Sight, Courser of Kruphix…) la carta de arriba se ve boca arriba, con marco dorado y la marca «👁 Revelada», para ti y para todos, y cambia sola al robar o barajar; puedes arrastrarla al campo o usar «Jugar la de arriba». Junto al nombre del jugador sale un 👁. Sigue así (también al pasar turno o recargar) hasta que pulses **«Cancelar»** sobre la biblioteca o en su menú. **Mirar las X de arriba** te deja ordenarlas con las flechas (la primera queda arriba del todo) y elegir a dónde va cada una: encima, debajo, cementerio, exilio o mano; se aplica todo junto al pulsar «Hecho» (sirve para adivinar, vigilar y similares). Al ver la biblioteca, el cementerio o el exilio puedes **filtrar** por nombre o tipo (en inglés o con palabras como «criatura», «tierra», «instantáneo»).
- **Enseñar cartas**: clic derecho en una carta de tu mano → «Enseñar a los demás» o «Enseñar toda la mano»; «Revelar la de arriba» en la biblioteca. A los demás les sale un aviso con las imágenes, y en el registro quedan en miniatura (al pasar el ratón se ven en grande).
- **Fuerza y resistencia en la carta**: cada criatura del campo muestra su fuerza y resistencia abajo a la derecha (verde si está por encima de lo impreso, rojo si está por debajo). En las tuyas, **clic** en el cuadro de la fuerza o de la resistencia suma 1 y **clic derecho** resta 1; es aparte de los contadores +1/+1 (que siguen con `+`/`−`). El contador (+1/+1 o lealtad) sale arriba a la derecha.
- **Ventana de fuerza/resistencia** (tecla `H` o clic derecho → «Fuerza/resistencia…», solo criaturas): el total en grande y, debajo, la impresa, los **contadores +1/+1**, **otras bonificaciones** (equipos, auras…) y **hasta el final del turno**, cada una con − y +. Lo de «hasta el final del turno» se va solo al pasar el turno (los demás lo ven también). «Restablecer todo» la deja como impresa.
- **Equipos y auras**: clic derecho en un equipo o un aura del campo → «Equipar a…» / «Anexar a…» y eliges una criatura tuya, o arrástralo y suéltalo encima de ella.
  - La carta va detrás de la criatura, asomando por debajo, y la criatura lleva una marca ⛓.
  - La web lee el texto de la carta («Equipped creature gets +3/+0 and has trample and lifelink») y le suma la fuerza/resistencia y las habilidades (vuela, arrollar, vínculo vital, toque mortal, prisa, antimaleficio…). Las habilidades salen en azul junto a las de los contadores. Cuentan en el combate y los demás lo ven.
  - En la ventana de fuerza/resistencia se ve cada equipo o aura con su texto, lo que da y «Quitar». Si el bono depende de la partida («+1/+1 for each…»), no se suma solo: te avisa para que lo pongas en «Otras bonificaciones».
  - Para quitarlo: «Desequipar de…» / «Quitar de…», «Quitar» en la ventana o arrastrarlo fuera de la criatura. Sus efectos se van con él.
  - Si la criatura sale del campo, sus equipos se quedan en el campo sueltos y sus auras van al cementerio.
  - De momento solo a tus criaturas, no a las de otro jugador.
- **Pasar una carta a otro jugador** (darle el control): clic derecho (pulsación larga en el móvil) en una carta de tu campo → «Darle el control a…» y eliges a quién. En el PC también puedes arrastrarla a su panel, y en el móvil, a su fila en la lista de jugadores.
  - Entra en su campo tal como estaba: girada, con sus contadores, etiquetas y cambios de fuerza/resistencia. Lleva la marca «de Nombre» (y «tuya» en su campo, para ti).
  - Sigue siendo tuya: si sale de su campo, vuelve a **tu** mano, cementerio, exilio o biblioteca, y tu comandante a tu zona de mando. Quien la tiene puede «Devolvérsela a…» directamente.
  - Lo que llevaba anexado se queda en tu campo, suelto.
  - Si el otro jugador está desconectado, la carta se le manda cuando vuelve (se reenvía hasta que llega). Pasar una carta no se puede deshacer.
- **Etiquetas** (clic derecho → «Añadir etiqueta…»): hasta 4 por carta del campo, de 20 letras y con color (blanco, azul, negro, rojo, verde, gris o amarillo), para apuntar cosas como «X=3» u «Objetivo». Salen sobre la carta y las ven todos; con la × se quitan.
- **La pila** (clic derecho en una carta del campo → «Poner una habilidad en la pila»): sale un panel arriba a la derecha con las habilidades de todos, la última arriba. Quien puso la de arriba la **resuelve**; cada uno puede quitar las suyas con la ×. Queda en el registro.
- **Monarca, iniciativa y contadores** (☰ → «Monarca, iniciativa y contadores»): «Tomar» te hace monarca o te da la iniciativa (se la quita a quien la tuviera); y contadores de **experiencia**, **energía**, **radiación** y **velocidad**. Salen junto al nombre de cada jugador (♛, ⚑, ⚡2…).
- **Contadores de habilidad**: clic derecho → «Contadores de habilidad…» (o el botón de la ventana de fuerza/resistencia) para ponerle o quitarle contadores de vuela, dañar primero, doble daño, toque mortal, vínculo vital, arrollar, vigilancia, amenaza, alcance, indestructible, antimaleficio, prisa o infectar. Salen en la carta como etiquetas (AR, TM, VV…). Los cambios de fuerza/resistencia y estas habilidades cuentan en el combate y los ven los demás; al salir del campo, la carta los pierde.
- **Deshacer**: «↶ Deshacer» arriba (o `Ctrl+Z`) vuelve atrás tu última acción en tu mesa, hasta 30 seguidas; queda en el registro («deshace: juega Sol Ring»). No se puede deshacer más allá de barajar, buscar o mirar la biblioteca, del mulligan ni del resultado de un combate.
- **Combate** (una ayuda, no un juez):
  - **Atacar**: en tu turno, ratón sobre una criatura y tecla `K` (o clic derecho → «Atacar…»), y eliges a quién: un jugador o uno de sus planeswalkers (o batallas). El botón **⚔ Atacar** ataca con todas tus criaturas enderezadas. Atacar gira la criatura, salvo con vigilancia; `K` otra vez la quita del ataque.
  - **Bloquear**: el atacado pone el ratón sobre una criatura suya enderezada y pulsa `K` (o clic derecho → «Bloquear…») y elige a qué atacante bloquea. Avisa si el atacante vuela o tiene amenaza. Al terminar, «Bloqueos listos» (o «No bloqueo»).
  - **El daño, en directo**: el aviso de combate enseña a todos «Si se resuelve ahora»: cuánto pierde cada jugador y con cuántas vidas se queda, si es letal, cuánto pasa de cada atacante (con arrollar, por ejemplo) y qué criaturas mueren. Cambia con cada bloqueo. El menú de bloquear dice, en cada opción, cuánto recibirías en total y qué moriría.
  - **Resolver daño**: lo puede proponer el atacante o un jugador atacado (al proponerlo, sus bloqueos se dan por hechos). Ve una ventana con cada atacante y sus bloqueadores y el resultado: vidas perdidas, daño de comandante (si ataca el comandante), veneno (infectar), lealtad de los planeswalkers, vida ganada por vínculo vital y qué criaturas mueren. Tiene en cuenta arrollar, vínculo vital, toque mortal, dañar primero, doble daño, infectar e indestructible. La fuerza y la resistencia se pueden corregir (equipos, auras, efectos) y se puede desmarcar una criatura que no deba morir. Con «Proponer daño», a los demás jugadores del combate les sale una ventana con el resultado para **aceptarlo** o no; se aplica en todas las mesas cuando han aceptado todos. Si alguien no lo acepta, o si cambia un bloqueo o una criatura antes de aceptarlo, hay que volver a proponerlo. A quien se desconecta un momento se le espera; «Retirar propuesta» la quita.
  - Fuerza, resistencia y habilidades salen de Scryfall; los contadores de una criatura cuentan como +1/+1 y los de un planeswalker como su lealtad (los planeswalkers entran con su lealtad inicial). Al pasar el turno, el combate se olvida.
- **Señalar**: clic derecho en una carta del campo (tuya o de otro jugador) → «Señalar», o ratón encima y tecla `S`; clic derecho en el panel de un jugador → «Señalar a…». Brilla 5 segundos en la pantalla de todos y queda en el registro. Sirve para decir a quién atacas o qué carta es el objetivo.
- **Cartas de dos caras**: en el campo, clic derecho → **Transformar** (o tecla `T`) para darles la vuelta; los demás ven la cara nueva. Al salir del campo vuelven a su cara de delante.
- **Comandante**: si va al cementerio o al exilio vuelve solo a la zona de mando, y cada vez que lo lanzas desde ahí suma el impuesto (+2).
- **Vidas, veneno y daño de comandante** de cada rival (suma 21 y se marca en rojo). **Fichas** (busca cualquier ficha de Magic por su nombre en inglés) y **dados** (d6, d20 y moneda).
- **Pasar turno** (botón o tecla `Espacio`): al empezar tu turno se enderezan tus permanentes; robar lo haces tú (clic en la biblioteca o tecla `R`), como en la mesa. Cuando te llega el turno **suena un aviso** (y vibra, en los móviles que lo permiten); se quita en ☰ → «Sonido de tu turno» y se recuerda. Los navegadores solo dejan sonar si antes has tocado la página, y en el iPhone puede no oírse en silencio o con la web en segundo plano.
- **Perder y ganar**: pierdes al llegar a 0 vidas, a 10 contadores de veneno o a 21 de daño del comandante de un mismo rival. Te sale «Has perdido» (puedes seguir mirando), los demás te ven como eliminado y tus turnos se saltan. Cuando solo queda uno, a todos les sale quién ha ganado. Si fue un error al contar, «Ha sido un error: volver» te devuelve a la partida. Con **Rendirse** te retiras cuando quieras (cuenta como perder).
- **Si alguien se desconecta**: en su panel, el anfitrión puede **saltar su turno** (si se fue en su turno) o **darlo por eliminado**, para que la partida no se quede parada. Si vuelve a entrar, ve que lo dieron por eliminado y puede reincorporarse con «Ha sido un error: volver».
- **Mulligan**: al empezar, tu mano inicial a pantalla completa con **Me la quedo** y **Mulligan** (el primero es gratis; después eliges qué cartas van al fondo). Arriba se ve cómo va cada rival («decidiendo», «mulligan 1», «se la quedó»). Si te la quedas antes que los demás, sale «Mano aceptada · Esperando a los demás jugadores» hasta que todos estén listos, o hasta que pulses «Ver la mesa mientras tanto». Solo al empezar la partida: quien entra a mitad no detiene a nadie.
- **Tu mano en grande**: el botón **MANO n** la abre a pantalla completa. Arriba, filtros con cuántas hay de cada (Todas, Tierras, Criaturas, Hechizos, Otras) y cómo agruparlas: por **Tipo** o por **Valor de maná** (se recuerda). Toca una carta y sale en grande a la izquierda con sus acciones (Al campo, boca abajo, al cementerio, enseñarla…); doble toque, al campo. `Esc` o × la cierran.
- **Registro y chat**: pestañas **Todo**, **Registro** (solo lo que pasa en la mesa) y **Chat** (solo los mensajes), con la hora de cada entrada.
- **Un panel por jugador**: con dos, uno encima del otro; con tres o cuatro, en cuadrantes (tú abajo). Cada panel tiene de fondo el arte de su comandante, sus **vidas** arriba a la izquierda, su nombre arriba en el centro, su **mano** abajo a la izquierda (la de los rivales, en dorsos de carta) y sus zonas abajo a la derecha: **BIB**, **CEM** y **EXILIO** con la última carta a la vista y **CMD** con el comandante. El panel de quien tiene el turno se marca en dorado. En el tuyo, la flecha junto a las vidas despliega el veneno y el daño de comandante.
- **La barra de arriba** es una sola fila: el turno, **⚔ Atacar**, **↶** (deshacer), **Pasar turno** y **☰**. El menú ☰ abre un panel a la derecha con Enderezar todo, **Ordenar mi campo**, Dados y moneda, Crear una ficha, Registro y chat, Atajos de teclado, el **fondo de tu panel**, Rendirse y Salir. Se cierra al elegir algo, al tocar fuera o con `Esc`. Los paneles van pegados, sin márgenes, para que cada campo sea lo más grande posible.
- **Campo en filas**: cada carta que juegas va al primer hueco libre de su fila: criaturas arriba (a la derecha de tus vidas), el resto en medio y las tierras abajo. **Ordenar mi campo** (o tecla `O`) recoloca todas tus cartas así, con las tierras iguales juntas; se puede deshacer.
- **Fondo de tu panel**: el arte de tu comandante (por defecto) o un tapete: Bosque, Mar, Lava, Noche, Arena o Liso. Se recuerda en tu navegador y los demás ven el que elijas.
- **En el móvil, en horizontal** (pantallas de hasta 520 px de alto): la mesa del móvil.
  - En vertical, un móvil enseña solo el aviso «Gira el móvil».
  - El tapete ocupa toda la pantalla y los botones flotan encima. Arriba: ☰, el turno, ⚔ Atacar, **tus vidas** (− / + y la flecha del veneno y el daño de comandante) y **Pasar turno**.
  - A la izquierda, la **lista de jugadores**: color, nombre, vidas, veneno y un punto en el de quien juega. Toca uno para ver su campo en grande y a ti para volver; ««» la pliega. Al empezar tu turno vuelves solo a tu campo.
  - Abajo: el botón **MANO n** a la izquierda (abre tu mano a pantalla completa), la mano asomando por el borde y tus zonas a la derecha (BIB, CEM, EXILIO, CMD).
  - **Toca** una carta del campo (tuya o de otro) y se ve en grande a la derecha; el siguiente toque la quita. **Mantenla pulsada** y se abre en grande con sus acciones en una lista (Girar, contadores, boca abajo…). Para girar una tierra: pulsación larga → «Girar».
  - El menú ☰ sale por la izquierda, con **Deshacer** y **Chat y registro** arriba en grande. El registro se abre a pantalla completa con su ×.
- **En el móvil, en vertical** (o una ventana estrecha del ordenador):
  - Tu campo ocupa toda la pantalla. Los rivales van en fichas pequeñas arriba a la derecha, con el arte de su comandante en un círculo, sus vidas y su nombre; la del que juega brilla en dorado.
  - Toca una ficha y su campo se pone en grande; el tuyo pasa a ficha. Toca la tuya para volver. Cuando empieza tu turno vuelves solo a tu campo.
  - Tu mano es una fila de cartas a todo el ancho, sin abanico. Encima, BIB, CEM, EXILIO y CMD son botones.
  - Toca una carta de tu mano y se abre en grande, para leerla, con botones grandes: «Al campo», al cementerio, al exilio, enseñarla… También puedes seguir arrastrándola.
  - Mantén pulsada una carta del campo (tuya o de otro) para verla en grande con sus acciones. En las tuyas están girar, +1/−1 contador, «Fuerza/resistencia…», contadores de habilidad (arrollar, toque mortal…), etiquetas, ponerla en la pila, boca abajo, señalar, copiar y mandarla a otra zona. Un toque corto la gira, como siempre.
  - En el cuadro de fuerza o resistencia de una criatura tuya, un toque suma 1 y una pulsación larga resta 1 (en el PC, clic y clic derecho).
  - La pulsación larga la detecta la propia web, porque Safari del iPhone no la convierte en «clic derecho».
  - El campo de un rival en grande enseña su mano como un contador (✋) y sus zonas como botones.
- **Atajos de teclado** (☰ → «Atajos de teclado» o tecla `?`). Con el ratón encima de una carta tuya: `G` girar/enderezar, `C` copiarla (crea una ficha igual), `J` jugarla, `M` a la mano, `Supr` al cementerio, `X` al exilio, `A`/`Z` encima/debajo de la biblioteca, `N` boca abajo, `T` transformar, `S` señalar (también las cartas de los demás), `K` atacar o bloquear, `H` la ventana de fuerza/resistencia, `+`/`−` contadores. En cualquier sitio: `Ctrl+Z` deshacer, `R` robar, `B` barajar, `V` buscar en la biblioteca, `E` enderezar todo, `Espacio` o `P` pasar turno, `F` crear ficha, `D` dado, `L` registro. El menú del clic derecho también enseña la tecla de cada opción.
- A la derecha, el **registro** de todo lo que hace cada uno y el **chat**. Pasa el ratón por una carta para verla en grande.
- Si recargas o se te cierra la página, vuelve a entrar en la sala (mismo enlace) y recuperas tu mesa. Quien entra a mitad de partida (o se reconecta) recibe del anfitrión lo último del registro y del chat. Las mesas guardadas en el navegador se borran solas a la semana.

Cómo funciona por dentro: usa **Supabase Realtime** (el mismo proyecto de Supabase de «Mis mazos»; no hace falta crear tablas ni ejecutar SQL). Cada navegador manda a los demás solo lo público de su mesa; tu mano y tu biblioteca nunca salen de tu navegador (los demás solo ven cuántas cartas tienes). No hace falta cuenta para jugar.

---

## Usarla: web publicada o en local

| | Web publicada | En local |
|---|---|---|
| Dirección | https://forjaedh.com | http://localhost:8080 |
| Hay que instalar algo | No | No (Windows y la app de Claude) |
| IA | Desactivada (o con clave de API) | Sí, con tu cuenta de Claude |
| Mis mazos y colección en la nube | Sí | Sí |
| Combos | Sí (`api/combos.js`) | Sí (`serve.ps1`) |
| Todo lo demás | Sí | Sí |

### En local (con la IA de tu cuenta de Claude)

En Windows, sin instalar nada más. La IA usa Claude Code (el `claude.exe` que trae la app de escritorio de Claude) con tu suscripción, así que no hace falta clave de API.

1. Clona el repositorio (o descárgalo) y abre PowerShell en su carpeta.
2. Solo la primera vez, inicia sesión en Claude (se abre el navegador):

   ```bash
   powershell -ExecutionPolicy Bypass -File dev\serve.ps1 -Login
   ```

3. Arranca la web (se abre sola en http://localhost:8080):

   ```bash
   powershell -ExecutionPolicy Bypass -File dev\serve.ps1
   ```

   Deja esa ventana abierta mientras la uses y ciérrala con **Ctrl+C**.

Opciones de `serve.ps1`:

- `-Port 8090`: otro puerto.
- `-NoBrowser`: no abrir el navegador.
- `-ClaudePath "ruta\claude.exe"`: si no encuentra Claude Code solo.

No abras `index.html` con doble clic: el navegador bloquea los módulos JavaScript fuera de un servidor.

### Test de humo

En cada pull request (y en cada cambio en `main`), GitHub Actions abre `index.html`, `jugar.html` y `vidas.html` en un Chrome sin pantalla (`.github/workflows/humo.yml`). La comprobación **«Las páginas cargan sin errores»** falla si alguna página no arranca: un import que el navegador no sabe resolver (como `import … from "@vercel/analytics"`, que tumbó la web), un error de sintaxis o una excepción al cargar. Si sale en rojo en un PR, **no lo fusiones**: el registro dice qué página y qué error.

No prueba funciones, solo que la web no está rota. Para pasarlo en tu ordenador (necesita Node):

```bash
cd tests/humo
npm install
npx playwright install chromium
node humo.mjs
```

Para probar Mi taller con un servidor local ya iniciado, ejecuta también `node taller.mjs http://127.0.0.1:8123/` desde esa carpeta. Ajusta el puerto al de tu servidor. Usa un navegador aislado, dos cartas de prueba sin ilustración y respuestas locales. Comprueba el regreso al mazo y al borrador, los menús, el teclado y el ancho de las vistas a 390, 820 y 1366 px en ambos temas.

Para probar el ranking (sin cuentas ni llamadas externas), ejecuta `node ranking.mjs` desde esa carpeta.

La carpeta `tests/` no se publica (`.vercelignore`).

---

## La IA

| Dónde | Cómo funciona | Coste |
|---|---|---|
| Local (`serve.ps1`) | `claude.exe` con tu cuenta de Claude | Incluido en tu suscripción |
| Vercel sin `ANTHROPIC_API_KEY` | Desactivada; los botones de IA avisan | 0 € |
| Vercel con `ANTHROPIC_API_KEY` y `ALLOWED_EMAILS` | API de Claude (`api/claude.js`), solo para tu cuenta | Lo que gastes en la API (con límite) |

La web publicada **no puede usar la IA de tu ordenador**, y es a propósito: el servidor local solo acepta peticiones de su propia página, para que ninguna otra web que visites pueda gastar tu cuenta de Claude.

### Activar la IA en Vercel (opcional, de pago)

La IA publicada es **privada**: solo responde a las cuentas que pongas en `ALLOWED_EMAILS`. La web manda la sesión de «Mis mazos» (GitHub o email) y la función comprueba con Supabase que eres tú. Sin sesión, o con otra cuenta, no gasta nada.

1. **Clave y saldo** en https://console.anthropic.com (es independiente de tu suscripción de Claude):
   - **Billing**: compra saldo (el mínimo es 5 $, más IVA). Deja **desactivada la recarga automática**, así nunca se gasta más de lo que cargues.
   - **Limits**: pon un **límite de gasto mensual** (por ejemplo, 5 $).
   - **API Keys → Create Key**: crea una clave y cópiala (solo se ve una vez).
2. En Vercel → tu proyecto → **Settings → Environment Variables** añade:
   - `ANTHROPIC_API_KEY`: la clave.
   - `ALLOWED_EMAILS`: el email con el que entras en «Mis mazos» (lo pone en la caja: «Sesión iniciada como…»). Si hay varios, sepáralos con comas.
   - `CLAUDE_MODEL` (opcional): por defecto `claude-haiku-5-5`, el más barato (0,10 $ / 0,50 $ por millón de tokens de entrada / salida). Si quieres respuestas más finas: `claude-sonnet-5-5` (2 $ / 10 $) o `claude-opus-5-5` (4 $ / 20 $).
3. **Deployments → ⋯ → Redeploy** en el último despliegue, para que lea las variables.
4. En la web, entra en «Mis mazos» y usa la IA en Analizar o Construir.

Si no pones `ALLOWED_EMAILS` (ni `APP_PASSWORD`, la protección antigua por contraseña), la función **se niega a usar la clave**, para que nadie pueda gastar tu saldo por un olvido. La IA en local (`serve.ps1`) no cambia: sigue usando tu cuenta de Claude sin clave.

### Pantalla Admin: quién tiene IA y cuánto se gasta

Solo para el administrador (tú): con la sesión iniciada aparece el botón **Admin** en Cuenta y ajustes (o https://forjaedh.com/#admin).

- **Acceso a la IA**: escribe un email y pulsa **Dar acceso**, o pulsa **Dar IA** en alguien de la lista «Gente que ha entrado en la web». Puedes **pausar** o **quitar** el acceso. Los cambios son al momento, sin tocar Vercel. Tu amigo tiene que entrar en «Mis mazos» con una cuenta que tenga ese email.
- **Consumo**: lo gastado este mes frente a tu límite (escríbelo una vez; se recuerda), respuestas y tokens, un gráfico de gasto por día de los últimos 30 días, el gasto por persona y por función (Optimizar, Autorrellenar, ¿Encaja?…) y las últimas respuestas. El coste se calcula con los precios de la API; el dato exacto siempre está en la consola de Anthropic. Solo cuenta la IA de la web publicada.

Cómo funciona por dentro: los administradores son los de `ALLOWED_EMAILS` en Vercel **y** la tabla `admins` de Supabase. El resto de personas con IA están en la tabla `ai_access`, y cada respuesta se apunta en `ai_usage` (ver `supabase/schema.sql`). Las reglas de la base de datos hacen que solo un administrador pueda ver o cambiar esas tablas, aunque alguien abra `#admin` a mano. Para añadir otro administrador: `insert into public.admins (email) values ('su@email.com');` en el SQL Editor y añadir su email a `ALLOWED_EMAILS`.

Coste aproximado con Claude Opus 5.5 (4 $ por millón de tokens de entrada y 20 $ por millón de salida):

| Acción | Coste aproximado |
|---|---|
| Diagnóstico de estilo | 0,02–0,05 $ |
| Mejoras para un estilo | 0,05–0,15 $ |
| Guía del mazo | 0,02–0,10 $ (con Haiku, céntimos) |
| Generar un mazo completo | 0,10–0,30 $ |

Si cancelas una respuesta con «Detener», la función corta la llamada para no seguir gastando. La función tiene activado el *fallback* del servidor: si un filtro de seguridad rechazara una petición, la API la reintenta con otro modelo en vez de fallar.

---

## Mis mazos y la nube

### Dónde se guardan

- **Siempre en el navegador** (`localStorage`). Funciona sin cuenta, pero se pierde si borras los datos del navegador, si usas una ventana privada o si cambias de navegador o de dirección (los de `localhost:8080` no aparecen en Vercel).
- **En la nube si entras con tu cuenta** (Supabase). Entonces tus mazos están en cualquier dispositivo y en la versión local y la publicada, y no se pierden aunque borres el navegador.

### Entrar

Abre **Cuenta y ajustes → Iniciar sesión** o entra desde **Mis mazos**. Puedes empezar directamente como invitado sin cerrar ningún diálogo.

- **Entrar con GitHub** (recomendado): al momento. La primera vez GitHub te pide autorizar la app «Forja EDH», que solo lee tu email.
- **Con tu email**: sin contraseña. Te llega un **código** y lo escribes en la ventana (si lo pegas, entra solo). Da igual dónde leas el correo: puedes mirarlo en el móvil y escribir el código en el ordenador. El mismo correo trae también un enlace, que sirve si lo abres en el mismo navegador. «Reenviar el código» (cada 60 s) y «Usar otro email» están debajo. Si la web se recarga mientras miras el correo, sigues en el paso del código durante una hora. El plan gratis de Supabase solo envía **2 correos por hora**.
- **Tu cuenta no cambia**: entrar con código o con enlace es la misma cuenta del mismo email, con todos sus mazos. Y si entras con GitHub y el email de GitHub es el mismo, Supabase lo une a esa misma cuenta.
- **Continuar como invitado**: se puede usar todo; mazos, colección y favoritas se guardan solo en ese navegador. Puedes iniciar sesión más tarde desde Cuenta y ajustes.

Con la sesión iniciada, abre **Cuenta y ajustes** para ver cuándo se sincronizó por última vez, sincronizar ahora o cerrar la sesión.

Cada navegador recuerda la sesión, así que solo hay que entrar una vez por dispositivo.

### Cómo sincroniza

- Al entrar, al guardar, editar o borrar un mazo, al volver a la pestaña y con el botón «Sincronizar ahora».
- Por cada mazo gana la versión modificada más recientemente.
- Los borrados también se sincronizan: si borras un mazo en un dispositivo, desaparece en los demás (salvo que en otro lo hayas editado después).
- Los mazos que ya tenías en el navegador se suben la primera vez que entras.
- Si cierras sesión, los mazos se quedan en ese navegador pero dejan de sincronizarse.

### Seguridad

- Cada usuario solo puede ver y modificar sus propios mazos. Lo garantizan las reglas de la base de datos (*Row Level Security*) de `supabase/schema.sql`, no la web.
- En el código solo está la **clave publicable** de Supabase (`js/config.js`), que está pensada para ser pública. La clave secreta de Supabase y el secreto de GitHub **nunca** van en el repositorio.

### Compartir un mazo y recibir sugerencias

1. En **Mis mazos**, con la sesión iniciada, abre el menú **Más** de un mazo y pulsa **Compartir enlace**. Se copia un enlace del tipo `https://forjaedh.com/#compartido/…`.
2. Tu amigo lo abre (no necesita cuenta) y ve el mazo con las imágenes:
   - pulsa las cartas que **quitaría** (se marcan en rojo),
   - busca las que **añadiría** (solo salen cartas legales en tus colores),
   - puede escribir el porqué de cada una, su nombre y un mensaje, y pulsa **Enviar sugerencias**.
3. En **Mis mazos**, el mazo muestra **«N sugerencias nuevas»**. Ábrelas, desmarca lo que no quieras y pulsa **Aplicar las marcadas**: el mazo se abre en Analizar con los cambios hechos para que lo revises y pulses **Guardar cambios**. **Descartar** la quita de la lista.
4. **Dejar de compartir** (en el mismo aviso del enlace) hace que el enlace deje de funcionar. Si vuelves a compartir, el enlace es nuevo.

El enlace solo deja ver el nombre del mazo, los comandantes y la lista; nada de tu cuenta. Las sugerencias solo las ves tú. Dejar de compartir un mazo también lo quita de la comunidad.

### Copia de seguridad

Aunque uses la nube, «Exportar copia» descarga todos tus mazos en un `.json` que puedes volver a cargar con «Importar archivo».

---

## Cómo está hecha

Una web estática (HTML, CSS y JavaScript sin frameworks ni compilación) más una función de servidor para la IA.

```
index.html            la página (todas las pestañas)
css/styles.css        estilos (tema oscuro y claro según el sistema)
js/app.js             interfaz: Analizar, Construir, Mis mazos, Probar mano
js/guided.js          constructor «Paso a paso»
js/finder.js          pestaña «Buscador»: buscar cartas pidiéndolas en español, favoritas
js/nlsearch.js        traduce la petición en español a una búsqueda de Scryfall (sin IA)
js/favs.js            cartas favoritas (en el navegador)
js/analysis.js        lectura de listas, estadísticas y generador automático
js/brackets.js        reglas oficiales de los brackets: límites, maná rápido y por qué un mazo es B3, B4…
js/brkcache.js        bracket de los mazos guardados y de la comunidad, recalculado con las reglas actuales
js/scryfall.js        acceso a la API de Scryfall (con pausa entre peticiones y caché)
js/ai.js              cliente de /api/claude (respuesta en streaming)
js/currency.js        moneda de los precios ($ o €)
js/combos.js          combos del mazo (cliente de /api/combos)
js/edhrec.js          datos de EDHREC de cada comandante: sinergia y % de mazos (cliente de /api/edhrec)
js/trim.js            «Ajustar a 100»: qué cartas quitar y por qué (sin IA)
js/daily.js           comandante del día: lo programado en Admin o el que elige la web
js/admdaily.js        Admin → Comandante del día: la cola, cambiarlo y aceptar propuestas
js/leaks.js           «Filtraciones» (Explorar): cartas filtradas, mazos filtrados y los mazos de Commander que vienen
js/ranking.js         «Ranking» (Explorar): la tier list de la comunidad y la tuya, con arrastre
css/ranking.css       estilos del ranking
js/admleaks.js        Admin → Mazos filtrados: añadirlos (lista o enlace de Archidekt) y quitarlos
js/compare.js         pestaña «Comparar»
js/goldfish.js        pestaña «Probar mano»: partida en solitario y simulación (traduce las cartas con simCard)
js/sim.js             motor del simulador de partidas (sin DOM)
js/simworker.js       Web Worker que corre el simulador sin bloquear la página
js/collection.js      colección y lista de deseos (datos)
js/colview.js         pestaña «Colección» y panel «Tu colección» de Analizar
js/decks.js           «Mis mazos» en el navegador
js/cloud.js           sincronización de «Mis mazos» y de la colección con Supabase, inicio de sesión, compartir y sugerencias
js/shared.js          vista del mazo compartido (#compartido/…) para sugerir cambios
js/exchange.js        importar por enlace (Archidekt) y exportar con el formato de cada web
js/changelog.js       lista de «Novedades» (lo último añadido, para quien visita la web)
js/admin.js           pantalla Admin (#admin): sugerencias, acceso a la IA y consumo
js/feedback.js        pestaña «Sugerencias» (#sugerencias): enviar ideas o fallos y ver las respuestas
jugar.html            página «Jugar»: salas y mesa de juego online
css/play.css          estilos de «Jugar»
js/play.js            «Jugar»: vestíbulo, sala, mesa, mulligan, arrastrar cartas, registro y chat
js/playnet.js         salas en tiempo real con Supabase Realtime (Presence y Broadcast)
vidas.html            contador de vidas para jugar en persona
css/vidas.css         estilos del contador de vidas
js/vidas.js           contador de vidas: paneles girados, ±1/±10, veneno, daño de comandante, dados
js/combat.js          «Jugar»: cálculo del daño de combate (arrollar, vínculo vital, toque mortal…)
manifest.json         datos de la app instalable (nombre, colores, iconos)
sw.js                 service worker: app instalable y sin conexión (red primero)
icons/                iconos de la app
js/config.js          URL y clave publicable de Supabase (vacías = sin nube)
supabase/schema.sql   tablas (mazos, sugerencias y colección), reglas de seguridad y funciones para compartir y para la comunidad
supabase/ranking.sql  ranking de mazos: tablas, permisos y funciones (se ejecuta después de schema.sql)
api/claude.js         función de Vercel que llama a Claude con el SDK oficial
api/archidekt.js      función de Vercel: puente con la API pública de Archidekt para importar mazos
api/combos.js         función de Vercel que consulta Commander Spellbook (su API no admite llamadas desde el navegador)
api/edhrec.js         función de Vercel que lee los datos de EDHREC de cada comandante (tampoco admite llamadas desde el navegador)
api/filtraciones.js   función de Vercel: mazos filtrados enteros publicados en Card Game Base, como listas en texto
dev/serve.ps1         servidor local: sirve la web y hace de /api/claude (con Claude Code), /api/combos y /api/edhrec
vercel.json           configuración de la función (hasta 300 s)
package.json          dependencia de la función: @anthropic-ai/sdk
```

### Servicios

| Servicio | Para qué | Plan |
|---|---|---|
| [Scryfall](https://scryfall.com/docs/api) | Cartas, imágenes, precios (TCGplayer y Cardmarket), legalidad, ranking de EDHREC | Gratis, sin cuenta |
| [Commander Spellbook](https://commanderspellbook.com) | Combos | Gratis, sin cuenta |
| [EDHREC](https://edhrec.com) | Qué se juega con cada comandante y su sinergia | Gratis, sin cuenta |
| [Vercel](https://vercel.com) | Publicar la web (y la función de IA) | Hobby, gratis |
| [Supabase](https://supabase.com) | Base de datos e inicio de sesión de Mis mazos; salas en tiempo real de «Jugar» | Free (hasta 200 conexiones a la vez) |
| GitHub | Código e inicio de sesión con GitHub | Gratis |
| Claude | IA | Tu suscripción (local) o API (opcional) |

---

## Montarla desde cero

Solo hace falta si quieres tu propia copia (otra cuenta, otro proyecto).

### 1. Publicar en Vercel

1. Sube el repositorio a GitHub.
2. En https://vercel.com (entra con GitHub) → **Add New → Project** → importa el repositorio. Framework: **Other**, sin comando de build.
3. **Deploy**. Cada `git push` a `main` vuelve a publicar.

### 2. Base de datos en Supabase

1. Crea una cuenta en https://supabase.com y un proyecto (plan **Free**; región cercana, p. ej. Frankfurt o París).
2. **SQL Editor → New query**: pega `supabase/schema.sql` y pulsa **Run**. Si ya lo tenías de antes, vuelve a ejecutarlo entero cuando se actualice (por ejemplo, para crear la tabla `collections` de la colección); no borra nada. Después, haz lo mismo con `supabase/ranking.sql` para activar el ranking de mazos.
3. **Authentication → URL Configuration**:
   - **Site URL**: la dirección de tu web en Vercel.
   - **Redirect URLs**: `https://TU-WEB.vercel.app/**` y `http://localhost:8080/**`.
   - **Authentication → Emails → Templates**: para que el correo traiga el código, añade `{{ .Token }}` en las plantillas **Magic Link** (quien ya tiene cuenta) y **Confirm signup** (quien entra por primera vez). Por ejemplo: `<h2>Tu código para Forja EDH</h2><p style="font-size:28px;letter-spacing:4px"><b>{{ .Token }}</b></p><p>O entra con este enlace (en el mismo navegador): <a href="{{ .ConfirmationURL }}">Entrar</a></p>`. Si no lo añades, el correo solo trae el enlace y no hay código que escribir.
4. **Project Settings → API Keys**: copia la **Project URL** (`https://xxxx.supabase.co`) y la **Publishable key** (`sb_publishable_…`) en `js/config.js`. No uses nunca la *secret key*.

### 3. Entrar con GitHub

1. En GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**:
   - **Homepage URL**: tu web de Vercel.
   - **Authorization callback URL**: `https://xxxx.supabase.co/auth/v1/callback` (la de tu proyecto).
2. Copia el **Client ID** y genera un **Client secret**.
3. En Supabase → **Authentication → Sign In / Providers → GitHub**: actívalo, pega el Client ID y el Client secret y guarda.

### 4. Subir los cambios

```bash
git add -A
```

```bash
git commit -m "Configura la nube"
```

```bash
git push
```

---

## Costes y límites

| Parte | Coste | Límites del plan gratis |
|---|---|---|
| Vercel (Hobby) | 0 € | Uso personal y no comercial; de sobra para esta web |
| Supabase (Free) | 0 € | 2 correos de inicio de sesión por hora; el proyecto **se pausa tras una semana sin uso** (los datos no se pierden; se reactiva desde su panel) |
| Scryfall | 0 € | ~10 peticiones por segundo (la web deja 110 ms entre peticiones) |
| IA en local | Incluida en tu suscripción de Claude | Los de tu plan de Claude |
| IA en Vercel | Opcional, de pago por uso | — |

---

## Problemas frecuentes

**«No se pudo enviar el código: email rate limit exceeded»**
Supabase gratis solo envía 2 correos de inicio de sesión por hora. Entra con **GitHub** o espera una hora.

**Mis mazos sale vacío en local**
Si el puerto 8080 estaba ocupado, `serve.ps1` arranca en el 8081 (lo dice en la ventana), y cada dirección tiene sus propios mazos del navegador. Cierra lo que ocupa el 8080 o entra en la nube para tenerlos en cualquier dirección.

**La nube no conecta / «Error al sincronizar»**
Si llevas una semana sin usar la web, Supabase pausa el proyecto. Entra en https://supabase.com, abre el proyecto y pulsa **Restore**. Tus mazos siguen ahí.

**El enlace del email no me deja entrar**
Escribe el **código** del mismo correo en la ventana de «Entrar»: funciona en cualquier dispositivo. El enlace solo sirve en el mismo navegador donde lo pediste (en otro, o en el navegador de la app de correo, no tiene la información para completar el inicio de sesión).

**El correo no trae ningún código**
Falta `{{ .Token }}` en las plantillas de correo de Supabase (ver [Base de datos en Supabase](#2-base-de-datos-en-supabase)).

**«El código no es correcto o ha caducado»**
Cada correo nuevo anula el código anterior: usa el del último que te ha llegado. Los códigos caducan a la hora.

**La IA dice que no está activa**
En la web publicada es lo normal si no has puesto `ANTHROPIC_API_KEY`. En local, arranca la web con `dev\serve.ps1`; si dice que Claude no tiene la sesión iniciada, ejecuta una vez `dev\serve.ps1 -Login`.

**La IA publicada dice «entra con tu cuenta» o «esta cuenta no tiene acceso»**
Entra en «Mis mazos» con la cuenta cuyo email pusiste en `ALLOWED_EMAILS`. Si sigue fallando, revisa que el email de la variable sea exactamente el que sale en «Sesión iniciada como…» y vuelve a desplegar en Vercel.

**«Se ha alcanzado el límite de uso de la API (o se ha acabado el saldo)»**
Has llegado al límite mensual o al saldo cargado en la consola de Anthropic. Recarga saldo o espera al mes siguiente.

**«La comunidad aún no está activada»**
Vuelve a ejecutar `supabase/schema.sql` entero en el **SQL Editor** de Supabase (añade las columnas y funciones de la comunidad; no borra nada).

**«La colección no se guarda en la nube: falta su tabla en Supabase»**
Vuelve a ejecutar `supabase/schema.sql` en el **SQL Editor** de Supabase (crea la tabla `collections` y no toca tus mazos). Mientras tanto, la colección se guarda en el navegador.

**Los combos dicen «El buscador de combos no está en este servidor»**
Hace falta `api/combos.js` (Vercel) o `dev\serve.ps1` (local). Si usas otro servidor estático, los combos no funcionan.

**Los precios en euros salen con «–» en alguna carta**
Scryfall no tiene precio de Cardmarket para esa edición. El total del mazo cuenta esas cartas como 0.

**«No encontradas en Scryfall»**
Los nombres tienen que ir en inglés. Hay búsqueda difusa para erratas, pero no traduce del español.

**Una carta sale en la categoría equivocada**
Las etiquetas (ramp, robo, removal, protección…) se calculan leyendo el texto de reglas, así que alguna puede quedar mal clasificada.

---

## Próximas funciones

Ideas apuntadas para hacer más adelante:

- [x] **Comparar dos mazos** (pestaña Comparar).
- [x] **Combos del mazo** con Commander Spellbook, contando para el bracket.
- [x] **Probar mano más completo**: turnos en solitario con maná y simulación de mil partidas.
- [x] **Mazo a presupuesto**, sin IA y con IA.
- [x] **Precios en euros** (Cardmarket).
- [x] **Colección y lista de deseos**, con la lista de la compra de cada mazo y sincronizada en la nube.

---

## Notas

- Las listas se leen en formato «1 Nombre» y se ignoran los códigos de edición, el número de coleccionista y las marcas de foil (`1 Sol Ring (CMM) 410 *F*`). Si hay una sección «Commander» o la marca `*CMDR*`, el comandante se detecta solo; si no, se usan las 1–2 cartas legendarias del último bloque.
- Sideboard, maybeboard y tokens se ignoran.
- El bracket y la nota son estimaciones automáticas (el bracket, por las cartas y combos del mazo), no una valoración oficial. Las reglas están en `js/brackets.js` y, para la IA, en `api/claude.js`: al cambiarlas hay que actualizar los dos. Próximas revisiones de Wizards: 8 de marzo, 21 de junio, 4 de octubre y 13 de diciembre de 2027.
- Los precios son de Scryfall: TCGplayer en dólares o Cardmarket en euros, según la moneda elegida. Nunca se mezclan.
- Proyecto no oficial. Magic: The Gathering, sus cartas e imágenes son de Wizards of the Coast. Datos de cartas de Scryfall y ranking de popularidad de EDHREC.
