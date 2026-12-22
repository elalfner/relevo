# Dónde corre `go`

[English](execution.md) · Español

`go` puede construir un issue en la nube, en la máquina de una persona o en las dos. No hay un ajuste para eso en `relevo.yml`: sale de lo que está instalado, de qué secreto existe y de una variable del repositorio. Esta página explica cada pieza y qué significa para los límites.

## Los tres lugares

- **Ambas** es el valor por defecto: el workflow de `go` está instalado y existe un secreto del modelo, así que la etiqueta `go` en un issue `ready` inicia una construcción en la nube, y cualquiera puede ejecutar `/relevo:go <n>` en su máquina para otro issue aprobado. La etiqueta `ready` sola es la aprobación y no inicia nada: cuál de los dos construye un issue depende de lo que una persona hace con él, la etiqueta `go` se lo pide a la nube y el comando `go` construye en la máquina donde se ejecuta.
- **Solo nube** es lo mismo, con personas que eligen no construir a mano. Úsalo para construir sin que nadie espere.
- **Solo máquinas**: `/relevo:init` no agrega los workflows de `go` ni de la cola. Cada persona construye con su propia sesión de Claude y su cuota, sin ningún secreto del modelo en el repositorio.

## Qué rama lee la nube

Un evento de etiqueta ejecuta los workflows de la rama por defecto del repositorio, y esos workflows hacen checkout de esa rama, así que la nube también lee `relevo.yml` de la rama por defecto. Una construcción en tu máquina lee en cambio el `relevo.yml` de tu copia de trabajo.

Dónde empieza una construcción no depende de la rama por defecto: la rama de un issue siempre sale de `origin/<branches.base>`, en la nube y en una máquina, y su pull request apunta a la rama base.

Con `main` como rama por defecto y `dev` como base, una construcción sigue partiendo de `dev`, pero un cambio a `relevo.yml` o a un workflow en `dev` llega a la nube solo después de promover `dev` a `main`. Si la rama base es la rama por defecto, esos cambios aplican en cuanto se fusionan en ella, y un pull request con `Closes #<n>` en su descripción cierra también el issue. `/relevo:doctor` avisa cuando el `relevo.yml` de la rama por defecto difiere del de la rama base.

## Pausar la nube sin un pull request

Pon la variable del repositorio `RELEVO_CLOUD_GO` en `off` (Settings > Secrets and variables > Actions > Variables). Entonces una etiqueta `go` no inicia nada y la cola no despacha nada. La etiqueta queda en el issue como una petición pendiente, y el issue sigue en `ready`, que un build local todavía puede tomar. Borra la variable, o pon otro valor, para reanudar: la cola atiende las peticiones hechas durante la pausa en su siguiente evaluación (una etiqueta `go` de más de 15 minutos que nada atendió), sin poner nada otra vez; ejecuta a mano el workflow de la cola para atenderlas de inmediato. Tiene que ser una variable y no un archivo porque un evento de etiqueta ejecuta los workflows de la rama por defecto, así que un cambio en un archivo necesitaría antes un pull request.

Construir a mano con la nube encendida no necesita pausa: un build local no pone ninguna etiqueta que arranque la nube, reclama el issue con `building` y `local`, no ocupa lugar de `limits.concurrent_agents` y nunca pone un issue en la cola de la nube (un build que tendría que esperar dice por qué y deja las etiquetas como estaban). Puede tomar un issue `queued`; uno `blocked` se rechaza.

## Cuando la nube no tiene credencial

Un repositorio con el workflow de `go` pero sin `ANTHROPIC_API_KEY` ni `CLAUDE_CODE_OAUTH_TOKEN` no falla. Se quita la etiqueta `go`, el issue se queda en `ready` y un comentario dice que la nube no está configurada, nombrando `/relevo:go <n>` para una ejecución local y los dos secretos para la nube. `/relevo:doctor` lo advierte.

## Dos credenciales

| | Clave de API | Token de suscripción |
|---|---|---|
| Secreto | `ANTHROPIC_API_KEY` | `CLAUDE_CODE_OAUTH_TOKEN` (de `claude setup-token`, quitándole todos los espacios en blanco) |
| `limits.run_max_cost` | un tope real de gasto | solo un tope nocional |
| Control principal | el costo | `limits.run_max_turns` y un `limits.concurrent_agents` bajo |
| Cuando se agota | un error del proveedor | se acaba la ventana de uso de la cuenta |

- Con una suscripción la cuota se comparte entre todas las ejecuciones y el uso interactivo de la cuenta dueña del token, por eso `/relevo:init` pone `limits.concurrent_agents` en 1.
- El modo se deduce del nombre del secreto. Si existen los dos, `/relevo:doctor` avisa y dice cuál usa el workflow.
- El secreto y la línea de credencial de `relevo-go.yml` (la que no está comentada) deben ser del mismo modo. Si solo existe un secreto y el workflow pasa el otro, una construcción en la nube se detiene sin credencial, así que `/relevo:doctor` avisa antes de la primera construcción y dice qué línea poner. `/relevo:init` cambia esa línea por ti, y respeta una que ya cambiaste.
- Lee los términos vigentes de Anthropic sobre el uso automatizado de una suscripción, y el README de `claude-code-action`, antes de apoyar a un equipo en un token de suscripción. Relevo no los juzga; `/relevo:doctor` deja un recordatorio de una línea.

## Qué instala el build

El agente del build carga el plugin de Relevo del paquete que el job desempaca en la versión que fija `RELEVO_VERSION` (`--plugin-dir` en `claude_args`), no de un marketplace: una sola versión fijada decide los scripts y las skills, no se clona nada del repositorio del plugin, y un repositorio de plugin privado no necesita `RELEVO_PLUGIN_TOKEN`. Un workflow copiado de una versión anterior todavía añade el marketplace; `/relevo:init` lo actualiza. El job de build del workflow `go` instala el toolchain del stack de la plataforma del issue, para que el agente y QA puedan ejecutar las comprobaciones de tu proyecto: Flutter con `subosito/flutter-action` y PHP con Composer para Laravel con `shivammathur/setup-php`. Cada paso está protegido por el stack, así que solo corre el del issue. Vue solo necesita Node, que el job ya tiene. Cambia las versiones y la caché en `relevo-go.yml` según tu proyecto. Instalar las dependencias lo añades tú (`npm ci --ignore-scripts`, `composer install --no-scripts`), porque el gestor de paquetes y el lockfile varían. `/relevo:doctor` falla cuando una plataforma Flutter o Laravel no tiene un paso activo, porque cada build en la nube fallaría en QA después de gastar la ejecución. Como segunda guarda, el job de build comprueba, justo antes de que empiece el agente, que cada herramienta que lista el perfil de la plataforma (`flutter`; `php` y `composer`) esté en el path del runner. Si falta alguna, no se gasta ningún turno del modelo: el issue pasa a `relevo:build-failed` con un comentario que nombra las herramientas que faltan y dice que actives el paso del toolchain y luego pongas `relevo:go`, que vuelve a construir un issue `build-failed` sin rama.

## La puerta de validación y su recibo

Antes de que empiece cualquier revisor, un script (`scripts/validation-gate.mjs`) ejecuta una sola vez las comprobaciones que no necesitan juicio: los comandos `analyze` y `test` del perfil del stack desde la carpeta de la plataforma, el escáner del diff para marcadores temporales y credenciales, y la comprobación de archivos restringidos. Imprime `green`, `red` o `could-not-run`, y ningún agente lo ejecuta. Una puerta `red` vuelve al agente de desarrollo con el final de la salida que falló y gasta uno de sus intentos; una puerta `could-not-run` (falta una herramienta) termina la ejecución con «automated validation could not run» y nombra la herramienta, porque el agente de desarrollo no puede instalarla.

La puerta escribe un **recibo** en `.relevo-receipt/` dentro de la carpeta de trabajo. Git ignora esa carpeta, así que el recibo nunca está en el diff ni en un commit. Guarda un hash del diff contra la rama base (sin los archivos generados del perfil), el commit base, cada comando con su código de salida, su duración y los últimos 4.000 caracteres de su salida (con una marca que dice cuánto se omitió), y el estado. Antes de que empiece cada revisor, `scripts/receipt-check.mjs` recalcula el hash del diff tal como está ahora; si un archivo cambió desde que se escribió el recibo, o el estado no es `green`, no empieza ningún revisor y la puerta se ejecuta otra vez.

El recibo protege contra una omisión o un error: un revisor no puede empezar sobre código cuyas comprobaciones no se ejecutaron. No es una defensa contra un agente que escribe un archivo falso; las barreras del commit siguen siendo las que obligan.

Un comando que dura minutos no depende del límite de 2 minutos que la herramienta del agente pone a un comando en primer plano: `scripts/long-run.mjs` lo ejecuta en segundo plano con un registro y un estado (`start`, luego `wait` o `status`, que imprimen una línea: `running`, `passed`, `failed` o `interrupted`), y la salida va directamente al archivo de registro, así que sigue legible si el trabajo se corta. `go` ejecuta la puerta con él, y el desarrollador ejecuta con él la suite completa como la comprobación `test` del perfil (el comando sale del perfil, no del agente). Cuando esa ejecución pasa sobre un diff que no cambió mientras corría, la puerta no vuelve a ejecutar la suite y el recibo marca el comando como `reused`, con los segundos que tardó cuando se ejecutó. La clave de reutilización es el hash del diff, el comando y la carpeta de la plataforma; una comprobación que alguna vez falló con esa clave se ejecuta siempre de nuevo, así que reutilizar nunca oculta un resultado rojo, y ninguna opción registra un resultado sin ejecutar el comando. El registro es `.relevo-receipt/checks.json`: como el recibo, es una comodidad en la carpeta de trabajo, no un límite de seguridad, y el CI de la pull request vuelve a ejecutar las comprobaciones. Los revisores leen los resultados del recibo y nunca ejecutan las pruebas. La clave cuenta como parte del diff los archivos que git aún no sigue y no ignora, así que un archivo nuevo no rompe la reutilización entre la ejecución del desarrollador y la puerta; una suite que deja archivos nuevos que git no ignora cambia la clave, y la puerta la vuelve a ejecutar (el lado seguro).

