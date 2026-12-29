# Comandos

[English](commands.md) · Español

Se distribuye como un plugin llamado `relevo`, para Claude Code y para Antigravity:

| Comando | Qué hace |
|---|---|
| `/relevo:init` | Configura el repositorio (incluidas las [plataformas y sus stacks](stacks.es.md)), las etiquetas, la protección de ramas y los workflows (idempotente, muestra un plan primero) |
| `/relevo:think` | Prepara el contexto antes de que exista un issue: ejecuta la skill `openspec-explore` y después las skills `grilling` y `domain-modeling`, en la misma conversación. Las skills hacen el trabajo; `think` solo las encadena y pasa a `issue`. Cuando quedan decisiones abiertas, la entrevista empieza sola, tras un aviso de una línea; una pregunta simple solo se responde, y siempre puedes pedir la entrevista. No escribe nada en el repositorio (los únicos archivos que escribe son vistas previas en HTML, fuera de él, tras tu sí): las entradas de glosario y los registros de decisión que se acuerdan viajan en la sección `Documentation` del issue, así nadie tiene que subirlos a mano |
| `/relevo:issue` | Convierte una idea en issues que pasan la comprobación de spec: pregunta solo lo que falta, comprueba, muestra y luego crea (nunca inicia una construcción). Con el número de un issue lo reescribe, solo mientras no esté en cola, en construcción ni construido |
| `/relevo:go` | Construye un issue listo: comprobación de spec, construcción, QA con un reintento (se ejecuta solo en la nube). Verifica que el texto del issue sea el aprobado, rechaza las rutas protegidas y dice qué hacer cuando la rama ya existe |
| `/relevo:review` | Revisión guiada en dispositivo: la persona maneja, el agente captura y audita los logs |
| `/relevo:fix` | Corrige lo que salió de la revisión, actualizando primero la spec |
| `/relevo:ship` | Verifica la aprobación, archiva la spec, mergea y cierra el ciclo |
| `/relevo:check` | Revisa la rama en la que estás con el gate y los revisores de `go`, para un cambio que no pasó por `go` (un bug corregido a mano). Solo lee e informa |
| `/relevo:status` | Quién espera a quién, más un resumen diario |
| `/relevo:doctor` | Comprueba que el entorno y los ajustes del repositorio son correctos, incluidas las herramientas y skills que pide cada [perfil de stack](stacks.es.md) |

En una terminal, `relevo install [--tools claude,antigravity] [--scope user|project|local]` instala el plugin para las herramientas que nombres, o para las que estén en el path (`claude`, `agy`): con las dos pregunta si hay terminal e instala para ambas si no la hay. `local` es solo de Claude Code. Ver [Instalación](install.es.md).

## Cada comando, con sus argumentos

### `/relevo:init [--full] [--local]`

Sin argumentos ejecuta la configuración rápida: detecta el stack, te pide confirmarlo, muestra un resumen corto, toma un solo sí y termina por sí mismo (archivos, commit y push de lo que creó, reglas de la rama, `doctor`, una ronda de correcciones), con valores por defecto para todo lo demás en un bloque "Assumed values". `--full` hace todas las preguntas y muestra el plan completo. Mira el repositorio, propone las plataformas, los ajustes y los workflows (el resumen diario solo si `digest.issue` está definido en `relevo.yml`; un `relevo-digest.yml` que existe sin él se avisa como innecesario y nunca se borra), muestra un plan y lo aplica solo después de que estés de acuerdo. Hace una pregunta sobre los límites de una ejecución sin supervisión, con límites o sin límite (sin límite apaga los límites de turnos y de costo con `none`, y solo los detienen el límite de tiempo y la cuota de la cuenta); sugiere sin límite para un token de suscripción y con límites para una clave de API, y nunca cambia los límites de un `relevo.yml` que ya existe. Es seguro ejecutarlo otra vez. Un workflow que ya existe y difiere de la plantilla solo se actualiza cuando se puede fusionar con las plantillas publicadas sin conflicto: el plan muestra la diferencia, conserva tus cambios (tu línea de credencial, tu runner) y lo escribe solo cuando estás de acuerdo. Con un conflicto, o cuando ninguna versión publicada se parece, se deja como está y el plan dice por qué. Para el workflow `go`, el plan te recuerda comprobar que su job de build instala el toolchain de tus stacks. También ofrece, como una instalación que confirmas comando por comando, declarar el plugin en el proyecto (`claude plugin install relevo@relevo --scope project`), para que un compañero que clone el repositorio lo reciba; el `.claude/settings.json` nuevo queda para que lo subas. También ofrece, con un sí solo para eso, un hook `SessionStart` en ese archivo que instala OpenSpec al empezar una sesión de Claude Code en la web, donde cada contenedor nuevo no lo trae; en una terminal no hace nada. Con un sí solo para él ofrece también un segundo hook que instala el plugin de Relevo al empezar una sesión web, en el ámbito local para que ningún archivo versionado cambie, porque una sesión en la nube no carga un plugin que un repositorio solo declara; un hook que instala en el ámbito del proyecto (0.13.0 y 0.14.x) se muestra con el comando que lo reemplaza, y solo ese comando cambia. Para una plataforma Vue que se revisa en navegador ofrece, de la misma forma, añadir Playwright a las dependencias de desarrollo de la plataforma (`npm install -D playwright`, con `package.json` y el lock file pendientes de que los subas) y descargar su Chromium, y un `relevo.yml` nuevo lleva `review.autopilot: precheck`, porque una revisión en navegador siempre la conduce el agente.

```text
/relevo:init
/relevo:init --full
```

### `/relevo:think [idea or #issue]`

Una idea, o el número de un issue que volvió con una pregunta abierta. Explora, después te entrevista, y termina con el acuerdo que `/relevo:issue` convierte en issues. No escribe nada en el repositorio.

```text
/relevo:think mostrar quién cumple años hoy en la pantalla de inicio
/relevo:think #42
```

**Cuando la idea tiene algo que verás** (una pantalla, un formulario, una lista) y el proyecto tiene interfaz, `think` agrega un paso de interfaz entre la exploración y la entrevista. Lee tu sistema de diseño desde las rutas de `design.system` (o te pide confirmar las que encuentra), te muestra la tabla de tokens que leyó, pregunta solo lo de apariencia que la conversación no ha respondido y muestra dos o tres opciones como bocetos de texto con sus estados: cargando con y sin datos, vacío, error, ancho angosto, contenido largo. Cada elección queda registrada como una decisión con su razón y las opciones descartadas.

