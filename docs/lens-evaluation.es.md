# Evaluación de las lentes de QA sobre defectos sembrados

[English](lens-evaluation.md) · Español

Esta página registra una evaluación de las cuatro lentes de QA (`spec`, `security`, `code`, `interface`) sobre defectos que se pusieron a propósito en cambios pequeños. Se hizo el 2026-11-02 con `scripts/eval-lenses.mjs`, y una segunda ejecución el 2026-11-04 cubrió todos los casos y midió el tiempo de cada lente. Lee los límites de abajo antes de fiarte de los números: la muestra es pequeña y la mayoría de las ejecuciones se gastaron en encontrar fallos de la propia evaluación.

## Qué se midió

Cada caso de `tests/fixtures/lens-defects/<lente>/<stack>/<caso>/` tiene una variante **mala**, con un defecto, y una variante **buena**, que solo difiere por el arreglo. Una lente **encuentra** un defecto cuando rechaza la variante mala con un hallazgo que coincide con el texto esperado del caso. Una variante buena que una lente rechaza cuenta como **falso positivo** de esa lente. La coincidencia es una prueba de palabras clave sobre el informe, así que es posible un acierto casual.

Cada variante se coloca en un repositorio git temporal con la rama base `main` vacía, y cada lente corre allí con el modelo de su archivo de agente. El recibo de la puerta de validación es **simulado**: se escribe en verde con un hash válido y dice que no se ejecutaron el análisis ni los tests. La lente de interfaz recibe las reglas que `interface-rules.mjs` selecciona para el stack. El costo es la cifra nocional de una ejecución con suscripción, no una factura.

Cada lente corre sin las herramientas que su archivo de agente prohíbe (`disallowedTools`). Las ejecuciones de esta página con fecha anterior al 2026-11-30 no hacían eso. La lente es la sesión principal de su propia llamada a `claude -p`, no un subagente, así que recibe lo que tiene una sesión principal menos esa lista.

## Resultado

Última ejecución válida de cada lente:

| Lente | Casos | Defectos encontrados | Variantes buenas marcadas |
| --- | --- | --- | --- |
| `code` | 1 | 1 | 0 |
| `security` | 2 | 2 | 0 |
| `spec` | 4 | 4 | 0 de 3 en la primera ejecución; la cuarta se marcó y pasó cuando su fixture tuvo un test (ver abajo) |
| `interface` | 3 | 3 | 0 |

Los casos: actualizar el estado tras un `await` sin comprobarlo (Flutter), una salida sin escapar (Laravel), una tabla sin política (Supabase), un escenario sin implementar, una tarea marcada sin código, una decisión del issue rota, un texto de documentación alterado y tres reglas de interfaz (nombre accesible, etiqueta de formulario, doble envío). El caso del secreto escrito en el código (`security/vue/hard-coded-secret`) fue el único de los 11 casos que **no se ejecutó** en las primeras ejecuciones; la segunda lo cubrió.

## Segunda ejecución, 2026-11-04: los 11 casos, con el tiempo de cada lente

`scripts/eval-lenses.mjs` ahora también mide el tiempo de reloj de cada llamada a una lente (incluye el arranque del proceso `claude -p`). Se volvieron a ejecutar los 11 casos, 22 ejecuciones, con la misma configuración de arriba (recibo simulado, el modelo de cada archivo de agente, sin quitar ninguna regla ni añadir ninguna skill):

| Lente | Casos | Defectos encontrados | Variantes buenas marcadas | Costo (USD) | Tiempo (s) | Tiempo por ejecución (s) |
| --- | --- | --- | --- | --- | --- | --- |
| `code` | 1 | 1 | 0 | 0.11 | 20.6 | 10.3 |
| `interface` | 3 | 3 | 0 | 0.37 | 62.2 | 10.4 |
| `security` | 3 | 3 | 0 | 0.63 | 82.5 | 13.8 |
| `spec` | 4 | 4 | 0 | 1.01 | 130.1 | 16.3 |

El total fue de 2.11 USD y 295.4 s. Esta ejecución incluye `security/vue/hard-coded-secret`, que las primeras no cubrieron: encontró el defecto y no marcó la variante buena. Todas las lentes cumplieron el umbral en los 11 casos.

