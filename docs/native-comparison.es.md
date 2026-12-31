# Comparación con el montaje sin plugin

[English](native-comparison.md) · Español

Esta página registra la primera corrida de la comparación de [#366](https://github.com/elalfner/relevo/issues/366): un issue construido de tres maneras, el 2026-12-28 y el 2026-12-29. Lee los límites antes de fiarte de las cifras: es un issue y una corrida por camino, y por sí sola no decide nada.

## Qué se comparó

El issue era una función del panel web de un proyecto privado, ya construida una vez. Se construyó de nuevo desde el commit anterior, en una copia privada sin la historia posterior.

| Camino | Qué recibió | Cómo construyó |
|---|---|---|
| A, nativo | Un pedido de tres frases | Plan mode y después auto mode, con un hook que corre la comprobación de tipos, el lint y las pruebas unitarias al terminar cada turno |
| B, OpenSpec | El texto del issue | `/opsx:propose` y después `/opsx:apply`, con el mismo hook |
| C, Relevo 0.27.1 | El texto del issue | `/relevo:go <n> --here` |

A y B construyeron desde el mismo commit base más un commit de preparación que agregó el hook, apagó Relevo y quitó sus líneas de las reglas del proyecto. La copia no tenía remoto y no podía leer el issue en GitHub. En A, la preparación quitó además las reglas y skills de OpenSpec, aunque la carpeta `openspec/` se quedó. C construyó desde el commit base, como lo haría un proyecto que usa Relevo. Todos corrieron en una sesión en la nube con suscripción, con Claude Sonnet 5.6 como modelo principal; C usó un modelo más fuerte en parte de sus agentes. A y B corrieron sin terminal y se les indicó terminar su turno cuando tuvieran una pregunta. Ninguno tuvo revisión de pull request, así que en su lugar se corrió `/code-review` sobre cada resultado.

Un agente aparte calificó los tres resultados sin saber cuál era cuál. Ejecutó el código contra un backend local y aplicó a los tres los escenarios y casos límite del issue.

## Resultados

| | A, nativo | B, OpenSpec | C, Relevo |
|---|---|---|---|
| Lugar a ciegas | 3 | 2 | 1 |
| Los 10 escenarios del issue | 4 cumplidos en parte, 1 no cumplido | 1 cumplido en parte | todos cumplidos, con una salvedad que comparten los tres |
| Tiempo de máquina para construir | unos 9 min | unos 18 min | unos 38 min |
| Costo de construir | hasta $1.72 | hasta $3.35 | $9.82 |
| `/code-review` aparte | $0.38 | $0.38 | $0.43 |
| Preguntas sobre el issue | 0 | 0 | 0 |
| Aceptado a la primera | no se juzgó | no se juzgó | no se juzgó |
| Minutos de la persona | no se midió | no se midió | no se midió |
| Bugs encontrados tras el merge | no se midió: nada se fusionó | no se midió | no se midió |

Los costos son las cifras que Claude Code reporta con una suscripción, no una factura. En A y B, "hasta" significa que la cifra del segundo paso puede incluir ya la del primero.

## Qué mostró la corrida

- **La especificación hizo la mayor diferencia, y la corrida no puede decir cuánta.** A A se le calificó contra requisitos que nunca recibió. También tuvo fallas propias, como perder el foco del teclado.
- **B quedó cerca de C.** B no reconoció un error del servidor, que el QA de Relevo sí atrapó, y perdía en silencio un rechazo cuando la persona salía de la vista. C costó unas tres veces más.
- **Ningún resultado salió limpio.** Los tres compartieron dos defectos: un motivo que la persona editaba antes de reintentar se descartaba, y un motivo se perdía al cambiar el ancho de la ventana.
- **Un backend real mostró lo que las pruebas en verde escondían.** A y B no reconocían el error tal como lo envía el servidor, y las pruebas con un servidor simulado no lo mostraban.

## Cuarto camino: un Direct build

El 2026-12-31 el mismo issue se construyó de una cuarta manera, **D**: Relevo 0.28.0 con `Route: direct` (un solo lanzamiento del desarrollador, el gate y cada lente una vez, sin reintento automático). Corrió en las condiciones de C. Un juez nuevo del mismo tipo calificó a ciegas los cuatro resultados.

| | A, nativo | B, OpenSpec | C, Pipeline | D, Direct |
|---|---|---|---|---|
| Lugar a ciegas | 4 | 3 | 2 | 1 |
| Tiempo de máquina para construir | unos 9 min | unos 18 min | unos 38 min | unos 23 min |
| Costo de construir | hasta $1.72 | hasta $3.35 | $9.82 | $6.42 |
| Pasó su propio QA | sin QA | sin QA | sí, tras un reintento | no |
| `/code-review` aparte | $0.38 | $0.38 | $0.43 | $0.40 |

- **D costó cerca de un tercio menos que C y tardó cerca de 40% menos,** y quedó por encima. El juez tenía solo una seguridad moderada en ese orden: C atendía mejor los errores y D cuidaba mejor no reportar como guardado lo que no se guardó.
- **D no está terminado.** Su QA lo rechazó porque no reconocía un error del servidor, y un Direct build no reintenta. No se corrió `/relevo:fix`, así que su costo y su tiempo hasta un resultado aceptado son mayores que los de la tabla.
- **D fue el único que no descartó un motivo editado al reintentar.** Relevo 0.28.0 agrega una regla del desarrollador para ese caso (#388). Una sola corrida no muestra que la regla sea la causa.
- D siguió costando cerca del doble que B.

## Límites

- Un issue, de una plataforma, y una corrida por camino.
- La especificación ya estaba escrita, con Relevo, antes de la corrida. No se midió el tiempo de escribirla.
- El pedido de A se escribió a partir de esa especificación, así que ya llevaba algunas de sus decisiones. Las reglas y documentos del proyecto también habían crecido con Relevo. Una construcción nativa sin ninguna de las dos cosas probablemente habría salido peor.
- La persona que corrió la comparación conocía la solución original.
- Los modelos no fueron los mismos en los tres caminos.
- El juez es de la misma familia de modelos que quienes construyeron.
- C necesitó permisos y dos cambios de montaje antes de construir. Esos intentos costaron cerca de $1 más, que la tabla no cuenta.

## Capacidades que no se midieron

La revisión en un dispositivo con evidencia registrada, y las construcciones en tu propio GitHub Actions con tu plan o API key, son cosas que Relevo hace y que el montaje del camino A no incluye. Esta corrida no usó ninguna, así que no dice nada sobre su valor.

## Qué sigue

Un segundo issue, de otra plataforma, antes de decidir nada.