Para un stack con interfaz web o móvil puede ofrecer después vistas previas en HTML de las finalistas. Pregunta antes, nombrando una carpeta fuera del repositorio, y no escribe nada sin un sí; los archivos nunca se suben al repositorio. Antes de que veas una vista previa, un script la abre en un navegador sin interfaz, sin conexión y sin scripts, y revisa desbordamiento, contraste del texto y tamaño de los objetivos táctiles. Una vista previa móvil es un boceto aproximado y etiquetado, no una captura de la app.

```text
Tú:     /relevo:think una pantalla que lista los pedidos del cliente
Claude: Leí los tokens de lib/theme (12 colores, 2 sin resolver: el color primario viene de una semilla). ¿Cuál es tu color primario?
Tú:     #1d4ed8
Claude: Dos opciones para la recarga con filas en pantalla. A: dejar las filas y mostrar una barra fina … B: atenuar las filas y mostrar un indicador … (tabla de estados de cada una)
Tú:     A
Claude: Registrado D4: A, porque las filas siguen legibles; descartada B. ¿Escribo dos vistas previas en /tmp/relevo-previews/ (no se suben)?
Tú:     sí
Claude: Revisé ambas. Vista A: pasa. Vista B: falla (el botón mide 40 dp, necesita 48), corregida y revisada otra vez: pasa.
```

### `/relevo:issue [what to build, the path of a saved agreement, or the number of an issue to update]`

Qué construir, la ruta de un acuerdo guardado, o el número de un issue que reescribir. Pregunta solo lo que falta, comprueba cada borrador, los muestra, los crea cuando los apruebas y después pregunta, como una pregunta aparte, si no poner nada, `ready` (la aprobación, que no inicia nada), o `ready` y `go` (`go` se ofrece solo donde la nube puede construir). Dado un issue `ready` que reescribir, ofrece retirar antes la aprobación y darla otra vez después de editar. El tracker lo hace cumplir: `tracker.mjs issue-edit-body` se niega a editar un issue `ready` salvo que reciba `--withdraw-approval` (que quita `ready` antes de escribir), y se niega del todo con `queued`, `blocked`, `go`, `building` y los estados posteriores; un cuerpo igual al actual no cambia nada.

```text
/relevo:issue un botón de reinicio en la pantalla del contador
/relevo:issue 42
```

### `/relevo:go [issue-number] [--local|--here] [--route pipeline|direct] [--retry|--resume] [--decision <base64>]`

**Un issue aprobado sin responsable** se asigna a la persona que ejecuta `go` (en la nube, a la que puso `go`): `go` lo dice, conserva `ready` y sigue, sin preguntar. Cuando esa persona no se puede asignar, o no se sabe quién es, no se construye nada, solo se quita la etiqueta `go`, `ready` se queda (un issue `queued` o `blocked` conserva esa etiqueta) y un comentario pide asignar el issue y volver a pedir la construcción.