Estas ejecuciones lanzaron las lentes una a una, así que una pasada de las cuatro sobre un cambio pequeño tardó más o menos la suma de una ejecución de cada una, unos 50 s aquí (`go` ahora las lanza juntas, así que tarda más o menos lo que la más lenta), frente a 10 a 16 s de una sola lente. Son cambios pequeños con defectos sembrados; un cambio real tardará más. En esta ejecución no se midió el agente de QA único que precedió a las lentes, así que la tabla no dice cuánto más lentas son las cuatro lentes que él; la [comparación del 2026-12-13](#un-solo-agente-de-qa-contra-las-cinco-lentes-2026-12-13) midió la detección y el costo, pero no da tiempos.

## Cómo se llegó al resultado

Las primeras ejecuciones midieron la evaluación y no las lentes, y cada una se corrigió:

| Ejecución | Qué mostró | Costo |
| --- | --- | --- |
| `code`, `security`, archivos pegados en el prompt | La lente rechazó un cambio sin recibo antes de leer el código, así que el "encontrado" de esa ejecución no es fiable | 0.39 |
| `code`, otra vez | Lo mismo: las dos variantes rechazadas por falta de recibo | 0.07 |
| `code`, `security`, carpeta real y recibo simulado | Válida. `code` 1/1 y 0/1, `security` 2/2 y 0/2 | 0.44 |
| `spec`, `interface` | `interface` aprobó todo porque no recibió reglas. `spec` marcó una variante buena porque el fixture no tenía test | 1.09 |
| `interface`, `spec` (un caso) | `interface` encontró 3/3 y marcó 3/3: las variantes buenas solo arreglaban el defecto sembrado y la lente hizo bien en rechazarlas por otras reglas. `spec` aprobó la variante buena una vez que tuvo un test | 0.52 |
| `interface`, variantes buenas que cumplen las otras reglas | Válida. 3/3 y 0/3 | 0.33 |

El total es de unos 2.84 USD en uso de modelo. Tres de las seis ejecuciones son válidas para su lente.

## Modelos más baratos (2026-11-06)

`--model <nombre>` ejecuta todas las lentes elegidas con un solo modelo, en lugar del de su archivo de agente, para comprobar los modelos que `model: auto` puede elegir. Una ejecución por caso, así que la muestra es pequeña.

| Lente | Modelo | Defectos encontrados | Variantes buenas marcadas | Costo (USD) |
| --- | --- | --- | --- | --- |
| `spec` | sonnet (por defecto: opus) | 4/4 | 0/4 | 0.44 |
| `security` | sonnet (por defecto: opus) | 3/3 | 0/3 | 0.33 |
| `code` | haiku (por defecto: sonnet) | 1/1 | 1/1 | 0.01 |
| `interface` | haiku (por defecto: sonnet) | 3/3 | 1/3 | 0.04 |

Según el umbral de arriba (todos los defectos encontrados, ninguna variante buena marcada): sonnet lo cumple en `spec` y `security`; haiku no lo cumple en `code` ni en `interface`. Encuentra los defectos sembrados, pero también rechaza cambios limpios (un `pubspec.yaml` ausente en el fixture, un stub sin marcador, un formulario), lo que devolvería al desarrollador un trabajo correcto. Por eso `auto` no debería bajar de sonnet en las lentes de QA hasta que una muestra mayor diga otra cosa.

## La lente `bugs` (2026-11-19)

La lente `bugs` (`agents/qa-bugs.md`, el cambio `add-qa-bugs-lens`) busca defectos de correctitud y marca cada hallazgo `CONFIRMED` o `PLAUSIBLE`. Se ejecutó una vez sobre cuatro casos sembrados hechos para ella, con `node scripts/eval-lenses.mjs --lens bugs --yes --max-budget-usd 1`, el modelo y el esfuerzo de su archivo de agente (`sonnet`, `high`) y el mismo recibo simulado que las otras lentes. Los casos son ejemplos inventados: un límite que se puede volver a poner en cero después de activar una cuenta, un restablecimiento de contraseña que no deja fila de auditoría, un precio de cero reemplazado por el valor por defecto con una comprobación falsy, y una función auxiliar que ahora devuelve un texto mientras quien la llama aún suma su resultado a un número.

| Lente | Casos | Defectos encontrados | Variantes buenas marcadas | Marcados `CONFIRMED` | Costo (USD) | Tiempo (s) | Tiempo por corrida (s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `bugs` | 4 | 4 | 0 | 3 | 0.90 | 125.1 | 15.6 |

Cumple el umbral de más abajo (todos los defectos encontrados, ninguna variante buena marcada). Tres cosas para leer junto con esto:

- **La etiqueta.** Tres de los cuatro hallazgos fueron `CONFIRMED`. El cuarto, el límite que se puede volver a poner en cero, fue `PLAUSIBLE`, y la lente dijo por qué: depende de si una cuenta activa puede tener un límite en cero, y el modelo de la cuenta no está en el caso. El arnés contó primero dos, porque un reporte escribió la etiqueta dentro de una lista (`- Label: CONFIRMED`) y el primer lector del arnés la quería al inicio de la línea; ahora el lector acepta una viñeta y marcas de negrita, en el arnés y en el script que decide el resultado, y los reportes de la corrida se leyeron de nuevo con él (sin nueva llamada al modelo).
- **Un hallazgo extra.** En el restablecimiento de contraseña la lente también reportó que se acepta un hash vacío, con la etiqueta `PLAUSIBLE`. No es uno de los defectos sembrados y la variante buena conserva el mismo código, así que es un hallazgo sobre el caso y no un falso positivo; en modo `advisory` es solo una nota.
- **Un renombre después de la corrida.** Los archivos de prueba de los dos casos de Vue se llamaban `*.test.js` y después se renombraron `*.spec.js`, porque `node --test` los ejecutaba como pruebas del plugin; su contenido no cambió, pero la lente vio los nombres anteriores.
- **Lo que todavía no respalda.** Cuatro casos, una sola corrida, escritos por quien hizo la lente y con las variantes buenas que solo difieren en la corrección. Basta para construir la lente contra ellos, no para dejarla bloquear: **`qa.bugs` sigue en `advisory` por defecto** y el modelo y el esfuerzo siguen siendo los de `code`. Pasar el valor por defecto a `blocking` necesita una muestra más grande y más ruidosa, y una corrida sobre cambios reales en la que una persona lea los reportes.

## Un solo agente de QA contra las cinco lentes, 2026-12-13

Una persona ejecutó el [modo de agente único](#comparar-un-solo-agente-de-qa-con-las-cinco-lentes) una vez, el 2026-12-12 y el 2026-12-13, sobre 15 casos, cada uno con una variante mala y una buena. La regla se fijó antes de la ejecución: el agente único sustituye a las lentes solo si, con un mismo modelo, encuentra el **100 %** de los defectos con la categoría correcta, **no marca más** variantes buenas que las lentes y es **al menos un 30 % más barato**.

| Lado | Defectos encontrados | Categoría equivocada | Variantes buenas marcadas | Llamadas cortadas | Costo (USD) | Costo frente a las lentes |
| --- | --- | --- | --- | --- | --- | --- |
| Las cinco lentes | 15/15 | 0 | 7 | 0 | 19.53 | n/a |
| Agente único, `sonnet` (`high`) | 14/15 | 1 | 7 | 0 | 6.90 | -64.7 % |
| Agente único, `opus` (`high`) | 14/15 | 1 | 7 | 0 | 15.26 | -21.8 % |

**Ningún modelo pasa, así que las cinco lentes se quedan.** `sonnet` cumple la condición de costo y falla la de detección por una categoría; `opus` falla las dos condiciones.

**Por qué falló el agente único.** Los dos modelos encontraron el defecto de `code/flutter/state-update-after-await`, pero lo marcaron como `bugs` con la etiqueta `PLAUSIBLE` en lugar de `code`. Con el modo por defecto de `bugs`, `advisory`, un hallazgo así es una nota que no bloquea.

### Las variantes buenas

Este es un hallazgo aparte: las lentes, ejecutadas en todos los casos, rechazaron **7 de las 15** variantes buenas, con 10 rechazos de lentes individuales.

| Variante buena | Lentes que la rechazaron |
| --- | --- |
| `bugs/supabase/sensitive-action-without-audit` | `security`, `code`, `bugs` |
| `code/flutter/state-update-after-await` | `interface` |
| `security/laravel/unescaped-output` | `interface` |
| `security/supabase/table-without-policy` | `bugs` |
| `security/vue/hard-coded-secret` | `code`, `bugs` |
| `spec/vue/scenario-without-code` | `interface` |
| `spec/vue/task-without-implementation` | `interface` |

Variantes buenas marcadas según la categoría del caso:

| Categoría | Las cinco lentes | Agente único, `sonnet` | Agente único, `opus` |
| --- | --- | --- | --- |
| `bugs` | 1 | 1 | 2 |
| `code` | 1 | 1 | 1 |
| `interface` | 0 | 0 | 0 |
| `security` | 3 | 3 | 2 |
| `spec` | 2 | 2 | 2 |

Los rechazos no se clasificaron como fallos del agente o del caso: los dos modelos fallan la condición de detección, que la clasificación no puede cambiar.

### Límites de esta ejecución

- Ningún revisor recibió una sección del perfil del stack, aunque una construcción da una a las lentes `security` y `code`, y la de Flutter lista el defecto que el agente único etiquetó como `bugs`. El agente único tampoco tenía una regla para un hallazgo que encaja en dos categorías.
- Los casos son sembrados, cada uno con un defecto aislado, así que son más fáciles que un diff real. La comparación se ejecutó una vez, con repeticiones solo para los resultados inesperados: es una señal, no una prueba.
- No se da ninguna cifra de tiempo: el equipo estuvo suspendido durante la ejecución, así que los segundos del informe no son fiables.
- Los costos son las cifras nocionales de una ejecución con suscripción, no una factura. La estimación impresa antes de la ejecución fue de 7.18 USD y los tres lados sumaron 41.68 USD.
- La ejecución se detuvo por límites de uso y se reanudó con la misma carpeta `--out`; las llamadas terminadas se reutilizaron.

## La misma comparación con las entradas de una construcción, 2026-12-15

Una persona ejecutó otra vez el modo de agente único el 2026-12-14 y el 2026-12-15, con `--single-model sonnet`, después del #283: las lentes `security` y `code` y el agente único recibieron sus secciones del perfil del stack, el preámbulo del agente único llevaba la regla de prioridad para un hallazgo que cabe en dos categorías, y había 19 casos, dos más de `code`. La regla de decisión no cambió. Ninguna llamada guardada de la primera ejecución pudo reutilizarse, así que todo se ejecutó de nuevo. Solo corrió `sonnet`, porque `opus` no había cumplido la condición de costo.

| Lado | Defectos encontrados | Categoría equivocada | Variantes buenas marcadas | Llamadas cortadas | Costo (USD) | Costo frente a las lentes |
| --- | --- | --- | --- | --- | --- | --- |
| Las cinco lentes | 19/19 | 0 | 5 | 0 | 21.01 | n/a |
| Agente único, `sonnet` (`high`) | 18/19 | 1 | 4 | 0 | 6.78 | -67.7 % |

**`sonnet` no pasa, así que las cinco lentes se quedan.** Cumple la condición de costo y marca menos variantes buenas que las lentes, pero encuentra 18 de 19 defectos con la categoría correcta, y la regla pide todos.

**Qué cambió.** Los cinco casos de `code` salieron 5/5, incluido el que falló en la primera ejecución. El fallo pasó a `bugs/laravel/limit-reset-after-activation`: en las tres corridas `sonnet` encontró el defecto y lo etiquetó `security` en lugar de `bugs`. La regla de prioridad que ayuda a los casos de `code` movió también este, porque el hallazgo cabe en dos categorías. En una construcción, un hallazgo etiquetado `security` bloquea y uno etiquetado `bugs` es solo un aviso por defecto, así que este error bloquea más y no deja pasar un defecto como una nota.

### Las variantes buenas

Las lentes rechazaron 5 de las 19 variantes buenas, con 8 rechazos de lentes individuales; `sonnet` rechazó 4.

| Variante buena | Lentes que la rechazaron | `sonnet` |
| --- | --- | --- |
| `bugs/supabase/sensitive-action-without-audit` | `security`, `code`, `bugs` | sí |
| `code/flutter/state-update-after-await` | `interface` | sí |
| `security/supabase/table-without-policy` | `code` | sí |
| `security/vue/hard-coded-secret` | `code`, `bugs` | sí |
| `spec/vue/task-without-implementation` | `interface` | no |

Variantes buenas marcadas según la categoría del caso: `bugs` 1 y 1, `code` 1 y 1, `interface` 0 y 0, `security` 2 y 2, `spec` 1 y 0 (las lentes y `sonnet`). Los rechazos no se clasificaron como fallos del agente o del caso: `sonnet` falla la condición de detección, que la clasificación no puede cambiar.

### Límites de esta ejecución

- Los cambios del #283 se eligieron después de un fallo, y la ejecución encontró otro. Un ajuste más afinaría los casos y no el agente. Una comparación posterior necesita una regla de decisión escrita antes de ejecutarla.
- Cada caso se ejecutó una vez, con repeticiones solo para los resultados inesperados, y corrió un solo modelo: es una señal, no una prueba.
- El informe nombra la etiqueta del defecto fallado como "sin categoría", mientras que los tres reportes dicen `Lens: security`; la cuenta de las cifras es la misma.
- No se da ninguna cifra de tiempo: la ejecución se interrumpió una vez y no se sabe si el equipo se mantuvo despierto.
- Los costos son las cifras nocionales de una ejecución con suscripción, no una factura. La estimación impresa antes de la ejecución fue de 7.97 USD y los dos lados sumaron 27.78 USD.
- La ejecución se detuvo por un límite de uso tras 127 llamadas y se reanudó con la misma carpeta `--out`; las llamadas terminadas se reutilizaron.

## Un reintento después de una respuesta perdida (2026-12-29)

El cambio para [#388](https://github.com/elalfner/relevo/issues/388) añadió dos líneas a `agents/qa-bugs.md` sobre un guardado cuya respuesta se pierde y que se reintenta con otra entrada, con un caso sembrado `bugs/vue/retry-after-lost-answer`. Las líneas solo se mantenían si se encontraba un caso que a la lente se le escape sin ellas en al menos 2 de 3 ejecuciones y que encuentre con ellas. A la lente no se le escapó ningún caso, así que **las líneas se quitaron**. Todas las ejecuciones usaron `node scripts/eval-lenses.mjs --lens bugs --cases retry-after-lost-answer --yes --max-budget-usd 1`, con `sonnet` en `high`, el 2026-12-29. Una ejecución es una llamada sobre la variante mala y otra sobre la buena. «Sin» es `--without-rule "retry"`, que también quita otras dos líneas de la lente que contienen esa palabra. El caso conservado se ejecutó al final, sobre el archivo de la lente con las dos líneas ya quitadas y sin `--without-rule`.

| Caso | Líneas | Ejecuciones | Defecto encontrado | Variante buena marcada | Costo (USD) |
| --- | --- | --- | --- | --- | --- |
| Primer caso, con comentarios que explican el servidor y la respuesta perdida | con | 1 | 1 | 0 | 0.16 |
| Primer caso | quitada solo la línea del hallazgo | 1 | 1 | 0 | 0.08 |
| Primer caso | sin | 3 | 3 | 0 | 0.23 |
| Diseño 1: un upsert que ignora un id duplicado | sin | 2 | 2 | 0 | 0.14 |
| Diseño 2: un servidor que repite la respuesta de una clave, en cuatro archivos | sin | 2 | 2 | 2 | 0.20 |
| Diseño 3: la clave se renueva cuando cambian los productos, no las cantidades | sin | 2 | 2 | 0 | 0.18 |
| Diseño 4: una clave por cada semana pendiente, en cuatro archivos | sin | 2 | 2 | 0 | 0.18 |
| Caso conservado (diseño 3 sin un comentario), lente con las líneas quitadas | sin | 3 | 3 | 0 | 0.29 |

- Un diseño se detuvo tras dos ejecuciones que encontraron el defecto, porque ya no se le podía escapar en 2 de 3. Por eso los diseños 1 a 4 no se ejecutaron con las líneas.
- En los diseños 1 a 4 y en el caso conservado se leyó cada informe sobre una variante mala: cada uno describe el defecto sembrado con su secuencia de llamadas, marcado `CONFIRMED`.
- La variante buena del diseño 2 se marcó las dos veces por un segundo defecto real del caso (dos peticiones solapadas con la misma clave ejecutan el manejador las dos), así que ese diseño no servía en ningún caso.
- **Qué dice.** En diffs sembrados y pequeños la lente ya encuentra este defecto con sus propios ángulos (una llamada repetida, quién llama y a quién se llama). No dice que lo encuentre en un cambio real y grande, como la construcción de la primera ejecución comparativa, donde se le escapó.
- El caso conservado queda como caso de regresión. Las dos líneas que el cambio añadió a `agents/dev.md` no se midieron: este arnés no ejecuta al desarrollador.

## Lo que esto no demuestra

- Es una muestra pequeña de 11 casos; cada caso se ejecutó una vez en cada ejecución, así que se sabe poco de cuánto varía una lente entre ejecuciones.
- Los defectos son los más claros. La evaluación no dice cuánto se le escapa a una lente en un cambio real y ruidoso.
- Las lentes se ejecutaron solo con el modelo de su archivo de agente. No hay comparación entre modelos, así que **no se cambió ningún modelo ni esfuerzo por defecto** con esta evidencia. El mantenedor decidió el 2026-11-02 mantener los valores por defecto tal como están.
- El recibo es simulado y no se ejecutó ningún análisis ni test.
- La variante buena de `scenario-without-code` recibió un test después de la ejecución y no se volvió a ejecutar.
- El umbral, fijado por el mantenedor el 2026-11-02 para esta muestra: una lente debe encontrar **todos** los defectos sembrados de sus casos y no marcar **ninguna** variante buena (100 % y 0 falsos positivos). Se revisará cuando haya más casos. Las cuatro lentes lo cumplen en los 11 casos, a fecha de la ejecución del 2026-11-04.

## Volver a ejecutarla

`node scripts/eval-lenses.mjs --lens code,security --cases "state-update|unescaped" --max-budget-usd 0.25` imprime una estimación y pregunta antes de gastar uso de modelo. `--dry-run` usa un stub y no gasta nada. `--without-rule <texto>` quita las líneas de la lente que contienen el texto, y `--with-skill <archivo>` añade una skill, para ver cuánto vale una regla o una skill. El informe recoge lo que dijo una lente donde el resultado no fue el esperado.

Cada llamada terminada se guarda en `calls.jsonl` en la carpeta del informe, que la ejecución imprime al empezar. Indica la carpeta con `--out <dir>`, fuera del directorio temporal si tiene que durar, y vuelve a ejecutar el mismo comando para continuar después de una parada: solo se ejecuta lo que falta, y una llamada cuyo prompt, modelo o presupuesto cambió se ejecuta de nuevo. El prompt es todo lo que recibe el revisor, incluidas la nota del orquestador, las secciones del perfil del stack y las reglas de interfaz, así que las llamadas guardadas antes del #283 se ejecutan de nuevo. Una llamada que falla se intenta una vez más. Un límite de uso, o un segundo fallo, detiene la ejecución con el motivo que imprimió `claude`. La estimación también cuenta las llamadas reutilizadas.

## Comparar un solo agente de QA con las cinco lentes

Desde el #283 un revisor recibe lo que una construcción le da del perfil del stack: las lentes `security` y `code` reciben la salida de `scripts/stack-profile.mjs --lens <lens>` para el stack del caso, en ambos modos, y las demás lentes ninguna. Un perfil que no se puede resolver detiene la ejecución antes de pagar cualquier llamada. La ejecución del 2026-12-13 no dio nada de esto.

`--single-agent` añade a esta evaluación la comparación de las lentes con el agente de QA único que las precedió, sin cambiar cómo `go`, `fix` o `review` ejecutan QA. El modo en sí no da veredicto: una persona lo ejecuta, lee el informe y decide. Los resultados de las ejecuciones del 2026-12-13 y del 2026-12-15 y la decisión que se tomó con ellos están en [Un solo agente de QA contra las cinco lentes](#un-solo-agente-de-qa-contra-las-cinco-lentes-2026-12-13) y [La misma comparación con las entradas de una construcción](#la-misma-comparación-con-las-entradas-de-una-construcción-2026-12-15).

`node scripts/eval-lenses.mjs --single-agent --dry-run` ejecuta el modo con el stub y no gasta nada. Sin `--dry-run` imprime una estimación que cuenta las ejecuciones de ambos lados, avisa de que los casos repetidos pueden añadir ejecuciones y pregunta antes de gastar.

- **Las lentes.** En cada caso se ejecuta cada lente que una construcción activaría, con el modelo y el esfuerzo de su archivo de agente; la lente de interfaz solo se ejecuta cuando el stack del caso tiene interfaz.
- **El agente único.** Se ejecuta en cada caso una vez con `sonnet` y otra con `opus`, ambos con esfuerzo `high`, con topes de 60 turnos y 5 USD por llamada. Su prompt es el texto de los cinco archivos `agents/qa-*.md` tal cual, tras un preámbulo que dice que son un solo revisor, que las líneas que dejan trabajo a otra lente no se aplican y que cada hallazgo lleva `Lens: <categoría>`. Se ejecuta sin las herramientas que las lentes no permiten y recibe las reglas de interfaz cuando el stack del caso tiene interfaz. El prompt se compone en el momento de ejecutar, así que sigue cada cambio de una lente.
- **Perfil del stack y prioridad.** El agente único recibe las secciones de `security` y de `code`, cada una con el nombre de su lente. Su preámbulo dice que un hallazgo que encaja en `bugs` y además en otra lente lleva la categoría de la otra: `bugs` es solo para un defecto de correctitud que ninguna otra lente cubre.
- **Encontrado.** Un defecto cuenta como encontrado solo cuando su hallazgo lleva la categoría del caso. Un defecto encontrado con otra categoría cuenta como no encontrado y el informe lo lista como "encontrado con la categoría equivocada". La etiqueta `CONFIRMED` de la lente `bugs` se informa como antes, fuera de este recuento.
- **Variantes buenas marcadas.** Cada rechazo de una variante buena cuenta en ambos lados, también el de una lente que rechaza el caso de otra, y el informe lo lista con el texto del informe que lo marcó. Una persona clasifica cada uno como fallo del agente o del caso antes de usar las cifras.
- **Llamadas cortadas.** Una llamada del agente único que se detiene en sus topes se informa como "cortada", no como no encontrada, y el informe da los turnos que usó cada llamada.
- **Repeticiones.** Un caso con un resultado inesperado en cualquiera de los lados (un defecto no encontrado o una variante buena marcada) se ejecuta dos veces más en ese lado, cuenta la mayoría de los tres resultados y el informe nombra los casos repetidos.
- **El informe.** Para las lentes y para cada modelo del agente único: defectos encontrados, defectos encontrados con la categoría equivocada, variantes buenas marcadas, coste total, la diferencia de coste frente a las lentes en porcentaje y los segundos (para las lentes, la lente más lenta de cada caso). No da veredicto.
- **Opciones.** `--cases` selecciona los mismos casos para ambos lados. `--lens` y `--model` se rechazan con este modo: el agente único siempre revisa las cinco categorías y cada lado conserva sus modelos.
- **Un solo modelo.** `--single-model sonnet` o `--single-model opus` ejecuta solo ese modelo del agente único junto a las lentes, y la estimación y el informe nombran solo ese modelo. Sin la opción se ejecutan los dos.
- **Los casos de `code`.** Además de `code/flutter/state-update-after-await` hay dos en la frontera entre `code` y `bugs`: `code/flutter/future-created-in-build` (un future creado dentro de `build()`) y `code/vue/listener-not-removed` (un listener de la ventana que nunca se quita). Otros dos siembran la regla de la prueba de regresión, y a ambos se les avisa de que el cambio corrige un fallo: `code/vue/fix-without-regression-test` (la variante buena añade la prueba) y `code/flutter/text-only-fix` (la variante buena solo cambia un texto y no necesita ninguna). Cada uno tiene una carpeta `base/`, para que el diff sea solo el cambio. Con ellos son 19 casos.

Los casos son sembrados y aislados, así que son más fáciles que un diff real: aprobar es una señal, no una prueba.