## Comprobaciones antes del agente

El job de construcción lee el issue antes de que empiece el agente y se detiene, sin gastar un turno del modelo, cuando falta algo que claramente necesita: una referencia que no se pudo descargar, un archivo o una variable declarados en `External inputs` que no están, o una ruta de la clave `installed:` del perfil del stack que el paso de instalación no creó. El issue vuelve a `needs-spec` (o a `build-failed` si falta la instalación) con un comentario que dice qué falta. La especificación se revisa otra vez al escribirla, antes de cualquier código: una tarea que edita una ruta protegida o agrega una dependencia que el issue no permite detiene la ejecución ahí.

- **Es un paso nuevo del workflow.** Un proyecto lo toma ejecutando `/relevo:init` (actualiza el workflow en su sitio) y subiendo `RELEVO_VERSION`. Un workflow copiado de una versión anterior sigue funcionando sin esta comprobación.
- **Las dependencias necesitan un paso de instalación.** Donde el perfil lista rutas en `installed:`, activa en el workflow el paso de instalación de tu stack (la plantilla trae ejemplos comentados para Flutter y Laravel). Sin él, una ejecución ahora se detiene pronto en lugar de dejar que QA falle tarde.
- **Solo ahorra trabajo.** Las comprobaciones nunca reemplazan las barreras que ya existen; ver [Seguridad](security.es.md).

## Archivos que dos issues comparten

El planificador que usan la cola y `go` retiene un issue que nombra un archivo que otro issue también nombra, hasta que ese otro issue se fusione. Lee solo los cuerpos de los issues, así que no necesita ningún permiso adicional, pero sí lee los issues en `relevo:in-review`, `relevo:pr-open` y `relevo:changes-requested`, además de los que ya leía. El comentario que explica el motivo lleva un marcador oculto con el archivo y el issue: su hora es cuándo empezó la espera, y así se cuenta `limits.shared_file_wait_hours` sin ningún estado fuera del issue.

Antes del traspaso `go` ejecuta `scripts/integrate-base.mjs`: sondea el merge en memoria, mezcla la rama base cuando es seguro y vuelve a ejecutar la puerta. `integration.regenerate` es un comando de shell que se ejecuta desde la carpeta de la plataforma cuando un archivo generado entra en conflicto; viene de tu `relevo.yml`, que revisa una persona, nunca de un issue.

## Acciones fijadas y descargas en caché

Los workflows fijan las acciones que usan para el checkout, Node, la caché, Bun y el token de la App a un commit completo y escriben la versión en un comentario (`uses: actions/checkout@3d3c42e5… # v7.0.1`), de modo que un tag que se mueva no pueda cambiar lo que ejecuta una corrida. Esas versiones corren en Node.js 24; las anteriores imprimían una advertencia de obsolescencia en cada corrida. Un runner self-hosted debe ser lo bastante reciente para ellas (Actions Runner v2.329.0 o posterior). Para subir una versión fijada, lee el commit del release en el repositorio de la acción, reemplaza el commit y el comentario, y ejecuta el workflow una vez. `/relevo:doctor` avisa cuando un workflow todavía usa una acción que corre en Node.js 20 y nunca la edita; `/relevo:init` mezcla el texto nuevo y conserva una versión que elegiste tú.

El job de build instala Bun (`BUN_VERSION`, la versión que `claude-code-action` instala por su cuenta) y OpenSpec (`OPENSPEC_VERSION`) y guarda ambos en la caché, bajo una clave que contiene la versión fijada, el sistema operativo y la arquitectura: subir una versión instala la nueva y no restaura nada de la anterior. Bun se entrega a la acción con `path_to_bun_executable`, lo que evita la descarga que la acción hace en cada corrida, y el job se detiene antes del agente si el binario restaurado no informa `BUN_VERSION`. Las cachés se guardan justo después de la instalación y **antes de que empiece el agente**, nunca cuando termina el job: el agente tiene una shell, y una caché guardada después podría contener archivos que él cambió. Si fijas otro release de `claude-code-action` que necesite otro Bun, cambia `BUN_VERSION` junto con él.

## Runners self-hosted

Los workflows de Relevo corren en `ubuntu-latest` salvo que `relevo.yml` nombre otro runner. Para usar el tuyo, lista sus etiquetas:

```yaml
runner:
  labels: [self-hosted, linux-build]
```

`/relevo:init` pregunta si usas un runner self-hosted y escribe las etiquetas en `relevo.yml` y en cada `runs-on` de los workflows que agrega. `runs-on` se lee antes de que corra cualquier paso, así que un workflow no puede leer `relevo.yml` por sí mismo: el archivo y los workflows tienen que coincidir, y `/relevo:doctor` falla y nombra el archivo cuando no lo hacen (por ejemplo después de editar un workflow a mano, o cuando el workflow de ship viene de una plantilla más nueva). Para cambiar el runner después, cambia `runner.labels` y cada `runs-on`.

Lo que Relevo asume del runner:

- **Tiene `git`, `gh` y `jq`.** Las imágenes de GitHub los traen y la tuya puede que no. El job de build los comprueba junto con las herramientas del stack, y un runner al que le falta una se detiene antes del agente, sin gastar un turno del modelo, con un comentario en el issue que nombra la herramienta. Node lo instala el job.
- **Conserva sus archivos entre jobs.** Relevo nunca pregunta si el runner es efímero, porque no puede comprobar la respuesta. Cada job instala OpenSpec en la carpeta temporal del job, en la versión de `OPENSPEC_VERSION`, no de forma global; la ejecución con Antigravity guarda su binario, su plugin y sus ajustes en una carpeta home del job; y un último paso, que corre aunque el job falle, quita lo que el job agregó al workspace. No limpia el resto del workspace, porque tus propios jobs pueden depender de sus cachés.
- **Los toolchains son cosa tuya.** En un runner self-hosted puedes mantener los pasos de Flutter o PHP de `relevo-go.yml` (instalan el toolchain en cada job) o preinstalar los SDK en la máquina y comentar los pasos; la comprobación del toolchain del job de build pasa de cualquier modo mientras las herramientas estén en el path. `/relevo:doctor` no ve un SDK en la máquina, así que con el paso comentado sigue reportando que el workflow de go no instala ningún toolchain; en ese caso puedes ignorar ese fallo, y conviene anotar por qué quitaste el paso.
- **Antigravity necesita Linux x86-64.** El binario fijado es `linux-x64`.

Un runner con `limits.concurrent_agents: 1` es la misma máquina que corre los checks de tus pull requests, así que un build de hasta 60 minutos los retrasa. Agrega runners con las mismas etiquetas en lugar de subir el límite.

Una construcción de iOS necesita macOS con Xcode, así que una ejecución en la nube para una plataforma iOS necesita `runner.labels` que nombren un runner Mac. `review` es un paso local: la revisión de iOS corre en tu Mac contra un simulador arrancado y nunca en el runner de Linux.

### Varios runners en una misma máquina

Cada proceso de runner ejecuta un job a la vez, así que varios runners en una máquina son la forma de correr builds en paralelo allí. Lo que cada uno guarda aparte y lo que comparten:

| Aparte en cada runner | Compartido por todos los runners de la máquina |
|---|---|
| El workspace (su propia carpeta `_work`) | El home del usuario del runner (`~/.claude` y los archivos que las herramientas guardan allí) |
| `$RUNNER_TEMP`, donde cada job instala OpenSpec y el plugin | Las cachés de paquetes de las herramientas (pub, composer, gradle, npm) |
| La caché de herramientas de las acciones de toolchain | El daemon de Docker |
| La rama del issue (un build por issue) | Los puertos de la máquina |

Un runner registrado con tu propio usuario también comparte `~/.claude` con tus sesiones interactivas de Claude Code. Las escrituras simultáneas en una caché o un archivo de ajustes compartido pueden chocar; no se ha probado aquí. Registrar cada runner con su propio usuario de la máquina, o en su propio contenedor, quita el home y las cachés compartidos. No quita el daemon de Docker ni los puertos.

- **Los builds que pueden correr a la vez** son como máximo el menor entre `limits.concurrent_agents` y los runners libres que pueden tomar un job de build. Cada job de los workflows de Relevo corre en `runner.labels`, salvo el job de build de `go`, que corre en `runner.build_labels` cuando está definido. Cuando los builds comparten los runners de los otros jobs, registra más runners que `limits.concurrent_agents`: con tres runners y un límite de 3, tres builds ocupan todos los runners y retrasan los checks de tus pull requests y los otros workflows.
- **El stack Supabase no se paraleliza en una máquina.** Sus comprobaciones arrancan contenedores en la máquina (mira [Stacks](stacks.es.md)), y dos builds así a la vez pueden chocar en los puertos y en los contenedores. No dejes que dos builds de una plataforma Supabase corran juntos en una máquina, o da a cada runner su propia máquina.
- **`limits.concurrent_agents` no es exacto cuando las puertas se solapan.** La puerta de un issue cuenta los issues con la etiqueta `relevo:building`, y la puerta de un issue no espera a la de otro. Con un solo runner las puertas hacen cola detrás del job en curso y el límite se mantiene. Con dos o más runners, o en los runners de GitHub, dos issues etiquetados a la vez pueden encontrar ambos un hueco libre y arrancar, así que el límite puede superarse en tantos como puertas se solapen. La siguiente evaluación de la cola ve la cuenta real y no arranca nada más hasta que se libere un hueco. Es un límite conocido, no un ajuste.
- **Editar un issue aprobado retira la aprobación al instante.** `relevo-queue.yml` también escucha `issues: edited`, en un job aparte (`withdraw`): cuando el título o la descripción de un issue `ready`, `queued` o `blocked` cambia de verdad, lo haga quien lo haga, quita la etiqueta de ciclo de vida y `go`, y comenta quién editó, quién aprobó y el siguiente paso (leerlo y aprobarlo con `ready`). No lee ningún secreto, no necesita credencial de modelo y `RELEVO_CLOUD_GO` no lo pausa, porque un `go` local sigue leyendo la aprobación. Las etiquetas, los responsables, el hito y los comentarios, o guardar el mismo texto, no cambian nada. Si el job falla, su ejecución falla en Actions y `go` sigue retirando la aprobación al planificar el build. Un repositorio con workflows anteriores lo recibe cuando `/relevo:init` los actualiza. En una máquina, `/relevo:go <n>` en una sesión donde puedes responder, sobre un issue editado después de `ready`, dice quién lo aprobó y cuándo y qué se editó, y pregunta una vez: aprobar el texto actual y construir, o parar (parar, una ejecución donde nadie puede responder, la nube y una sesión en la web retiran la aprobación como antes).
- **La cola arranca cuando termina un build.** Las etiquetas que pone una ejecución usan el token del workflow, y GitHub no inicia ningún workflow por un evento hecho con él; por eso `go` tiene un último job, `requeue`, que lanza `relevo-queue` cuando el build terminó (con éxito, fallido o cortado) y cuando el job ligero falla tras reclamar el issue. Es un job aparte para que solo él tenga `actions: write`; el job que ejecuta el agente no lo tiene. Si el repositorio no tiene `relevo-queue.yml`, avisa y la planificación es el único camino.