**En una sesión en la web.** `go` no construye nada ahí por defecto. Para un issue `ready` ofrece la etiqueta `go`, nombrando `--here`, la etiqueta `go` y una sesión en tu propia máquina; `--local` no funciona ahí. Para un issue `build-failed` o `changes-requested` muestra la línea de la recuperación, y nombra esas salidas y pregunta por la etiqueta solo cuando la recuperación es continuar; en otro caso no ofrece ni pregunta nada, tampoco con `--local`. `--here` construye en el contenedor de la sesión (ver [Ejecución](execution.es.md#en-una-sesión-de-claude-code-en-la-web)): lo escribes tú, imprime un aviso, reclama el issue con `building` y `local`, y termina en `built`; fuera de una sesión web se ignora con una línea. Su planificador lee GitHub por REST: la aprobación se comprueba contra el registro del texto aprobado, un comentario que el workflow escribe al poner `ready` (solo cuenta un registro escrito por el workflow, nunca editado y hecho para el último `ready`). Cuando coincide con el título y la descripción, la construcción sigue sin preguntar, aunque después de `ready` haya cambiado un hito, un responsable, una etiqueta o un comentario. Cuando no coincide, `go` pide a una persona que puede aprobar issues que apruebe el texto actual y no cambia nada antes de la respuesta; cuando no se puede preguntar a nadie, la aprobación se retira (un issue `build-failed` conserva sus etiquetas). Sin registro (un proyecto sin los workflows de Relevo, o el job falló), la aprobación vale solo si nada del issue cambió después de poner `ready`. Si algo cambió, `go` dice que no puede saber si cambió el texto, remite al historial de ediciones del issue en github.com y pide aprobar el texto actual y construir, o parar, y parar no cambia nada; cuando no se puede preguntar a nadie o la persona no puede aprobar, no se construye nada, las etiquetas se quedan y el mensaje dice que pongas `ready` de nuevo y ejecutes `/relevo:go <n> --here`, o que pongas `go` donde la nube puede construir. Un título renombrado después de `ready` sin registro es una edición conocida. `--resume` compara el texto con el hash de la rama, `--retry` se rechaza (pon `ready` de nuevo y ejecuta `go` sin él), y los mensajes que piden borrar una rama apuntan a la página de ramas del repositorio en GitHub.

El número de un issue `ready`. En la nube corre cuando alguien pone la etiqueta `go` a un issue aprobado (`ready` sola no inicia nada); a mano, `/relevo:go` en una sesión de Claude Code lo construye en tu máquina sin etiqueta, reclamándolo con `building` y `local`, en un worktree propio (así pueden correr dos a la vez), y `--local` construye en un proceso aparte con las listas cerradas de herramientas y los límites del workflow (el worktree es el mismo; el resto difiere, ver abajo). `--decision` lo pasa el workflow, no se escribe. En una sesión de Claude Code en la web no construye nada sin `--here`: ofrece poner la etiqueta `go` para un issue `ready` o una construcción fallida cuya recuperación es continuar, y para cualquier otra construcción fallida solo muestra la línea de la recuperación. Con `--here` construye en la sesión un issue `ready`, o una construcción fallida cuya recuperación es continuar. Si QA rechaza la construcción tras los reintentos, el trabajo no se pierde: se guarda en la rama como `wip: rejected by QA`, el issue queda en `build-failed` y el comentario dice que es código que QA no aprobó ([La construcción falló](guide.es.md#la-construcción-falló)). El trabajo sin terminar (tareas pendientes, un límite) se guarda como `wip: stopped by limit`, que `go` continúa.

```text
/relevo:go 42 --local
```

`--retry` empieza de nuevo: vuelve a construir desde el principio un issue que está en `build-failed`, sin aprobarlo otra vez: `/relevo:go 42 --local --retry`. Aplica los mismos gates que un inicio normal, contigo en el lugar de quien pidió el build (permiso de escritura, o maintainer si `trust` es `public`). Si el issue tiene rama, en el remoto o en tu máquina, pregunta una vez y la nombra: con sí la borra, remota y local, y construye; con no, nada cambia. Una rama que un worktree tiene ocupada detiene el retry y se nombra esa carpeta, salvo el worktree conservado de un build fallido: cuando su ejecución terminó, no lo creó `review` ni `fix` y no tiene trabajo sin confirmar, el sí lo mueve antes a la rama base. Una ejecución que nadie mira y una sesión en la web no borran nada. Si el título o la descripción cambiaron después de `ready`, se pide a una persona que puede aprobar que apruebe el texto actual antes de borrar o construir nada.

`/relevo:go 42` sin flags sobre un issue `build-failed` elige cómo seguir: continúa un build que se detuvo con su `tasks.md` ya escrito y antes de que QA lo juzgara, o construye desde el principio cuando no hay rama, o la que hay no tiene ningún commit propio. Un texto que cambió después de `ready` tampoco se construye así: en tu máquina se pide a una persona que puede aprobar que lo apruebe antes, y cuando nadie puede responder no cambia nada. En cualquier otro caso no cambia nada y da el comando que corresponde. `--resume` fuerza lo primero: un build que se detuvo antes de terminar (un límite o un corte) continúa desde su rama, `/relevo:go 42 --local --resume`. La ejecución conserva la rama, no escribe especificación y construye solo las tareas que siguen abiertas. La etiqueta `go` hace lo mismo en la nube. Aplica los gates de un retry y, antes de reclamar nada, revisa la rama: cuando no se puede continuar no cambia nada y dice cómo seguir. Una ejecución reanudada que se detiene en un límite sin terminar ninguna tarea lo dice y no se reanuda otra vez hasta que un límite de `relevo.yml` (`limits.run_max_turns`, `limits.run_max_minutes`, `limits.run_max_cost`) sea mayor que antes. Resume continúa, retry construye de nuevo desde el principio, y `/relevo:fix` corrige el trabajo terminado que se juzgó defectuoso.

La ruta dice cómo se construye un issue. Un issue cuyo texto tiene la línea `Route: direct` recibe un Direct build: todas sus tareas se construyen en un solo lanzamiento del developer, el gate de validación y cada lente activa corren una vez, y ningún reintento empieza solo; si QA lo rechaza, `/relevo:fix` lo corrige. Un issue sin la línea, o con `Route: pipeline`, recibe un Pipeline build, el descrito arriba. En tu máquina, `--route pipeline` o `--route direct` elige solo para esa ejecución, sin cambiar el issue ni su aprobación: `/relevo:go 42 --route direct`. La nube no admite la opción y sigue la línea.

#### En la sesión o por separado

| | `/relevo:go 42` en una sesión | `/relevo:go 42 --local` |
|---|---|---|
| Quién construye | tu propia sesión de Claude Code | un proceso `claude -p` nuevo (`agy -p` con Antigravity) |
| Herramientas | las de tu sesión | las listas cerradas del workflow |
| Límites | ninguno de `relevo.yml` | los límites de turnos y coste de `relevo.yml` (ninguno para un límite en `none`) |
| Lo que ves | la construcción, en vivo; puedes intervenir | la salida cuando termina |
| Contexto | usa el contexto de tu sesión | no lo toca |
| Worktree | propio, en `.relevo-worktrees/` | el mismo lugar |

Usa la sesión cuando quieras mirar e intervenir; usa `--local` para dejarlo corriendo con los mismos límites que la nube.

**Una conversación por comando.** Cada turno de una conversación vuelve a enviar todo lo dicho antes, así que cuanto más larga es, más tokens cuesta cada paso. Ejecuta cada comando de Relevo en una conversación nueva: el issue, su rama y sus comentarios guardan lo que necesita el siguiente. El único paso que depende de la conversación es `think` seguido de `issue`: guarda el acuerdo cuando `think` lo ofrezca y luego ejecuta `/relevo:issue <ruta>`.

### `/relevo:review [issue-number] [--close]`

El número de un issue `built`. Empieza la revisión en el dispositivo o en un navegador, muestra un resumen corto, la lista de capturas y la lista de verificación, y te espera. Tú escribes `ok 1 2`, `fail 3 <qué pasó>`, `capture <nombre>`, `waive <n> <motivo>` o `done`.

```text
/relevo:review 42
```

`review` nunca cambia la rama de una carpeta ocupada: una con cambios sin confirmar en archivos rastreados, archivos nuevos en la carpeta de una plataforma o en `openspec/`, o una revisión abierta de otro issue, cuando no está en la rama de este issue. En su lugar trabaja en la carpeta donde el issue ya está o, si no hay ninguna, en un worktree que crea sin preguntar ([dónde trabaja cada comando](execution.es.md#construir-en-tu-máquina)); la carpeta donde lo iniciaste queda como estaba. Un cambio solo en `relevo.yml`, o una nota fuera de esas carpetas, no la ocupa. Una revisión está abierta desde que toma el issue hasta que se abre su pull request, se registra su resultado (`tracker: files`) o la cierras; nunca caduca. `/relevo:review 42 --close` la cierra, en la carpeta del clon donde esté, devuelve el issue a `built` y no borra nada. La evidencia de una revisión terminada se guarda en `evidence/previous/` cuando otra revisión empieza ahí, y `review` nunca la borra. Cuando la revisión termina bien en un worktree que creó Relevo y no se perdería nada, el worktree se borra; `fix` y `ship` siguen la misma regla de carpeta.

Una revisión abierta también reserva lo que la máquina no puede compartir: el dispositivo en que prueba, los puertos de los servidores que arrancó y, en un backend, su instancia local. Una segunda revisión que necesita un dispositivo que otra revisión abierta tiene se detiene antes de instalar, lanzar o limpiar nada, dice qué issue lo tiene y desde cuándo, y ofrece otro dispositivo o tomar este; con un sí, la otra revisión queda marcada para probarse de nuevo (sus líneas vuelven a pendientes y su auditoría se descarta). Un puerto ocupado nunca se toma, y una instancia local ocupada detiene la revisión de un backend hasta que la persona responda. `go` no se detiene por una instancia en uso: su reporte lo dice. Una reserva queda libre en cuanto su revisión deja de estar abierta; si la sesión terminó, ciérrala con `/relevo:review <n> --close`.

### `/relevo:fix [issue-number] [what is wrong]`

**En una sesión en la web.** `fix` funciona de principio a fin sobre un issue construido, sin ninguna opción extra: su preflight, el pull request, el comentario y el cambio de estado van por REST.

El issue y qué está mal, con tus palabras. Escribe primero el comportamiento correcto en la especificación, después el código, y devuelve el issue a donde estaba. Cuando la rama tiene el trabajo que guardó una construcción en la nube rechazada (`wip: rejected by QA`), puedes omitir qué está mal: toma el hallazgo del comentario de fallo y ejecuta las comprobaciones que QA no pudo correr.

```text
/relevo:fix 42 el total muestra 3 cuando hay 4 clientes
```

### `/relevo:ship [issue-number]`

El número de un issue `pr-open` cuyo pull request aprobó alguien que no es el autor. Muestra lo que va a pasar, pide un sí escrito, archiva la especificación, fusiona y cierra el issue.

```text
/relevo:ship 42
```

**O pon la etiqueta `relevo:ship` al issue.** Con el workflow de ship instalado, GitHub hace los mismos pasos sin modelo y sin copia local, así que puedes fusionar desde el navegador o el celular. La etiqueta es tu confirmación escrita, y lo demás se comprueba igual que en el comando. Solo puede usarla quien fusiona según `review.merger`: quien aprobó, o el autor con `merger: author`. Quien es elegible pero no aprobó usa el comando, que le pide confirmarlo. Cuando algo lo detiene (no hay aprobación sobre el código actual, checks que fallan, conflictos, una tarea abierta, ningún check, o una rama base que exige checks sin la App), la ejecución comenta por qué, te menciona y quita la etiqueta. Si solo necesitaba tiempo (checks aún en curso pasado el límite, una fusión rechazada dos veces), el comentario dice que volver a poner la etiqueta reintenta; si no, resuelve primero lo que nombra. Una etiqueta puesta mientras los checks siguen corriendo los espera en vez de detenerse. [Dónde corre `go`](execution.es.md#fusionar-con-una-etiqueta) explica los checks y la App.

### `/relevo:check [what the change does | #issue] [--platform name]`

Revisa la rama en la que estás, para un cambio que no pasó por `/relevo:go`: un bug corregido a mano, un parche rápido, el trabajo de alguien que no usa Relevo. Ejecuta el validation gate y luego las lentes `security`, `code` y `bugs` (y `interface` cuando el diff tiene pantallas), e imprime `QA PASSED` o `QA REJECTED` con los hallazgos y las notas. La lente `spec` no corre, porque no hay especificación, y el informe lo dice. El texto que des (la descripción del bug, o el número de un issue) se pasa a las lentes como lo que el cambio debe hacer; cuando el cambio corrige un bug, la lente `code` señala un arreglo que no añade un test que habría fallado antes.

Solo lee. Nunca edita un archivo, añade al índice, hace commit, push ni merge, ni toca un issue, y nunca corrige lo que encuentra: decides tú. Se detiene, pidiéndote que los comitees o que ejecutes `git add -N <archivo>`, cuando hay archivos que git todavía no sigue, porque el diff que leen los revisores no los muestra. Un pase es una salvaguarda, no una garantía: lee tú el diff.

```text
/relevo:check el descuento nunca se aplicaba al último artículo
/relevo:check #42 --platform api
```

### `/relevo:status`

Sin argumentos. Quién espera a quién, los issues `ready` asignados a ti con las formas de construirlos, las etiquetas `go` que nada atiende, cualquier issue aprobado tuyo cuyo título o descripción cambió después de `ready` (aparece en "Esperando por ti" con "apruébalo de nuevo con ready", nunca como aprobado; si no se puede leer la última edición, aparece en "No se pudo leer"), y cualquier construcción que dejó de reportar (una local nombra a quien la inició). Cuando falla una lectura de GitHub (por ejemplo un 403 en la variable del repositorio que pausa la nube), el informe dice cuál en "No se pudo leer" y que puede estar incompleto, y una respuesta vacía dice "Nada espera por ti. (con lo que se pudo leer)".

El resumen diario que publica el workflow del resumen tiene el mismo contenido para el equipo, más una línea con el uso de las ejecuciones en la nube de los últimos siete días cuando dejaron un marcador de uso ([qué cuenta](execution.es.md#qué-reporta-una-ejecución-en-la-nube)). `/relevo:status` en sí no la muestra.

`/relevo:status` y el resumen imprimen además, para las ejecuciones de los últimos siete días, cuántas terminaron en cada clase de resultado y los segundos de cada fase de un build, y dicen cuántas ejecuciones no tienen registro ([qué cuenta](execution.es.md#qué-reporta-una-ejecución-en-la-nube)). Para una rama que se atrasó respecto a la base, la alerta dice si mezclar la base tendría conflictos y en qué archivos; lo pregunta al clon donde se ejecuta, no cambia nada, y dice que no lo sabe cuando el git de ese clon no puede saberlo (requiere git 2.38 o posterior).

El resumen termina además con el tiempo de cada etapa de un issue, como la mediana de las etapas que terminaron en los últimos siete días y cuántas fueron, por ejemplo `Etapas, últimos 7 días (mediana): puerta 13 s (4), construcción 6 min (3), esperando por ti 3 h (3), revisión en dispositivo 24 h (2)`. [Qué cuenta](execution.es.md#cuánto-tarda-cada-etapa).

Cuando ejecuciones de los últimos siete días dejaron un registro de QA, el resumen dice además cuántas, en cuántas QA detuvo algo y cuántas correcciones de `fix` fueron defectos, por ejemplo `QA, últimos 7 días: 4 ejecuciones con registro, 2 detenidas por QA, 1 defecto corregido por una persona.` ([qué se registra](#lo-que-detuvo-qa)).

```text
/relevo:status
```

### `/relevo:doctor`

Un argumento opcional, `--all`. Comprueba las herramientas, las skills, `relevo.yml`, los workflows y los ajustes del repositorio, y dice cómo arreglar cada problema. También comprueba el plugin instalado (sus carpetas y su versión), que cada workflow fije una versión del paquete (`RELEVO_VERSION`) y que el workflow `go` instale el toolchain del stack de cada plataforma Flutter o Laravel. Avisa cuando el repositorio no declara el plugin en `.claude/settings.json`, porque un compañero que lo clone no lo recibiría. En una sesión web avisa también cuando el repositorio no tiene un hook que instale OpenSpec al empezar la sesión; en una terminal no dice nada al respecto. También avisa, en una sesión web, cuando el repositorio no tiene un hook que instale el plugin de Relevo o cuando ese hook instala en el ámbito del proyecto (lo que reescribe `.claude/settings.json`), y allí decide si se puede llegar a GitHub leyendo el repositorio por la API REST, porque el estado de sesión de `gh` falla en una sesión web con un token que sí funciona.

El informe empieza con una línea que dice qué juzgó: el repositorio, y si los workflows se leyeron de la rama por defecto (que es lo que GitHub ejecuta) o de la copia de trabajo. Después lista, en este orden, los `FAILURES` (cada línea `[FAIL]` con su `fix:`), los `WARNINGS` (`[warn]`, que no te detienen) y las `NOTES` (`[note]`, información que no te pide nada). Las `NOTES` incluyen una línea con las versiones que puede leer aquí, sin red: el plugin en uso, cada instalación que Claude Code lista (el alcance de usuario y el de este repositorio) y las versiones fijadas en los workflows de la rama por defecto. Si el alcance de usuario y el de proyecto están en versiones distintas, un aviso da el comando que actualiza el que se quedó atrás (`claude plugin update relevo@relevo --scope user`); si el texto de un workflow es más viejo que su versión fijada, o no tiene la línea `# relevo-template:`, otro aviso dice que `/relevo:init` lo actualiza fusionándolo con la plantilla nueva y conservando tus cambios. Las comprobaciones que pasaron solo se cuentan: `--all` las lista también, cada una como `[pass]`. Los archivos que fallan por la misma razón son una sola línea que los nombra a todos, y la línea final cuenta esas líneas. El código de salida es 1 solo cuando una comprobación falló; `relevo doctor --json` lista siempre todas, con su nivel.

```text
/relevo:doctor [--all]
```

## Comprobar la compuerta y el CI sin pull requests desechables

`node scripts/gate-selftest.mjs [--base <ref>] [--platform <nombre>] [--config relevo.yml]` siembra tres casos en un worktree de prueba (un test unitario que falla, una historia de navegador que falla y un cambio solo de documentación), ejecuta la compuerta de validación en cada uno e imprime lo que devolvió y si coincide con lo que el caso espera (`ok`, `unexpected` o `could-not-run`). Sale con 0 cuando todos los casos ejecutados coincidieron y con 1 cuando alguno no. El worktree se separa de la referencia base (por defecto `origin/<branches.base>`) y se elimina al final: no escribe en la rama base ni en tu copia de trabajo, no crea ninguna rama y no hace push.

Un caso que la pila no puede sembrar se omite y el informe dice por qué: la historia de navegador solo se siembra cuando la comprobación `test` de la plataforma ejecuta Playwright. Un resultado `unexpected` en un caso que debe fallar significa que la comprobación no ejecuta lo que se sembró. Si el repositorio no tiene `relevo.yml`, la plataforma no tiene perfil de pila o no tiene comprobación `test`, el comando no ejecuta nada e imprime los casos como instrucciones. El informe termina con los comandos que muestran el agregado del CI remoto sobre los mismos casos desde una rama de prueba y la borran después; el comando no los ejecuta.

## Lo que detuvo QA

`go` y `fix` guardan, en cada intento, lo que bloquearon la compuerta y los revisores y cuántas notas dejaron, y el comentario que cierra la ejecución lleva ese registro en un marcador oculto. `fix` además dice en su comentario qué tipo de corrección hizo: un defecto (`defect`), un vacío de la especificación (`spec-gap`), un cambio de idea (`change`), una integración (`integration`) o completar trabajo sin terminar (`unfinished`); puedes corregir el tipo que nombra. La línea de comandos suma esos registros, desde tu terminal. Lee los comentarios del repositorio con `gh` y no escribe nada:

```bash
npx @elalfner/relevo qa-report --list
```

`--repo owner/name` nombra otro repositorio distinto al de la carpeta, `--since YYYY-MM-DD` deja los comentarios creados desde ese día (UTC) y `--list` añade cada ejecución con el texto de sus hallazgos, para que juzgues una muestra. El informe abre con los hallazgos bloqueantes del primer intento, por revisor y clase (un intento posterior puede repetir un hallazgo con otras palabras), y dice cuáles estaban en ejecuciones que terminaron aprobadas. Cuenta también las ejecuciones con registro, aquellas en que QA detuvo algo y las correcciones de `fix` por tipo. Si no hay nada registrado, lo dice y no da cifras.

Solo cuenta lo que tiene registro: no el QA de `review`, ni una ejecución cortada antes de su comentario, ni una construcción de una versión anterior (en la nube, hasta que los workflows fijen una versión que registre), ni un proyecto con `tracker: files`. Un hallazgo que bloqueó no prueba un defecto: puede ser un falso positivo o cuestión de estilo. [Qué guarda el registro](security.es.md#qué-guarda-el-registro-de-qa).

## El formato del issue

`/relevo:issue` escribe el issue y `/relevo:go` lo construye, así que el issue es lo único que recibe quien construye. Además de los escenarios y los casos borde, puede llevar lo que el acuerdo dejó decidido, en secciones opcionales: `Outcome`, `Decisions` (cada una con un id `D1`, lo decidido, el porqué y lo descartado), `Constraints` (`C1`), `Code pointers`, `Verification`, `Assumptions` y `Open questions`. `go` las copia palabra por palabra al diseño del cambio, y QA rechaza una construcción que rompa una decisión o una restricción, citando su id. Un issue con una pregunta abierta, o con el texto `NEEDS CLARIFICATION`, vuelve a quien lo escribió como ambiguo. El formato está en [Writing an issue Relevo can build](issue-format.md).

- `/relevo:think` entrega lo que dejó decidido con ids cuando termina la entrevista, y `/relevo:issue` muestra una tabla de qué id fue a qué sección; un id solo se descarta si tú lo dices.
- `/relevo:think #42` parte de un issue que volvió con una pregunta abierta.
- Tras crear los issues, `/relevo:issue` hace una pregunta aparte: ¿no pongo nada, `ready`, o `ready` y `go`? `ready` sola no inicia nada; no se pone nada sin tu respuesta.
- Antes de redactar, `/relevo:issue` busca issues abiertos parecidos.
- `/relevo:review` empieza con un resumen corto (qué se pidió, el resultado, qué revisar primero) calculado a partir del issue.

## Qué comprueba `review`

`review` es donde una persona cierra el ciclo, así que sus guardas no pasan por accidente.

- **Un log vacío no demuestra nada.** Si el log del dispositivo está vacío, o ninguna de sus líneas la escribió la app, la auditoría dice `REVIEW INCONCLUSIVE`. No es un pase y no se puede exentar: arranca la app de nuevo, repite los pasos y audita otra vez.
- **Puedes aceptar un hallazgo conocido, por escrito.** `waive <número> <motivo>` es solo tuyo; el agente nunca lo sugiere. Cuando todos los hallazgos están exentos el veredicto dice `REVIEW PASSED (with waivers)` y el cuerpo del pull request los lista con tus motivos. Un hallazgo que no exentaste sigue bloqueando, y las exenciones se borran si una corrección cambia la especificación.
- **El log se guarda mientras pruebas**, así una revisión larga no pierde líneas por el buffer del dispositivo.
- **Un micro-fix es un commit** antes de que se abra el pull request.
- **Prueba el código actual**: trae la rama remota antes de fusionar la base, y te pide confirmar por escrito si no eres la persona asignada.
- **La especificación debe seguir encajando con la base**: después de fusionar la base, compara los encabezados de la especificación del cambio con las especificaciones principales de ahí. Si un issue hermano ya agregó el mismo requisito, o quitó o cambió uno que este cambio modifica, se detiene antes de que pruebes y nombra la capability, el requisito y en qué debe convertirse la especificación; la salida es `/relevo:fix`, que actualiza primero la especificación.
- **Sin un segundo pull request**: se reutiliza el que ya exista para la rama, y un push rechazado se detiene con el motivo.

## Revisar un backend Laravel

Una plataforma Laravel no tiene pantalla, así que su revisión no tiene dispositivo, navegador ni capturas. La lista de comprobación sigue teniendo una línea por escenario, y tú sigues confirmando cada línea.

- **Con `review.autopilot` en `off`** (el valor por defecto) corres los tests del proyecto en tu terminal y le dices el resultado a la revisión: `ran <código de salida>`, con `--tests <n>` cuando sepas cuántos corrieron. Después escribes `ok` o `fail` por cada línea, como en cualquier revisión.
- **Con `precheck` o `verify`** el agente corre el test de feature que ya cubre cada línea y registra el test y su código de salida. Nunca escribe un test, un filtro que no encuentra ningún test no demuestra nada, y una línea sin test se queda para ti. El pull request dice qué corridas fueron tuyas y cuáles del agente.
- **La auditoría lee el log desde que empezó la revisión**, por defecto `storage/logs`, y nunca lo vacía ni lo borra. Una corrida de tests que pasa no escribe nada ahí, así que lo que demuestra que el código se ejercitó es la corrida registrada: una corrida limpia con el log en silencio es `REVIEW PASSED`, y ninguna corrida es `REVIEW INCONCLUSIVE`.
- **La base de datos importa.** Antes de correr un test la revisión lee la base de datos que declara `phpunit.xml`, nunca tu `.env`. SQLite en memoria, que usa un proyecto nuevo, no necesita nada; cualquier otra base necesita tu confirmación por escrito de que no es de producción.
- **Un servidor es opcional.** Añade un bloque `serve` al bloque `review` de `.relevo/stacks/laravel.md` ([Stacks y plataformas](stacks.md)) y, con `precheck` o `verify`, el agente puede arrancarlo en un puerto local libre para las líneas que necesitan peticiones. Sin él, no se arranca ningún servidor.
- **Faltan dependencias y se detiene**: cuando no hay `vendor/`, la revisión te da el comando `composer install` para que lo corras tú y no instala nada.

## Revisar una base de datos Supabase

Una plataforma Supabase tampoco tiene pantalla, así que su review no usa dispositivo, navegador ni capturas. El checklist tiene una línea por escenario, y tú sigues confirmando cada línea.

- **Solo toca la base de datos local.** El review corre `supabase test db` contra los contenedores locales, nunca con `--linked` ni `--db-url`, y nunca corre `link`, `db push` ni `db pull`, aunque la carpeta esté enlazada a un proyecto remoto. No lee archivos `.env` ni `supabase/.temp`, y no pide confirmar la base de datos porque solo puede ser la local.
- **Con `review.autopilot` en `off`** (el valor por defecto) corres `supabase test db` en tu terminal y le dices el resultado al review: `ran <código de salida>`. Luego escribes `ok` o `fail` por cada línea.
- **Con `precheck` o `verify`** el agente corre el archivo pgTAP de `supabase/tests/` que ya cubre cada línea, registra el archivo, cuántas aserciones corrieron y el código de salida, y nunca escribe un test. Un archivo que no existe o que no corrió ninguna aserción no prueba nada, y una línea sin archivo pgTAP se queda para ti. Además registra los nombres de las aserciones del archivo que cubren el `THEN` de la línea (`--covers`): la prueba se rechaza si no nombra ninguna, si un nombre no está en el archivo o si esa aserción falló. Es una comprobación mecánica, no prueba que el nombre afirme de verdad el `THEN`; eso lo siguen juzgando el agente y tu confirmación, y el pull request lista los nombres. El pull request dice qué corridas fueron tuyas y cuáles del agente.
- **La auditoría lee el log del contenedor de la base de datos desde que empezó el review**, `supabase_db_<project_id>`, y nunca lo reinicia ni lo vacía. Un `throws_ok` captura su denegación dentro del test y no la escribe en el log, así que la prueba de que una política deniega es la corrida registrada y sus aserciones; un error `permission denied`, de row-level security o de constraints que sí llegue al log se lista como denegación esperada y no es un hallazgo. La única entrada `FATAL: role "postgres" does not exist`, que `supabase db reset` escribe mientras recrea la base de datos, se lista como entrada de arranque esperada y no es un hallazgo. Cualquier otro `FATAL`, un deadlock, un mensaje de falta de memoria o cualquier otro `ERROR` (una tabla que no existe, un error de sintaxis) es un hallazgo. Una corrida limpia con el log en silencio es `REVIEW PASSED`, y ninguna corrida es `REVIEW INCONCLUSIVE`.
- **El stack local tiene que estar corriendo.** Si está detenido, con `off` corres `supabase start`; con `precheck` o `verify` el agente pone `supabase start` en el plan del recorrido y lo corre solo después de que confirmes, y al final lo detiene solo si lo arrancó él. Si falta la CLI, Docker está detenido o falta `supabase/config.toml`, el review se detiene con el comando para que lo corras tú.

### Revisar una app iOS

Para una plataforma cuyo destino es `ios` (Flutter, o un stack SwiftUI definido en `.relevo/stacks/`), el dispositivo es un iOS Simulator y la revisión es solo de observación por defecto: tú manejas la app, el agente guarda capturas cuando se lo pides (`xcrun simctl io screenshot`; las abre solo como dice la revisión de la UI de la sección siguiente) y audita el log de la app cuando dices `done`. Necesita macOS con Xcode y un simulador arrancado; si hay varios, fija `IOS_SIMULATOR` a un UDID o un nombre. La revisión nunca arranca un simulador. En la auditoría, un `Fault` (incluye los problemas de ejecución que reporta SwiftUI) es un hallazgo, y también un `Error` salvo que sea ruido del sistema: su subsistema empieza por `com.apple.`, o no tiene subsistema y lo escribió una imagen del sistema (bajo `/System/Library/` o `/usr/lib/`, también dentro del runtime del simulador). El ruido del sistema se cuenta y no es un hallazgo; el informe además lista los ignorados por su imagen (imagen, mensaje, veces; como máximo cinco). Un hallazgo sin subsistema nombra el archivo de la imagen que lo escribió. Un log vacío, o un simulador que ya no está arrancado, es no concluyente. Un informe de cierre inesperado de la app, posterior al inicio de la revisión, es un hallazgo aunque el log esté vacío. Un iPhone físico no se admite.

## Cuando la instancia local puede estar desactualizada

Un proyecto con instancia local (un log `compose:`, un adaptador declarado o el stack `supabase`) puede fallar en `test` porque la instancia va atrasada respecto de la rama. Relevo no afirma que esa sea la causa, pero avisa que puede serlo:

- **`review` y `fix`** ofrecen `review.prepare` del [perfil del stack](stacks.es.md#preparar-la-instancia-local) cuando tu perfil lo declara (`review` antes de la compuerta, `fix` antes de que el agente desarrollador ejecute nada), después de comprobar que ninguna otra revisión abierta tenga la instancia. Puedes decir que no y la corrida sigue.
- **`review`**: mientras el agente desarrollador no haya cambiado nada, un `test` que falla ofrece preparar (o esperar a que actualices la instancia) y repetir la compuerta antes de cualquier intento del desarrollador o de `/relevo:fix`.
- **`fix`**: cuando termina con `test` todavía en rojo, después de sus reintentos hace la misma oferta, aunque hayas dicho que no, antes de guardar tu trabajo y recomendar el siguiente paso.
- **`go` y `check`** no ejecutan nada: solo avisan que la instancia puede estar desactualizada.

## Dejar que el agente ayude con la revisión

Por defecto la persona lo hace todo en `review` y el agente solo observa. Con `review.autopilot` en `precheck` o `verify` el agente también puede recorrer la lista, y la persona sigue confirmando las líneas y dando el acuerdo antes de que se abra un pull request.

- **Dónde funciona.** Una app Flutter en un dispositivo Android la arrancas tú con `lib/main_driver.dart` (necesita `enableFlutterDriverExtension()`); el agente nunca la lanza, se conecta a la app en marcha por el daemon de herramientas de Dart y la maneja con `flutter_driver_command`, y el log se lee de `adb logcat` como en una revisión manual; una app web (Vue, o Flutter en web) se maneja en un navegador propio con un script de Playwright que el agente escribe a partir de los escenarios y que `qa` lee antes. Un destino web no tiene revisión manual, así que necesita `precheck` o `verify`. Una app iOS (Flutter o SwiftUI) se maneja en el iOS Simulator con la herramienta `control` de Claude Desktop, con el panel en vivo abierto para que mires; tú inicias el simulador y la app, y con `off` la revisión sigue siendo manual. En iOS el agente toca por coordenadas medidas en una captura, lee la pantalla solo para manejar y para anotar lo que vio, y una línea que solo leyó en pantalla queda prechequeada, nunca verificada automáticamente: `verify` marca una línea solo cuando el log de la app o un comando del proyecto la probó. Cambia la apariencia (clara u oscura) solo cuando una línea lo necesita y la restaura al final, y una línea que no puede manejar tras dos intentos queda para ti.
- **Qué no puede hacer.** En Android y en la web nunca usa coordenadas, y nunca usa `adb shell input`, Appium ni Maestro, nunca tu navegador, nunca un sitio que no sea `localhost`, la página en revisión o uno de `review.allowed_origins`, y nunca envía un mensaje ni hace una llamada en otra app. Antes de empezar confirmas por escrito que la app apunta a datos que no son de producción. Un usuario de prueba se da como el nombre de una variable de entorno; el agente nunca ve el valor.
- **Qué registra.** En `precheck` anota su propio resultado por línea y tú confirmas cada una. En `verify` puede marcar una línea `ok (auto)` solo cuando el `THEN` lo probó una aserción, un finder, el log o el código de salida de un comando del proyecto (typecheck, lint, test, build), y el pull request lista esas líneas. Una línea que comprueba leyendo código, CI o documentación solo queda pre-comprobada. El aspecto, la animación y la fidelidad a una imagen siguen siendo tuyos. Con `precheck` o `verify` el resumen dice de antemano qué líneas recorre el agente y cómo.
- **El valor por defecto es `off`** porque la revisión conducida aún no se ha ejecutado contra una app real; el repositorio la activa.
- **Antes de una revisión en navegador.** `scripts/web-preflight.mjs` comprueba que existe `node_modules` y que coincide con `package-lock.json` (el merge con la rama base puede cambiarlo), que Playwright y su Chromium se resuelven desde el proyecto, y que la dirección y los módulos de su página responden. Si faltan las dependencias o están desfasadas, la revisión ofrece la instalación congelada del lock file (`npm ci --ignore-scripts`, `pnpm install --frozen-lockfile --ignore-scripts` o `yarn install --immutable`) y solo la ejecuta si aceptas; nunca ejecuta scripts de paquetes, y sin lock file te pide que instales tú. Playwright es una dependencia de desarrollo del proyecto: si falta, la revisión no instala nada y te remite a `/relevo:init`. Su Chromium solo se descarga si aceptas. Si la app no responde, recibes el comando para arrancarla y los nombres de variables de `.env.example`.
- **Capturas en una revisión en navegador.** La lista de capturas se convierte en llamadas `capture(nombre, check)` en el script: el check prueba que la página muestra el estado de esa captura, y si falla no se toma. Los archivos van a `evidence/`, el agente solo ve sus rutas, y se toman mientras pruebas, nunca después de que aceptes. Con `evidence.policy: attach_to_pr` solo se te ofrecen los PNG. El script no recibe ninguna imagen; con `precheck` o `verify` el agente abre los PNG guardados para revisar la UI (ver abajo).
- **Revisión de la UI desde las capturas.** Con `review.autopilot` `precheck` o `verify` y tu confirmación de que los datos no son de producción, la lista de capturas suma una captura por cada línea del checklist sobre apariencia, y el agente abre las capturas de esa lista (iOS, web y emulador Android) para buscar texto cortado o elementos superpuestos. Lo que contradice una línea se registra como `precheck <n> fail` con una nota que describe el defecto y no copia datos de la pantalla; cualquier otro defecto va solo en el informe final y no bloquea nada. Una línea que el agente solo vio nunca se marca automáticamente. En un teléfono Android físico el agente lee solo la imagen del comando `screenshot` del driver de Flutter y no abre ninguna captura guardada; en un emulador, tras fallar dos veces un finder, puede leer la pantalla con `adb screencap` en un archivo temporal y tocar por coordenadas. Estos límites son instrucciones para el agente, no código. Con `off`, o sin la confirmación, no abre ninguna captura ni lee la pantalla.
- **Otras configuraciones.** Para una línea que necesita la app arrancada de otra forma (una variable que falta o no es válida), el agente arranca su propio servidor con `scripts/extra-server.mjs` en un puerto libre, ejecuta el script contra él con una carpeta de salida propia y lo detiene. Solo se audita el log de la ejecución normal. Tu servidor nunca se detiene; si existen archivos `.env`, una línea que necesita quitar una variable queda para ti, porque el servidor de desarrollo la cargaría igual.
- **Controles en el ejecutor.** `scripts/web-review.mjs` se niega a arrancar sin tu confirmación de los datos, con `review.autopilot: off`, después de que aceptaste, o con un script que `qa` no aprobó tal como está. Si la página misma falla, lo dice antes que el error del script.
- **Volver a la rama base.** La revisión no cambia de rama mientras tu servidor de desarrollo corre desde el árbol de trabajo (`scripts/dev-server-guard.mjs`): perdería sus archivos. En su lugar te lo dice.
- **Un script no está aislado.** El ejecutor rechaza un script que toque el sistema de archivos, el proceso o la red fuera del navegador, que tome una captura por su cuenta o que pase una ruta de archivo al navegador, y mantiene la consola del script fuera de la vista del agente; pero eso es una alarma, no un aislamiento; lee un script que vaya a tocar algo sensible.

## Qué comprueban `fix` y `ship`

`fix` y `ship` cambian una rama después de que una persona la miró, así que las reglas que no deben variar están en scripts.

- **Una corrección que QA rechaza se guarda, no se pierde.** Tras los reintentos, `fix` guarda el trabajo en un stash llamado `relevo-fix #<n> iteration <k>` y deja el árbol limpio. El siguiente `/relevo:fix <n>` te lo ofrece de vuelta (el stash existe solo en esa copia del repositorio). Un conflicto al restaurar se detiene y conserva el stash; descartarlo necesita tu confirmación escrita.
- **Una rama que solo tiene la especificación no se "corrige".** `fix` no cambia nada y da `/relevo:go <n> --retry`, que pregunta una vez, borra la rama y construye desde el principio.
- **La lista de tareas se comprueba.** Antes del desarrollador, las únicas tareas abiertas son las correcciones; una empieza por `Test:` (un test de regresión), salvo que todas las correcciones terminen con `(device only)`. Tras QA, no queda ninguna abierta.
- **La especificación se compara con la base antes del archivo.** `delta-check.mjs` aplica al delta del cambio las reglas que aplica `openspec archive` (un requisito ADDED que existe con otro texto, uno MODIFIED que ya no está o que perdería un escenario, un renombrado cuyo nombre viejo falta o cuyo nombre nuevo existe) y solo lee. Un choque detiene `ship` antes de archivar o empujar nada, en una sesión y desde la etiqueta, y volver a poner la etiqueta no sirve hasta que `/relevo:fix` corrija la especificación.
- **`ship` se puede ejecutar otra vez.** Si el cambio ya está archivado en la rama, `ship` sigue desde el merge. Si el archivo deja conflictos solo dentro de `openspec/`, revierte el commit de archivo, trae la rama base y archiva de nuevo, con pushes normales. Un conflicto en código lo detiene.
- **Una aprobación vale para el código que vio.** Una aprobación dada sobre un commit anterior no cuenta; tras el commit de archivo, sigue contando la dada sobre la cabeza registrada al empezar. También sus checks, cuando el commit de archivo no tiene checks propios y solo cambia `openspec/`.
- **El issue debe estar en `pr-open`**, y `ship` nombra si no el comando que falta: `/relevo:review`, `/relevo:go` para un build fallido (él elige qué sigue) o `/relevo:fix` para cambios solicitados. El cambio se valida y no tiene tareas abiertas antes de archivarse.
- **Quién ejecuta `ship`.** Con `review.merger: approver`, un miembro de `team.members` que no sea el autor ni quien escribe la spec (y, en modo `roles`, uno de `team.approvers`). Quien sea elegible pero no aprobó confirma por escrito que no lo hizo.

## Revisar y fusionar sin pull request

Con `tracker: files` no hay pull request, así que los mismos comandos terminan distinto:

- **`/relevo:review <n>`** revisa la rama local del issue contra la rama base, con los mismos pasos. Cuando pasa, registra el resultado con `scripts/ship-local.mjs record-review`; no abre ningún pull request ni elige revisor.
- **`/relevo:ship <n>`** archiva la especificación en la rama y la fusiona con squash en la rama base como un solo commit, después de tu sí escrito. Se detiene sin cambiar nada cuando el issue no se revisó, cuando la rama cambió después de la revisión, cuando el gate de validación no pasó en el commit que se fusionaría, o cuando la rama no se fusiona limpiamente. Borra la rama y su worktree y cierra el issue.

```
node scripts/ship-local.mjs check --issue 3
```

No se sube nada: la fusión existe solo en este repositorio.

## Skills que usa `think`

`/relevo:think` no reimplementa nada: ejecuta directamente skills que ya existen, así que su comportamiento es exactamente el de ellas.

| Skill | Viene de | Papel en `think` |
|---|---|---|
| `openspec-explore` | [OpenSpec](https://github.com/Fission-AI/OpenSpec) (`openspec init`) | explora la idea y el código |
| `grilling`, `domain-modeling` | [mattpocock/skills](https://github.com/mattpocock/skills) | te entrevistan hasta que cada decisión está tomada; `think` las inicia, y solo te pide lanzar una si su autor la reserva para la persona; las entradas de glosario y de registros de decisión que acuerdan se entregan a `issue`, no se escriben |

El plugin no las contiene: lo que se instala es solo el plugin: sus scripts, skills, agents, perfiles de stack y plantillas. Instálalas en tu proyecto (`openspec init` y `npx skills add mattpocock/skills`); si falta una, `think` se detiene y dice cuál. `openspec init` escribe la skill `openspec-explore` en `.claude/skills` del proyecto con OpenSpec 1.x, y en `~/.agents/skills`, para todos los proyectos de tu máquina, con OpenSpec 2.x; añade `--scope project` para dejarla en el repositorio.

Este repositorio sí guarda copias para trabajar en él: las skills y los comandos de OpenSpec bajo `.claude/` (generados por OpenSpec 1.14.1; se refrescan con `openspec update`) y las skills de mattpocock/skills bajo `.agents/skills/`, enlazadas desde `.claude/skills/` (instaladas con `npx skills add`, fijadas en `skills-lock.json`). Sus avisos de licencia están en [NOTICE](../NOTICE).