### Dar a los builds sus propios runners

Solo un job de Relevo es pesado: el job de build de `go`, que instala un toolchain, ejecuta los agentes y puede durar una hora. Los demás (la decisión de un issue, la cola, la sincronización de etiquetas de una revisión, `ship`, los recordatorios y el resumen) duran segundos o solo esperan. `limits.concurrent_agents` limita los builds de **un repositorio**; nada limita los builds entre repositorios salvo la cantidad de runners que pueden tomar un job de build. Si cuatro runners de un servidor son compartidos por todos los repositorios, allí pueden empezar cuatro builds a la vez, y cada uno ocupa un runner que necesitan los checks de los pull requests y los jobs ligeros.

Para dejar los builds en sus propios runners, etiqueta algunos para ellos y nombra la etiqueta en `relevo.yml`:

```yaml
runner:
  labels: [self-hosted, linux]            # los jobs ligeros
  build_labels: [self-hosted, relevo-build]   # solo el job de build de go
```

`/relevo:init` pregunta, después de que digas que el repositorio usa un runner self-hosted, si los builds tienen runners propios, y escribe las etiquetas en `runner.build_labels` y en el `runs-on` del job de build y de ningún otro. `/relevo:doctor` compara cada job con su propio ajuste e informa de los dos runners. Sin la clave nada cambia: todos los jobs corren en `runner.labels`.

- **La cantidad de runners de build es el límite de la máquina.** Si un runner lleva las etiquetas de build, corre un build en la nube a la vez, entre todos los repositorios que usen esas etiquetas; los demás esperan en la cola del job de GitHub. La cola de Relevo no cambia: sigue despachando hasta `limits.concurrent_agents` y no mira qué runners están libres (eso exige permisos de administración que el workflow no tiene). Un issue reclamado cuenta como `building` mientras espera.
- **Los jobs ligeros pueden quedarse en los runners de GitHub.** Para que tu servidor solo construya, deja `runner.labels` sin definir y nombra el servidor solo en `runner.build_labels`: los jobs ligeros corren en `ubuntu-latest` y la máquina solo hace builds.
- **Los checks de tu proyecto son del proyecto.** Los workflows de tu proyecto (su CI) no son de Relevo y no hay ajuste para ellos. Si corren en las etiquetas del job de build, un build puede ocupar el runner que necesita un check de un pull request: dales etiquetas que el job de build no use. `/relevo:doctor` nombra, como consejo, los workflows que comparten las etiquetas, y no cambia nada.
- **Los runners de una máquina comparten su memoria y sus procesadores** sea cual sea su etiqueta. Las etiquetas separadas deciden qué job toma qué runner; no reservan capacidad, así que dimensiona los runners de build según lo que la máquina pueda construir a la vez.
- **Un build que espera lo dice.** Al reclamar el issue, el comentario de progreso dice que el build espera un runner; cuando un runner toma el job, ese mismo comentario muestra la fase, y los minutos cuentan desde ese inicio, así que la espera no cuenta contra `limits.run_max_minutes`. Pasadas `limits.building_alert_hours`, `/relevo:status` informa que el issue espera un runner, cuánto lleva, y las dos salidas: mirar los runners de build, o construir el issue en una máquina.
- **Un build que ningún runner tomó vuelve a la cola.** GitHub cancela un job que espera demasiado un runner self-hosted: un job puede estar en la cola 24 horas antes de cancelarse automáticamente ([límites de uso de GitHub Actions](https://docs.github.com/en/actions/reference/limits), «Job queue time», self-hosted; leído el 2026-11-17). El job `requeue` devuelve entonces el issue a `queued` con una línea que dice que ningún runner lo tomó, en lugar de cerrarlo como un build fallido, y la cola lo intenta de nuevo. Un build que empezó y luego se cortó se informa como antes.
- **Antigravity** reemplaza bloques dentro del job de build, así que corre donde corre ese job: su runner de build debe ser Linux x86-64, como ya exige su paso.

El código del agente corre con los permisos del usuario del runner, que en tu propia máquina puede llegar a tu red. La barrera es un runner efímero o un contenedor; mira [Seguridad](security.es.md#qué-no-protege). Comprobado en un runner self-hosted: `$RUNNER_TEMP` se vacía entre jobs, pero `claude-code-action` guarda su estado en el home del usuario del runner (ajustes, cachés y las transcripciones de sus sesiones en `~/.claude/projects`), y Relevo no lo borra; límpialo tú si las transcripciones, que contienen lo que el agente leyó y escribió, no deben quedarse.

## Qué reporta una ejecución en la nube

Después de cada ejecución en la nube, un comentario da los turnos, el costo y los tokens que reporta el log del ejecutor del agente (el costo es nocional con una suscripción). Si el log no los tiene, no se publica nada. Cuando el log los tiene, el comentario lista además cada agente (el principal y cada subagente) con su modelo, esfuerzo, turnos, minutos y un costo estimado, y el costo real de cada modelo. El costo de un agente es una parte del costo de su modelo según el lado de entrada ponderado de sus mensajes (los tokens de salida de un mensaje en streaming son una captura previa a que la respuesta esté completa), por eso se escribe "unos"; las estimaciones de un modelo suman su costo real. El marcador oculto lleva las mismas cifras bajo `agents` y `models`, que el resumen diario ignora. Una ejecución que se detuvo porque se alcanzó el límite de uso o el crédito lo dice y dice cuándo se reintentará el issue (ver abajo); cualquier otro fallo conserva el comentario genérico con el enlace a la ejecución. Cuando un rol está en `auto` o el issue pidió un modelo, el comentario también dice, para cada rol, el modelo y el esfuerzo con el que se lanzó, si la elección vino de la configuración, de `auto` o del issue, y por qué (`Models chosen: ...`), y el marcador guarda lo mismo bajo `plan`; una ejecución hecha sin plan de modelos da el comentario de siempre. Cuando el desarrollador subió de modelo en un reintento, el comentario dice cada paso (`The developer went up on a retry: haiku to sonnet on attempt 2 (QA rejected)`) y el marcador lo lleva bajo `escalated`.

Ese mismo comentario lleva un marcador oculto con esas cifras, que el resumen diario suma: termina con una línea como `Uso, últimos 7 días: 3 ejecuciones, 35 turnos, unos $3.75, 1350 tokens.` y dice cuándo el costo es nocional (en todas las ejecuciones, o `nocional en 1 de 2 ejecuciones`). Solo cuentan las ejecuciones de los últimos siete días que dejaron marcador. Las hechas antes de que tu proyecto suba `RELEVO_VERSION` a la versión que escribe el marcador no lo tienen y no se cuentan, y las cifras nunca se deducen del texto del comentario, así que la línea se va llenando durante la primera semana. El resumen sigue sin publicarse cuando nadie espera nada, sea cual sea el uso.

**La parte del agente principal.** Cuando algunas de esas ejecuciones tienen la lista de agentes en su marcador, el resumen añade una línea tras el uso: `Agente principal: unos 55 % del costo y 300 de 420 turnos (3 de 4 ejecuciones).` El agente principal es el orquestador de `go`, que lee el issue, lanza al desarrollador y a los revisores y transmite lo que dicen. Las cifras salen de los agentes que lista el comentario de uso de cada ejecución, y solo cuentan las ejecuciones que los listan (la línea dice cuántas de las ejecuciones de la línea de uso); una ejecución sin la lista se deja fuera, nunca se adivina. El costo de un agente es una estimación, por eso la parte se escribe como "unos", y es una proporción sobre las mismas ejecuciones, así que vale aunque el costo sea nocional. Cuando la parte supera la mitad la línea lo dice: es una invitación a decidir, no una decisión. Las opciones son un modelo más barato para el orquestador, menos turnos para él (menos que leer y transmitir), o dejarlo como está, y ninguna se aplica automáticamente; el plan de modelos elige el modelo del desarrollador y de los revisores, no el del orquestador. Los turnos también importan: el runner cuenta solo los turnos del agente principal contra `limits.run_max_turns`, así que un agente principal con muchos turnos es también el que alcanza ese límite. Una semana de ejecuciones puede ser poco, así que juzga la parte por el número de ejecuciones que cubre.

El mismo marcador guarda también los segundos que tardó cada fase del build (con el intento de cada ciclo de QA) y la clase del resultado: `built`, `inputs`, `policy`, `qa-non-fixable`, `qa-fixable-after-retries`, `conflict`, `limit` (la ejecución se detuvo en un límite o la cortó el ejecutor o el job) u `other` (terminó sin un resultado propio, por ejemplo cuando el agente se detuvo por sí mismo). `/relevo:status` y el resumen diario imprimen una línea como `Resultados, últimos 7 días: 4 construidas, 1 detenidas por entradas faltantes; segundos por fase: desarrollo 1200s, QA 400s; 2 sin registro de fases.` Las ejecuciones hechas antes de que tu proyecto subiera `RELEVO_VERSION` no tienen fases ni clase y se cuentan como `sin registro de fases`. No se guarda nada para esto; la línea se lee de los marcadores cada vez. La fase la anuncia la skill `go`, así que las cifras valen lo que valga ese anuncio. El marcador guarda también, aparte de las fases, los segundos de cada lente de QA con su intento (`spec`, `security`, `code`, `interface`), que anuncia la skill `go` al lanzar cada lente. Una lente dura hasta que empieza la siguiente lente o la siguiente fase, así que su cifra incluye la comprobación del recibo que precede a la siguiente. `/relevo:status` y el resumen diario no las suman; léelas del marcador de la ejecución.

Cuando la puerta escribió un recibo en la carpeta de trabajo, el comentario también lista los segundos de cada comprobación (`Checks of the gate: analyze 12s, test reused (454s when it ran).`), y el marcador los guarda bajo `checks`; el resumen diario ignora esa clave. Una ejecución sin recibo legible da el comentario de siempre.

Todo comentario que publica Relevo sigue `language` de `relevo.yml`, este incluido y los comentarios sobre una ejecución que falló antes de decidir, que terminó sin resultado, que se detuvo en un límite de uso o que fue cortada. Las palabras están en el catálogo de mensajes y los comandos y etiquetas que contienen son los mismos en ambos idiomas. El texto que viene de otro lugar (un hallazgo de QA, el nombre de una rama, el detalle de un commit que la guarda rechazó) se cita tal cual. La única excepción es una ejecución que falla tan pronto que no se pudieron instalar los scripts de Relevo: entonces el workflow publica una sola frase en inglés, para que el issue igual se entere.

Un issue que espera un agente libre recibe un comentario que dice cuántas ejecuciones están activas y qué issues son, cuántos issues van delante y cuánto tardaron las construcciones recientes (la mediana de las últimas diez que ejecutó el workflow `go`, buscadas entre sus últimas 30 corridas, con cuántas hubo). Esas cifras se leen de los issues y de las ejecuciones del repositorio cuando el issue entra en la cola; una cifra que no se puede leer se escribe `desconocido` y no se estima nada. Leer las ejecuciones necesita `actions: read` en el job liviano `decide`, que es de solo lectura; sin él la duración es `desconocido`. El comentario no se actualiza mientras el issue espera.

### Un límite de uso se reintenta solo, y la cuota es visible

Cuando el log de una ejecución en la nube muestra que se alcanzó el límite de uso, la cuota o el crédito de la cuenta del modelo, el último paso del workflow de go no marca el issue como `build-failed`. Lo devuelve a `queued` y publica un comentario que dice cuándo se reintentará, con un marcador oculto (`<!-- relevo:retry ... -->`) que guarda la hora y el número del reintento. La hora es la de restablecimiento que da el evento de límite del log, más un minuto, cuando está en el futuro y a no más de 8 días. Si el log no la tiene, o no es creíble, no se inventa nada: el reintento es tras una espera de 30 minutos, luego 2 horas, luego 5 horas, y el comentario dice que la hora es una espera y no una predicción. Las esperas son mínimas: la cola mira cada 2 horas y después de cada build, así que el reintento empieza en la primera mirada posterior a su hora, que puede ser hasta unas 2 horas más tarde.

- El planificador (la cola y la decisión del workflow de go) no empieza un issue `queued` antes de su hora y no publica nada sobre él. Construirlo en tu máquina con `/relevo:go <n>` salta la espera.
- Solo empieza a la vez un issue que se reintenta tras un límite, y ninguno mientras otro está construyendo: el primero muestra si la cuota volvió. Los demás esperan, y la cola se evalúa cuando termina.
- El reintento tiene un límite: tras 3 reintentos que vuelven a terminar en un límite de uso, el issue queda en `build-failed` y el comentario pide a una persona que lo mire. Un marcador de más de 24 horas es un episodio anterior y no cuenta. Solo cuenta como marcador el comentario de un bot. Si no se pueden leer los comentarios del issue, el paso no puede comprobar el límite y se detiene en vez de reintentar.
- Un reintento nunca descarta trabajo. El issue vuelve a la cola solo cuando el paso de rescate guardó el trabajo (el reintento continúa desde esa rama) o no había; si un escaneo rechazó el trabajo, no se pudo subir o la rama remota tiene otros commits, el issue queda en `build-failed` y el comentario dice qué no se guardó. Todas las protecciones funcionan como en cualquier otra ejecución.
- Cuando la cola inicia varias construcciones en una evaluación, espera 60 segundos entre una y la siguiente (menos si el envío durara más de 5 minutos), para que no lleguen juntas a la cuota. No es un ajuste.
- El comentario de uso añade la cuota que reporta el log: para cada ventana (`five_hour`, `seven_day`, otra) el uso al empezar y al terminar la ejecución, y la hora de restablecimiento cuando el log la da; el marcador la lleva en `quota`. Un log sin esos eventos, como el de un repositorio con clave de API (no tiene ventana semanal), no recibe frase de cuota. Los campos salen de las entradas `rate_limit_event` del log; una cifra que no sea un número de 0 a 1 se omite, y no se estima nada.

Un workflow de go instalado debe ser la versión con este paso (`/relevo:init` avisa de una anterior); uno anterior sigue terminando en `build-failed`.

## Cuando una ejecución se detiene en un límite o la cortan

Una ejecución en la nube tiene cuatro límites (los de turnos y de costo se pueden apagar con `none`; los otros dos no): `limits.run_max_turns` (el runner cuenta al agente principal, Relevo a los subagentes juntos), `limits.run_max_minutes`, `limits.run_max_cost` y el `timeout-minutes` del job de build. Antes de lanzar otro agente, `go` consulta a `run-budget.mjs`, que cuenta los turnos de los subagentes desde el bloque de uso que cierra cada reporte y los minutos desde que la ejecución entró en `planning`. Cuando se alcanzó un límite no empieza otro agente: la ejecución toma la ruta de fallo con la razón `run limit reached`, hace commit del trabajo como `wip: stopped by limit (#N)`, lo sube a la rama del issue y nombra a los agentes que no corrieron. El guardia falla abierto: cuando no puede leer sus entradas lo dice y la ejecución sigue.

**El tope duro.** El límite de minutos impide que empiece un agente; lo que ya está en marcha tiene hasta el tope duro, que es el límite más 10 minutos. En una construcción en la nube nunca es más tarde que 5 minutos antes del `timeout-minutes` del job de build (con los valores por defecto, 55 minutos después de que empiece el job), cuando el workflow instalado es el actual y ese valor se puede leer. Ningún ajuste cambia el margen. Al llegar al tope duro:

- un comando largo (la suite de pruebas, la puerta de validación) se termina junto con los procesos que inició, su estado dice `cut` y no se registra ningún resultado de comprobación;
- las siguientes llamadas a herramientas de un subagente se rechazan, para que escriba su reporte y termine;
- la ejecución toma la misma ruta que en cualquier límite, y el comentario dice qué se cortó.

Un hook del plugin (`hooks/hooks.json`) hace los rechazos, y también rechaza lanzar un agente de Relevo pasado el límite de minutos, así que no depende de que el modelo se acuerde de preguntar. Se ejecuta antes de cada llamada a herramienta de toda sesión con el plugin activado y no dice nada fuera de una construcción en curso. Lo que todavía puede pasar del tope duro es un comando que un subagente haya lanzado en primer plano justo antes, mientras lo permita la herramienta de consola del ejecutor (hasta 10 minutos).

**Lo que ve el desarrollador.** En un build de `go`, cada lanzamiento del desarrollador (build, fix, réplica e integrate) le da la hora UTC del límite de minutos y del tope duro, las mismas que aplica el hook (una ejecución reanudada y un plazo anterior del job ya están contados), cuando la guarda del presupuesto puede leer los límites. Las lentes de QA y el orquestador no las reciben, ni tampoco `/relevo:fix` y `/relevo:review`, que no tienen límite de minutos. Un corte no pierde trabajo: el checkpoint lo conserva y una reanudación continúa desde él, así que al desarrollador se le dice que use el tiempo que tiene y que no cierre antes de tiempo. Usa el reloj solo para decidir si la ejecución completa de las pruebas aún puede terminar antes del tope duro; cuando juzga que no, no la empieza y lo dice en su informe, y la puerta ejecuta las comprobaciones después de todos modos.

Cuando una ejecución en la nube no tiene cifras de uso que reportar (una ejecución cortada puede no dejar ninguna), el comentario de uso dice que el uso se desconoce, por qué, y enlaza la ejecución.

Cuando el propio runner corta al agente (su límite de turnos o de costo) o el job se cancela o vence, la ruta de fallo nunca corre. Un paso del workflow go que siempre corre, **Keep the work of a run that was cut**, mira el issue: si sigue en `building` o `ready` no se registró ningún resultado, así que hace commit de lo que queda en el árbol de trabajo y lo sube, con los mismos escaneos de todo commit de Relevo. Su resultado dice en el comentario qué pasó con el trabajo:

- **guardado**: el trabajo está en la rama del issue; `/relevo:go <n>` continúa el build desde ahí (`/relevo:fix <n>` es para el trabajo que QA rechazó).
- **no guardado**, con el archivo y la razón: se encontró una ruta protegida, un archivo restringido, un marcador temporal o una posible credencial, y no se subió nada.
- **no subido**: se hizo el commit pero falló el push.
- **rama existente**: la rama ya estaba en el remoto, así que no se tocó.
- **nada**: el árbol de trabajo no tenía nada que guardar, (la ejecución está en una rama que no es la del issue y no tiene ediciones). Si la ejecución nunca salió de la rama base, sus ediciones se llevan a una rama nueva del issue y se guardan allí; nunca se hace commit en la rama base. Desde cualquier otra rama, o si la rama del issue ya existe, las ediciones se guardan en una rama aparte `rescue/<rama>` y el comentario lo dice.

Cuando el log del ejecutor dice cuál de sus límites cortó al agente, el comentario lo nombra: el límite de turnos (`--max-turns`) o el de costo (`--max-budget-usd`). Un job cancelado o vencido no tiene ese resultado y conserva el texto general.

El paso de instalación del job (`flutter pub get`, `npm ci`) puede reescribir un lockfile antes de que arranque el agente. El paso «Record the state of the working tree before the agent» guarda una huella de cada archivo que ya difiere del commit, y el rescate y los checkpoints dejan fuera los archivos que conservan ese contenido: si no, el commit seguro rechazaría el lockfile, y con él el trabajo real. `scripts/tree-baseline.mjs list` imprime los archivos que siguen como los dejó la instalación, y QA entrega esa lista a sus lentes para que los dejen fuera del diff y no reporten hallazgos sobre ellos. La comprobación `clean-tree` del preflight que `go` ejecuta primero usa ese mismo registro, así que los archivos que reescribió la instalación no detienen la corrida antes de empezar. Un build local (`go-local.mjs` y el worktree de un `go` interactivo) registra él mismo ese baseline, en su carpeta de estado, justo después de instalar las dependencias del worktree nuevo, así que la comprobación `clean-tree` tampoco lo detiene. Un archivo que el agente cambia después se juzga como cualquier cambio, y un archivo restringido nunca se abre para esto.

Nunca fuerza un push. El job tiene que vivir lo suficiente para que el paso corra, así que mantén `limits.run_max_minutes` al menos cinco minutos por debajo del `timeout-minutes` del job de build (`/relevo:doctor` avisa cuando no es así).

## Checkpoints y reanudación

El desarrollador no construye todo en un solo lanzamiento. `go` divide las tareas pendientes en grupos, uno por sección de `tasks.md` (tres tareas o menos son un grupo), lanza al desarrollador para un grupo a la vez, y después de cada grupo hace commit de los archivos que cambiaron como `wip: checkpoint <k>/<n> (#N)` y sube la rama del issue. El commit lleva el hash del texto del issue como trailer (`Issue-hash:`) y los números de las tareas del grupo (`Relevo-Tasks:`, con lo que una ejecución reanudada encuentra la plantilla de una construcción replicada, porque vuelve a numerar sus grupos) y pasa por el mismo commit seguro de todo commit (rutas protegidas, archivos restringidos, marcadores, credenciales); el push es un fast-forward y nunca se fuerza. Cada lanzamiento empieza con un contexto más corto, y un corte o un límite pierde a lo sumo el grupo en curso. El trabajo que deja una ejecución cuando se corta o se detiene en un límite se confirma como `wip: stopped by limit (#N)` y nombra las tareas que contiene en el mismo trailer: las marcadas en el `tasks.md` del cambio que ningún commit de la rama nombra todavía. Así una plantilla que la ejecución dejó sin terminar también se encuentra por su sección (`replica-plan.mjs template --section K`), y un commit sin tareas marcadas no lleva trailer. El commit tras un rechazo de QA (`wip: rejected by QA`) no nombra tareas.

`/relevo:go <n>` sobre un issue `build-failed` cuya rama se puede continuar (o la etiqueta `go` sobre él, o el flag `--resume`, que lo fuerza) y un issue que vuelve a `ready` terminan en la misma comprobación: cuando su rama existe en el remoto, `go` consulta a `resume-check.mjs`. El planificador la consulta primero para `--resume` y para la etiqueta, por la API cuando no tiene checkout, de modo que una rama que no se puede continuar se rechaza antes de reclamar el issue, con la razón y el paso que corresponde. **Reanuda** desde la rama, construye solo las tareas pendientes y no escribe especificación cuando todos los commits sobre la base son de Relevo para este issue (la especificación, un checkpoint, o el trabajo guardado en un límite), la punta es un checkpoint o un commit de límite con el hash del texto del issue, y el texto no cambió. Cualquier otro caso detiene la ejecución con `branch already exists`, como antes: un commit de una persona, un issue cuyo texto cambió, trabajo que QA rechazó (eso es para `/relevo:fix`), o una rama con solo la especificación. Para empezar de cero, ejecuta `/relevo:go <n> --retry`: pregunta una vez, borra la rama y construye desde el principio.

Una ejecución reanudada registra cuántas tareas estaban hechas al empezar. Si se detiene otra vez en un límite con las mismas tareas hechas, su comentario dice que reanudar de nuevo no ayudará, nombra los límites que hay que subir o la opción de partir el issue, y lleva un marcador oculto con los tres límites vigentes (`<!-- relevo:stalled ... -->`, que solo se lee en un comentario de un bot). Una reanudación (`/relevo:go <n>`, `--resume` o la etiqueta `go`) se rechaza hasta que un límite de `relevo.yml` sea mayor que el registrado; una reanudación que terminó al menos una tarea no escribe marcador.

Los checkpoints quedan en el historial de la rama, porque aplastarlos exigiría un force push; el squash de `/relevo:ship` los quita de la rama base.

## El esquema y cómo se cuentan las tareas

Relevo construye con el esquema `spec-driven` de OpenSpec, el que deja `openspec init`: las tareas están en `tasks.md`, en secciones numeradas, cada tarea con una casilla (`- [ ] 1.1 ...`). Otro esquema puede seguir otros archivos con otra forma, y los grupos y el progreso saldrían mal sin avisar, así que el esquema se comprueba dos veces, antes de gastar un modelo. `go` ejecuta `scripts/schema-guard.mjs` antes de lanzar al desarrollador, y un esquema que no es `spec-driven`, o uno cuyas tareas OpenSpec no sigue, termina la ejecución como `build-failed` con la razón `unsupported schema: <nombre>`; el comentario dice que pongas `schema: spec-driven` en `openspec/config.yaml` (y en el `.openspec.yaml` del cambio si nombra otro), lo fusiones en la rama base y construyas de nuevo. `/relevo:doctor` avisa del mismo problema antes, como una falla de `openspec.schema` cuando el esquema por defecto de `openspec/config.yaml` es otro (y como advertencia cuando su línea `schema:` no tiene un nombre usable).

Las tareas se cuentan como las cuenta OpenSpec, con una sola regla para todos los scripts de Relevo (`scripts/lib/tasks-file.mjs`): un elemento de lista (`-`, `*`, `+`, `1.` o `1)`, con sangría o sin ella) con una casilla que tiene como máximo un marcador es una tarea, y solo `x` (en mayúscula o minúscula, con espacios o sin ellos) significa hecha. Una casilla con otro marcador (`[~]`, `[-]`, `[]`) está sin terminar y sigue contando en el total, una viñeta que es un enlace, o una viñeta sin casilla, no es una tarea, y una tarea dentro de un bloque de código cuenta como cualquier otra. Una prueba compara la cuenta con la que da `openspec instructions apply`, sobre un conjunto de archivos, así que las dos no pueden separarse sin que se note.

## Construcciones replicadas

La especificación escribe la receta en `tasks.md` y un script la verifica (ver también `Pattern:` en [Cómo escribir un issue](issue-format.es.md)):

```markdown
## Replication recipe

- Template: `section 1`          (o `pattern`, o `src/a.vue`, `tests/a.test.ts`)

## 2. Replicas

- [ ] 2.1 [replica] Pantalla de facturas
  - Rename: Orders -> Invoices, orders -> invoices
  - Differences: una columna de total; sin filtro de estado       (o `none`)
```

Cada tarea marcada `[replica]` necesita una línea `Rename:` y otra `Differences:`. `go` construye primero los grupos que no son réplicas, luego pasa el gate y los lentes de QA sobre esa plantilla con sus propios reintentos, y solo después replica. Cada réplica es su propio grupo: un lanzamiento del desarrollador en modo réplica con solo su plantilla, mapa de renombres y diferencias, con el modelo de `replica-plan.mjs model` (un nombre por debajo del modelo planeado, sin bajar de `agents.dev.floor`; el modelo planeado cuando el mismo objetivo falló el gate dos veces; `model-plan.mjs escalate` tras un tercer fallo, o tras el segundo cuando el modelo planeado ya es el más barato, caso en que una réplica no ahorra nada), su propio checkpoint, y el gate antes de empezar la siguiente. Los lentes corren una vez al final sobre toda la rama, así que una construcción replicada los corre dos veces. Los checkpoints, las rutas protegidas, el escaneo de credenciales, la guarda de presupuesto y `limits.run_max_cost` se aplican a una réplica igual que a cualquier otro trabajo, y no se agregó ninguna clave de configuración. `replica-plan.mjs check` valida la receta y `pattern-check.mjs` busca el cambio fusionado de `Pattern:`. Cuando hubo réplicas, el comentario de consumo las lista aparte de los demás agentes (cada objetivo con su modelo, por qué corrió con ese modelo, sus intentos, turnos y un costo estimado, y lo que costaron las réplicas frente al resto de la ejecución), y el marcador las lleva en `replicas`; una ejecución sin réplicas no recibe esa frase.

**Una réplica solo es más barata cuando el desarrollador está en `auto`.** El modelo de una réplica es un nombre por debajo del modelo planeado del desarrollador, y el modelo planeado solo se elige para un desarrollador en `auto` (ver [Elegir el modelo de cada issue](configuration.es.md#elegir-el-modelo-de-cada-issue-auto)). La configuración por defecto escribe el modelo del desarrollador, `agents.dev.model: sonnet`: lo decidió el repositorio, así que cada réplica corre en `sonnet` y replicar no ahorra nada. Para tener réplicas más baratas, pon el desarrollador en `auto`:

```yaml
agents:
  dev:
    model: auto
```

En `auto` el modelo planeado sigue el tamaño del cambio (tareas pendientes más escenarios: hasta 6 toma el piso, `haiku` con el rango por defecto; más toma `sonnet`). Un cambio pequeño ya se planea en `haiku` y sus réplicas no tienen nada más barato que usar (`replica-plan.mjs model` dice que el desarrollador ya está en el piso), mientras que uno mediano se planea en `sonnet` y sus réplicas corren en `haiku`. El comentario de consumo muestra el modelo en que corrió cada réplica y por qué (el motivo que dio `replica-plan.mjs model`, guardado para el informe con `--task` y citado en inglés), que es la forma de comprobarlo.

## Cuando una ejecución se detiene sin resultado

Una ejecución que se cancela (por ejemplo en `timeout-minutes: 60`), agota el tiempo o termina sin resultado no dejaba nada de lo que aprender. Ahora los últimos comandos del agente se escriben, redactados, en el resumen de la página de la ejecución, y el comentario del issue lo dice. Para ver la salida de una ejecución que sí terminó, activa `run.full_output` o lanza `relevo-go` a mano con `full_output` marcado: el log tiene entonces un grupo «Agent output (redacted)». Ambas aparecen cuando termina el paso del agente, no mientras corre, y ninguna existe con `trust: public`. Lo que se imprime y se guarda, y lo que el redactor no puede prometer, está en [Ver lo que hizo el agente](security.es.md#ver-lo-que-hizo-el-agente).

**Un runner que deja de responder.** Cuando un runner propio pierde la conexión con GitHub a mitad de una construcción, ningún paso del job de construcción corre, así que ese job no puede cerrar su propio comentario de progreso. El job `requeue`, que corre en otro runner cuando la construcción terminó como fallida o cancelada, reemplaza entonces el comentario que sigue abierto por una línea que dice que la construcción terminó sin resultado porque su runner dejó de responder, con el enlace a la ejecución. No cambia ninguna etiqueta ni añade comentarios: el issue sigue en `building`, y `status` avisa cuando una construcción no muestra actividad durante `limits.building_alert_hours`. Si todos los jobs del repositorio corren en esa única máquina, `requeue` espera a que vuelva, así que la línea aparece tarde, no nunca.

## Cuánto tarda cada etapa

El resumen termina con una línea que dice adónde se va el tiempo de un issue: la mediana de cada etapa que terminó en los últimos siete días y, entre paréntesis, cuántas fueron. Las cinco etapas siguen las etiquetas del ciclo de vida:

| Etapa en la línea | Desde | Hasta |
|---|---|---|
| puerta | `relevo:ready` (o `relevo:queued`) | `relevo:building` |
| construcción | `relevo:building` | `relevo:built` |
| esperando por ti | `relevo:built` | `relevo:in-review` |
| revisión en dispositivo | `relevo:in-review` | `relevo:pr-open` |
| revisión del compañero | `relevo:pr-open` | el issue cerrado como completado |

- **Solo cuenta el camino normal.** Una construcción que QA rechaza, un issue devuelto a quien escribe la especificación, un bloqueo o una petición de cambios no son una etapa, y los días que pasan ahí no forman parte de ninguna. Un issue construido otra vez tras un fallo suma la construcción que funcionó.
- **Una etapa sin muestras no sale en la línea.** En una revisión en solitario las etapas se saltan y no hay nada que mostrar; un resumen sin ninguna etapa no tiene esta línea, y sigue sin publicarse cuando nadie espera nada.
- **Una etapa cuenta en la semana en que terminó**, por larga que fuera: una revisión que empezó hace nueve días y terminó hace dos cuenta con toda su duración.
- **No se guarda nada.** Los tiempos se leen de los eventos que GitHub conserva de los issues, del más nuevo al más viejo y hasta el final de la semana, y después de los eventos de cada issue que terminó una etapa. Si la lectura falla, el resumen sale sin la línea. Un proyecto recibe la línea cuando sube `RELEVO_VERSION` en `relevo-digest.yml` a la versión que la trae.

## Seguir una ejecución en la nube

Mientras una construcción en la nube corre, un comentario del issue muestra cuánto lleva. Se edita en el mismo sitio, nunca se le añade otro, y se ve así:

```text
Construcción de Relevo en curso: QA (intento 2 de 3)
Tareas: 6 de 9
Grupo 2 de 3
Lleva 7 min
```

- **La fase** es planificación, especificación, desarrollo, QA o entrega. El skill `go` la anuncia al entrar en cada paso, con el número de intento sobre los reintentos permitidos (`qa_retries`) cuando QA rechaza el trabajo y el desarrollo empieza de nuevo. Si no anuncia nada, la fase se deduce del árbol de trabajo, que no distingue QA de un nuevo intento de desarrollo.
- **Las tareas** son las casillas marcadas de `tasks.md` sobre el total. El workflow las cuenta él mismo cada 30 segundos, así que no dependen del agente.
- **El grupo** es el que está en curso, sobre los grupos de la ejecución (`Grupo 2 de 3`), y se muestra mientras la fase es desarrollo. `go` construye las tareas pendientes de a un grupo; el script que las reparte registra cuántos hay y el script que hace el checkpoint de cada uno registra el que acaba de confirmar, así que el grupo no cuesta ningún turno. El desarrollador marca cada tarea en cuanto la termina, de modo que las tareas suben una a una, dentro de un grupo y de un grupo a otro, y una construcción tan pequeña que es un solo grupo muestra `Grupo 1 de 1` con sus tareas subiendo mientras trabaja. Una ejecución reanudada cuenta solo los grupos que le faltan.
- **Los minutos** son minutos enteros desde que empezó la ejecución. Una ejecución cuyos minutos siguen creciendo mientras sus tareas y su fase no cambian está atascada, o en un paso largo: abre la ejecución para leer su log. El comentario solo se edita cuando cambia su texto, más o menos una vez por minuto.
- **Cuando la ejecución termina**, sea cual sea el resultado, el comentario se sustituye por una línea que apunta al resultado (o, si la ejecución no dejó ninguno, lo dice) y enlaza la ejecución. El resultado es el comentario que siempre se publicó.

Muestra la fase y el intento, no lo que hace un subagente dentro de ellos. Una construcción en una máquina no publica ningún comentario en el issue; muestra los mismos datos en esa máquina, como dice [la sección siguiente](#construir-en-tu-máquina). Para tener el comentario de la nube en un proyecto que ya tiene el workflow, pasa el nuevo `relevo-go.yml` por `/relevo:init`, que lo fusiona con tus cambios, y sube `RELEVO_VERSION`; hasta entonces las ejecuciones construyen como antes, sin él. El informe nunca hace fallar una ejecución: si GitHub rechaza una edición, la construcción sigue.

## Construir en tu máquina

```bash
/relevo:go 42 --local
/relevo:go 42 --local --agent antigravity
```

Ejecuta `scripts/go-local.mjs` del plugin, que ejecuta `claude -p "/relevo:go 42"` (o `agy -p` cuando `agent.build: antigravity`, se pasa `--agent antigravity` o se detecta el entorno de Antigravity por `ANTIGRAVITY_AGENT` / `ANTIGRAVITY_CONVERSATION_ID`) en un git worktree separado junto a tu repositorio, así que tus cambios sin commitear no importan, con los mismos límites de turnos y de costo/tokens y las mismas listas cerradas de herramientas que el workflow. Pasar `--agent claude|antigravity` permite a un equipo con ambas herramientas construir en local con cualquiera sin editar `relevo.yml`; una ejecución local con Antigravity verifica que `limits.run_max_tokens` esté configurado antes de crear el worktree. Para un proyecto personal `tracker: files`, `/relevo:init --local` deja elegir `claude`, `antigravity` o ambos y escribe los límites correspondientes. El worktree se borra cuando la ejecución termina bien y se conserva, imprimiendo su ruta, cuando no. `--dry-run` muestra lo que haría.

En una sesión de Claude Code, ejecutar `/relevo:go <issue>` sin `--local` también construye en un worktree propio, así que puedes correr dos a la vez y seguir trabajando en tu checkout. La skill lo crea con `scripts/go-worktree.mjs` (junto a tu repositorio, en `.relevo-worktrees/`, desde `origin/<base>`, el mismo lugar que `--local`), entra en él y construye ahí; ves la construcción en tu sesión. Cuando el issue termina `built`, o una compuerta lo detiene antes de construir nada, el worktree se borra; tras una ejecución fallida se conserva y se imprime su ruta. Si el worktree de ese issue ya existe (otra ejecución lo está construyendo, o una fallida lo dejó) la ejecución se detiene y te dice el comando que lo borra. Dentro de un worktree que ya existe, como el de `--local`, construye donde está. Cuándo usar cada una está en [En la sesión o por separado](commands.es.md#en-la-sesión-o-por-separado). `/relevo:review` sigue corriendo en tu checkout principal; la revisión de un backend Laravel no necesita dispositivo, solo los tests del proyecto y su `vendor/`, y la de una base de datos Supabase necesita la CLI de Supabase y Docker en marcha, y solo toca los contenedores locales.

**Dependencias de un worktree nuevo.** Un worktree nuevo no tiene dependencias instaladas, así que las comprobaciones no podrían correr y la construcción se detendría después de que el desarrollador gastó tokens. Por eso las dos construcciones locales (`--local` y la interactiva) las instalan antes de que corra el desarrollador: cuando falta una ruta que el perfil del stack de la plataforma del issue lista como `installed` (como `node_modules`, `vendor` o `.dart_tool/package_config.json`), Relevo lo dice e instala desde el lock file con el comando congelado de su herramienta y con los scripts de instalación desactivados (`npm ci --ignore-scripts`, `pnpm install --frozen-lockfile --ignore-scripts`, Yarn con `--immutable --mode=skip-build` o `--frozen-lockfile --ignore-scripts`, `composer install --no-scripts`, `flutter pub get`, que conserva las versiones del lock que tu SDK permite: una instalación congelada rechazaría todo lock hecho con otro SDK de Flutter). Solo se instala la plataforma del issue; no se instala nada cuando las rutas existen o el stack no lista ninguna. Un `node_modules` que enlaza a tu checkout principal se reemplaza por una instalación propia y tu checkout no se toca. Si la instalación falla, su herramienta no está en la máquina o la carpeta no tiene lock file, la construcción se detiene antes del desarrollador, muestra el error, borra el worktree y no cambia nada en el issue; constrúyelo de nuevo con `/relevo:go <issue>`: sin flags elige cómo sigue un build fallido. Las construcciones en la nube, `fix` y `review` no hacen esto, y Relevo nunca instala una herramienta o SDK que falte.

En sesiones interactivas de chat de Antigravity, ejecutar `/relevo:go <issue>` ejecuta la construcción dentro de un subagente aislado con `Workspace: 'share'`. Esto genera un worktree efímero automático, permitiendo que múltiples chats construyan issues concurrentemente sin colisiones de ramas ni de OpenSpec. La raíz del repositorio se mantiene limpia en la rama base, reservada para el desarrollador y para sesiones interactivas de `/relevo:review` con dispositivos conectados. Al abrir el pull request, `review` devuelve la raíz a la rama base, solo en el checkout principal y solo si ningún otro worktree tiene esa rama; nunca hace fallar la review por ello.

`/relevo:status` lista los issues `ready` asignados a ti que nadie pidió construir, con `/relevo:go <n>` y, donde la nube construye, la etiqueta `go`, y alerta de un issue que lleva `building` sin actividad `limits.building_alert_hours` horas, con cómo reiniciarlo: devolverlo a `ready`, que no inicia nada, y luego pedir el build o ejecutarlo en una máquina. Un build atascado con la etiqueta `local` es un build local, y la alerta dice quién lo inició.

### En una sesión de Claude Code en la web

Una sesión en la web no construye por defecto: su contenedor no tiene límites duros de turnos ni de coste, un build ahí correría con el modelo y el contexto de la conversación, y pueden faltar herramientas del proyecto. `/relevo:go <n>` ahí no construye nada, dice por qué, nombra las salidas (`--here`, la etiqueta `go`, una sesión en tu propia máquina) y hace una pregunta: si poner la etiqueta `go` para que la nube construya el issue. Solo la pone con un sí, a un issue `ready`, con el permiso de `ready`. Donde la nube no puede construir (sin workflow, sin credencial, en pausa), dice que el issue necesita una máquina o la nube, sigue nombrando `--here` y no pone nada. `--local` no funciona en la web, con o sin `--here`: arranca un proceso aparte con límites duros, y el mensaje lo dice y nombra las mismas salidas.

**`/relevo:go <n> --here`** construye en el contenedor de la sesión, para quien trabaja solo en la web y no puede o no quiere usar la nube. Solo lo escribe una persona: ningún comando lo ofrece ni lo añade. El issue debe estar `ready` y su aprobación debe seguir vigente, como en cualquier sesión; el build entonces planifica, reclama (`building` y `local`, para que la nube no lo tome), crea un worktree, construye grupo a grupo, pasa el gate y los cinco lentes de QA, y termina en `built` como cualquier otro. Imprime un aviso, sin pregunta y sin espera: los límites de turnos y de coste no se aplican al agente principal, no hay listas cerradas de herramientas, usa el modelo y el contexto de la conversación, la guarda de presupuesto de los subagentes sigue vigente, y el build depende de que la sesión siga viva. Gasta tu propio uso. Si falta una herramienta del proyecto o no se pueden instalar sus dependencias, no se reclama ni se construye nada y el mensaje nombra la etiqueta `go` y una sesión en tu propia máquina. `--here` con `--resume` y `--retry` se comporta como lo define una sesión web: `--resume` continúa solo si el texto del issue es igual al hash de la rama, y `--retry` se rechaza (pon `ready` de nuevo y ejecuta `go` sin `--retry`). Fuera de una sesión web `--here` se acepta y se ignora, con una línea que dice que no hacía falta.

**Si se pierde el contenedor durante un build con `--here`.** Cada grupo de tareas se sube al terminar, así que los grupos ya hechos quedan en la rama, pero el issue se queda en `building` y `local`, y nada marca el build como detenido. Para recuperarlo, en GitHub quita `building` y `local` del issue y pon `build-failed`, y en una sesión web nueva ejecuta `/relevo:go <n> --here --resume`: continúa desde la rama y construye solo las tareas pendientes, si el texto del issue no cambió. Para empezar de nuevo, borra la rama del issue en la página de ramas del repositorio en GitHub (una sesión web no puede borrarla), quita `building` y `local`, pon `ready` de nuevo y ejecuta `/relevo:go <n> --here`.

`/relevo:review`, `/relevo:fix` y `/relevo:ship` encuentran solos la carpeta del issue, así que dos issues pueden revisarse o corregirse a la vez y nadie abre un worktree a mano. La regla es la misma para los tres, en este orden:

1. **La carpeta donde el issue ya está.** Si la rama, o la revisión abierta, del issue está en una carpeta del clon (un `go` fallido conserva su worktree, por ejemplo), trabajan en esa carpeta.
2. **Este checkout, cuando no está ocupado.** Quien trabaja en un solo issue a la vez no ve ningún cambio.
3. **Un worktree que crea Relevo.** Si el issue no está en ninguna carpeta y este checkout está ocupado (mira [`/relevo:review`](commands.es.md#relevoreview-issue-number---close)), Relevo crea un worktree junto al repositorio, en `.relevo-worktrees/`, instala las dependencias de la plataforma como lo hace `go`, ejecuta el comando de preparación del proyecto si hay uno, trabaja ahí y lo dice en una línea con la ruta. No pregunta.

Si la sesión no puede entrar a esa carpeta (ya corre dentro de otro worktree, por ejemplo), el comando se detiene con la ruta para que la abras ahí y no cambia nada. Si las dependencias no se pueden instalar, o el comando de preparación falla, se detiene, muestra por qué, borra el worktree nuevo y no cambia ninguna etiqueta ni comentario. En Antigravity, `review` y `fix` crean el worktree y se detienen con su ruta, porque una sesión interactiva no puede cambiar de carpeta por sí sola. Cuando el comando te dice cómo iniciar la app de un issue que vive en un worktree, el comando incluye la ruta completa de esa carpeta.

**El comando de preparación.** Una carpeta nueva necesita cosas que solo el proyecto sabe: archivos de entorno, puertos, una base de datos local. Declara `worktree.setup` en `relevo.yml` ([configuración](configuration.es.md)) y Relevo lo ejecuta en cada worktree que crea, para `go`, `review`, `fix` y `ship`, antes que cualquier otra cosa. Siempre se lee de la rama base, nunca de la rama de un issue, porque ejecuta código en tu máquina y una rama o un pull request de otra persona no debe poder cambiarlo. Sin él, Relevo no copia nada (nunca lee archivos de entorno): solo dice, por nombre, qué archivos tiene el checkout principal y le faltan al worktree nuevo.

**Borrado.** Un worktree que creó Relevo se borra cuando `review` o `fix` terminan bien en él y no se perdería nada, y lo borra `ship` después del merge cuando corre en esa máquina. "No se perdería nada" significa: ningún cambio sin confirmar ni archivo sin rastrear, cada commit en el remoto o en un pull request fusionado (en un proyecto sin remoto los commits quedan en la rama local), y ninguna revisión o evidencia pendiente. Un worktree con un archivo de entorno u otro archivo restringido que el checkout principal no tiene se conserva y el mensaje lo dice; Relevo los compara por nombre y nunca los abre. Un worktree que Relevo no creó, uno bloqueado y aquel donde está tu sesión nunca se borran. Cuando no se puede borrar, se te dice por qué.

**Limpieza.** Un merge hecho por la etiqueta `ship` corre en un runner y no puede tocar tu máquina, así que `status`, `go` y `review` también borran los worktrees que creó Relevo cuyo issue está cerrado, cuando no se perdería nada, y dicen en una línea cuánto espacio liberaron. Sin red el worktree se conserva y el comando sigue; uno que no se puede borrar se nombra con su motivo y el comando sigue. `go` conserva su propio worktree y lo borra cuando el build termina bien, como antes.

### Qué muestra, limita y gasta cada forma de construir

| | Construcción en la nube | Construcción local (`--local`) | Construcción interactiva (`/relevo:go <n>` en una sesión) |
|---|---|---|---|
| Dónde corre | Un runner del repositorio | Un proceso hijo en tu máquina, en su propio worktree | Tu sesión, en un worktree propio |
| Qué ves mientras corre | Un comentario de progreso en el issue (fase, tareas, grupo, minutos) | Una línea en la terminal cuando cambia la fase, el grupo, las tareas o un agente, y el comando `go-local.mjs status <issue>` | Los subagentes en tu sesión, y el mismo comando de estado desde otra terminal |
| Límites | Los límites de turnos y costo del runner, y la guardia de los subagentes y de los minutos | Los mismos límites y las mismas listas cerradas de herramientas | La guardia de los subagentes y de los minutos; **ningún límite de turnos ni de costo para el agente principal**, que corre con el modelo y el contexto acumulado de tu sesión |
| Qué gasta | La cuenta del secreto del repositorio; el comentario de uso lo dice | Tu propia cuenta; la construcción imprime una frase con los turnos, el costo estimado y los tokens, y los guarda en su estado | Tu propia sesión; nada dice lo que usó la construcción |
| Qué ven los demás | El comentario de progreso y el de uso | Solo la etiqueta `building` | Solo la etiqueta `building` |

Elige la construcción local cuando quieras verla avanzar y acotar lo que gasta: tiene los límites de la nube e imprime lo que usó. La interactiva es la que conviene cuando quieres ver trabajar a los agentes y dirigirlos, y no tiene ningún límite duro.

**Leer el progreso de una construcción en tu máquina.** Una construcción local imprime una línea como `[12 min] desarrollo · grupo 2 de 3 · tareas 3 de 6` cada vez que algo cambia, en el idioma de `relevo.yml`, a partir de los archivos que escriben sus scripts y no del modelo, con cualquiera de los dos agentes. Su estado vive en `.relevo-worktrees/.state/<repositorio>-<issue>/`, junto a los worktrees y fuera de cualquier árbol de trabajo, así que ningún commit lo recoge. Se queda cuando se elimina el worktree y se reemplaza cuando se vuelve a construir el mismo issue en esa máquina. Desde otra terminal:

```bash
node scripts/go-local.mjs status 42
```

Imprime la fase, el grupo, las tareas, los minutos, cuándo cambió el progreso por última vez y, cuando la construcción terminó, cómo terminó y qué usó. Solo lee. `/relevo:status` muestra en una sección las construcciones que corren en esta máquina, y lista sin progreso un build local (`building` con `local`) que no tiene estado aquí, que corre en otra máquina; un build en la nube no está en esa lista, su progreso es el comentario del issue; el estado de otras máquinas no lo ve. La misma carpeta sirve a una construcción interactiva: sus scripts la encuentran desde el worktree, así que `go-local.mjs status` y la guardia del presupuesto funcionan sin ninguna variable. `--local` desde una sesión inicia la construcción en segundo plano, imprime ese comando y termina su turno; la sesión recibe el aviso cuando termina.

**Permisos en una construcción interactiva.** Una sesión con los permisos por defecto pregunta antes de cada comando y cada edición, y una construcción hace cientos. El skill `go` no declara una lista de herramientas propia: aún no está registrado que una sesión la respete, y una lista que nadie comprobó podría permitir una herramienta que la ejecución desatendida rechaza. Hasta que haya una comprobación registrada en `docs/pilot-findings.md`, permite las herramientas a mano, con la misma lista que el workflow (`Bash`, `Read`, `Write`, `Edit`, `Glob`, `Grep`, `Task`) en `.claude/settings.local.json`, o construye con `--local`, que no pide nada. No permitas las herramientas web ni los comandos de descarga, que el workflow rechaza.

### Worktrees desde tu rama base

El botón Worktree de Claude Code crea la rama desde la rama predeterminada del remoto (`origin/HEAD`) y no acepta un nombre de rama. Si trabajas en `dev` y la rama predeterminada es `main`, cada worktree que crea parte de `main`. `go` no se ve afectado: siempre construye desde `origin/<branches.base>`. Poner `worktree.baseRef` en `"head"` parte de tu `HEAD` local, que está desactualizado salvo que el checkout principal esté en la rama base y al día, así que aquí no es la respuesta.

Si quieres que el botón parta de tu rama base, un hook `WorktreeCreate` puede crear el worktree él mismo. Es opcional y Relevo no lo instala. Guarda este script (cambia `dev` por tu `branches.base`) como `~/.claude/hooks/worktree-from-base.sh` y hazlo ejecutable:

```bash
#!/bin/bash
in=$(cat)
name=$(echo "$in" | jq -r .name)
cwd=$(echo "$in" | jq -r .cwd)
common=$(git -C "$cwd" rev-parse --path-format=absolute --git-common-dir) || exit 1
root=$(dirname "$common")
git -C "$root" fetch -q origin dev >&2 || exit 1
git -C "$root" worktree add -q -b "worktree-$name" "$root/.claude/worktrees/$name" origin/dev >&2 || exit 1
echo "$root/.claude/worktrees/$name"
```

Luego regístralo en `.claude/settings.local.json` (hace falta una sesión nueva para que cargue un hook):

```json
{
  "hooks": {
    "WorktreeCreate": [
      { "hooks": [{ "type": "command", "command": "$HOME/.claude/hooks/worktree-from-base.sh" }] }
    ]
  }
}
```

El hook imprime en stdout solo la ruta del worktree; todo lo demás va a stderr. Lo que cede: reemplaza la creación por defecto, así que `.worktreeinclude` ya no se procesa (copia a mano archivos como `.env`) y la rama es `worktree-<nombre>`, no el prefijo de la app. Comprobado con Claude Desktop en una máquina: el botón Worktree ejecutó el hook con `session_id`, `cwd` y `name` como entrada y creó el worktree desde `origin/dev`. La documentación de Claude Code describe el mismo evento para la línea de comandos, que aquí no se probó.

## Con Antigravity

`agent.build: antigravity` hace que la construcción en la nube ejecute `agy` en lugar de `claude-code-action`; el resto del workflow, las compuertas y los reportes son el mismo archivo. El secreto es `GEMINI_API_KEY`, y el límite es `limits.run_max_tokens` en lugar de `limits.run_max_cost`, porque Antigravity no tiene límite de costo: una guardia de ejecución que Relevo lanza alrededor del agente hace cumplir los límites de turnos y de tokens de `relevo.yml`, y la cuota del proyecto de Google Cloud dueño de la clave es el tope que de verdad se cumple. Lo que puede y no puede hacer cumplir está en [Seguridad](security.es.md#qué-agente-construye). `/relevo:init` pregunta qué agente construye y escribe el workflow y `relevo.yml` para él. Las construcciones locales de extremo a extremo (`go-local.mjs --agent antigravity` en `agy 1.5.19` con defaults de Gemini 4), el montaje del runner en la nube, la descarga verificada de la CLI y el reencolado por cuota se verificaron en vivo; una construcción completa en la nube con una `GEMINI_API_KEY` con cuota todavía no se ha completado (`docs/pilot-findings.md`).

## Fusionar con una etiqueta

`relevo-ship.yml` fusiona un issue aprobado cuando una persona le pone la etiqueta `relevo:ship`, con las mismas comprobaciones que `/relevo:ship` y sin modelo, así que no necesita credencial del modelo ni copia local. `/relevo:init` lo añade en cualquier configuración, también cuando `go` corre solo en las máquinas. Como los otros workflows, corre desde la rama por defecto, así que funciona cuando está ahí. La variable del repositorio `RELEVO_CLOUD_SHIP` en `off` lo pausa: la etiqueta no hace nada hasta que borres la variable y vuelvas a poner la etiqueta.

**Los checks del commit de archivo.** Fusionar hace commit de la especificación archivada en la rama y lo sube antes del merge. Un push hecho con el token propio del workflow no lanza ningún workflow, así que ese commit no tiene checks propios. Como solo cambia `openspec/`, cuentan los checks del head aprobado, y el comentario tras el merge lo dice: nombra el commit cuyos checks usó (el commit fusionado, o el head aprobado cuando el commit de archivo no tenía) y dice que el commit fusionado no tenía checks propios, o que sus checks habían terminado y pasaban, al fusionarlo. La misma regla vale para `/relevo:ship`.

**GitHub no ha calculado si se puede fusionar.** Justo después de un push GitHub puede responder que no ha terminado de comprobarlo. La ejecución espera y vuelve a mirar durante unos 90 segundos, sin quitar la etiqueta `relevo:ship`; si el estado no se asienta se detiene, quita la etiqueta y lo dice, y volver a poner la etiqueta lo reintenta.

**Checks que siguen corriendo y una rama base que se movió.** Si lo único que estorba es que los checks del head aprobado no han terminado, la ejecución conserva la etiqueta `relevo:ship` y los espera antes de archivar, y sigue. Toda la espera de una ejecución (estos checks, el estado que GitHub está calculando y los checks del commit de archivo) comparte un solo límite de 30 minutos, que termina dentro del límite de tiempo del job. Un check que falla, un conflicto o una aprobación que falta siguen deteniéndola al instante, y nunca se espera por ellos junto con checks en curso. Si GitHub rechaza la fusión porque otro pull request entró a la rama base un momento antes, la ejecución vuelve a leer el pull request, decide de nuevo e intenta la fusión una vez más; un segundo rechazo la detiene. Cuando una ejecución se detiene por algo que solo necesita tiempo (checks aún en curso al agotarse el límite, un estado que no se asentó, una fusión rechazada dos veces), el comentario dice que volver a poner la etiqueta reintenta; en un conflicto, una aprobación sobre código anterior o un archivo fallido dice qué hacer primero. `/relevo:ship` espera los checks e intenta la fusión una segunda vez en los mismos términos.

**Una especificación que ya no encaja con la base.** Antes de archivar, la ejecución compara la especificación del cambio con las especificaciones principales de la rama. Si un requisito que agrega ya existe, o uno que modifica ya no está, el archivo se detendría, así que la ejecución se detiene antes, sin empujar nada, nombra la capability y el requisito, y dice que volver a poner la etiqueta no sirve hasta que `/relevo:fix` corrija la especificación. `/relevo:review` hace la misma comprobación después de fusionar la base, así que normalmente aparece ahí.

**Cuando la rama base exige checks.** Entonces GitHub se niega a fusionar un commit sin ellos, y la ejecución se detiene antes de archivar, diciendo qué falta. Configura una GitHub App una vez:

1. Crea una GitHub App de tu cuenta u organización (Settings > Developer settings > GitHub Apps), sin webhook, con los permisos de repositorio Contents, Pull requests e Issues en lectura y escritura.
2. Instálala solo en este repositorio.
3. Guarda su App ID como el secret del repositorio `RELEVO_SHIP_APP_ID` y una clave privada generada por ella como `RELEVO_SHIP_APP_KEY`.
4. No añadas la App a la lista de excepciones (bypass) de ningún ruleset: tiene que seguir las mismas reglas que todos.

Con la App, la ejecución sube, fusiona y cierra con el token de la App, así que tu CI corre sobre el commit de archivo, y la ejecución lo espera hasta 30 minutos. Si los checks tardan más, se detiene sin fusionar, y volver a poner la etiqueta sigue desde el merge. La App también vale la pena cuando dependes de workflows que corren con los pushes a la rama base, porque un merge hecho con el token del workflow no lanza ninguno. `/relevo:doctor` dice si hace falta la App y si existen sus secrets.

**Ningún check.** Si no corrió ningún check sobre el código aprobado, la etiqueta se detiene, porque solo la revisión lo respalda y una etiqueta no puede confirmarlo. Ejecuta `/relevo:ship <n>`, que te lo pregunta, o pon `review.ship_without_ci: true` en `relevo.yml`.
