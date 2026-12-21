# Configuración

[English](configuration.md) · Español

Relevo lee su comportamiento de un `relevo.yml` por repositorio, en la raíz. `/relevo:init` lo crea y lo actualiza: la configuración rápida escribe valores por defecto (`team.members: []`, `team.spec_writer: null`, `review.mode: none`) y los lista en un bloque "Assumed values"; edita este archivo o ejecuta `/relevo:init --full` para cambiarlos. Nunca pongas en él claves de API ni tokens: van en el almacén de secretos del repositorio.

Valida el archivo con:

```bash
node scripts/validate-config.mjs relevo.yml
```

La plantilla que se distribuye, con un comentario en cada línea, es [templates/relevo.yml](../templates/relevo.yml). Las reglas están en [la especificación](../openspec/specs/configuration/spec.md), escrita en inglés.

| Ajuste | Qué controla | En la plantilla |
|---|---|---|
| `branches.base` | rama de integración: toda rama de construcción sale de ella y su pull request apunta a ella, sea cual sea la rama por defecto del repositorio | `dev` |
| `branches.release` | rama de publicación, que se promueve desde la base en un pull request aparte | `main` |
| `links` | repositorios de los que un issue puede depender con `Depends-on: owner/repo#N`, o a los que puede apuntar con `owner/repo:path` en `Design reference` y `Code pointers` (una lista cerrada); uno privado se lee con el secreto `RELEVO_LINKS_TOKEN`, un token fine-grained con acceso de lectura a issues, pull requests y contenido | ninguno |
| `tracker`, `git_provider`, `platforms` | dónde viven los issues y los pull requests, y las plataformas que se construyen ([Stacks y plataformas](stacks.es.md)); la línea anterior `platform: flutter-android` sigue funcionando | `github`, `github`, una plataforma Flutter para Android |
| `tracker`, `git_provider` (local) | `tracker: files` con `git_provider: local` es un proyecto de una persona sin remoto: los issues son archivos en `.relevo/issues/` y `/relevo:ship` fusiona en local un issue construido. El par debe coincidir y `review.mode` es `none` | `github`, `github` |
| `depth` | `standard` es como trabaja Relevo. `prototype` baja un paso el esfuerzo por defecto del desarrollador y de cada lente, hace que las lentes `spec` y `security` usen `sonnet` por defecto en vez de `opus`, y hace que `/relevo:think` resuelva primero lo que el código y las reglas ya contestan. Nunca quita una lente, baja del piso de `sonnet` de las lentes ni cambia `qa.retries` o el gate de validación, y un valor que escribas bajo `agents` gana; el ahorro viene sobre todo del esfuerzo y de esas dos lentes, no de un modelo más barato en todo | `standard` |
| `team.members` | usuarios de GitHub de las personas que construyen y revisan | vacío |
| `team.spec_writer` | quién escribe las specs; nunca revisa ni mergea | ninguno |
| `team.approvers` | quién puede aprobar, solo se usa cuando `review.mode` es `roles` | vacío |
| `review.mode` | `none` (en solitario), `peer` o `roles` | `peer` |
| `review.merger` | quién ejecuta `/relevo:ship`: `author` o `approver` | `approver` |
| `review.autopilot` | cuánto de la revisión puede conducir el agente: `off` (la persona lo hace todo), `precheck` (el agente recorre las líneas y anota su resultado; la persona confirma cada línea) o `verify` (el agente también puede marcar las líneas que probó con una aserción, un finder semántico, el log o el código de salida de un comando del proyecto; la persona confirma el resto y da el acuerdo). Un destino web necesita `precheck` o `verify`, y la revisión recomienda `verify`; haz commit del ajuste en la rama base | `off` |
| `review.ship_without_ci` | `true` deja que la etiqueta `relevo:ship` fusione un pull request sobre el que no corrió ningún check; `/relevo:ship` se lo pregunta a la persona | `false` |
| `review.allowed_origins` | orígenes web que una revisión conducida puede visitar además de `localhost`, por ejemplo `https://staging.example.com` | `[]` |
| `restricted_paths` | rutas o globs, relativos al repositorio, que ningún agente ni script de Relevo lee, y que se suman a la lista incorporada (`.env` y `.env.*` salvo los archivos de ejemplo (`.env.example`, `.env.sample`, `.env.template`, `.env.dist`), llaves privadas y certificados, archivos de credenciales como `.npmrc` y `.netrc`, configuración de servicios móviles, `secrets/`). Solo suma: no puede quitar una entrada incorporada, un perfil no puede debilitarla, y se rechaza una ruta absoluta o una que salga del repositorio ([Seguridad](security.es.md)) | `[]` |
| `restricted_paths_allow` | nombres que salen de los archivos restringidos, solo `google-services.json` y `GoogleService-Info.plist` (configuración de cliente de Firebase), a cualquier profundidad; cualquier otro valor se rechaza. Un nombre exceptuado puede versionarse y no tiene denegación de lectura; `secrets/` y `*-adminsdk-*.json` siguen restringidos, un perfil no puede definirlo y un `relevo.yml` inválido no exceptúa nada ([Seguridad](security.es.md)) | `[]` |
| `queue.append_only` | rutas o globs, relativos al repositorio, de archivos a los que los issues solo añaden líneas (una lista de navegación, un archivo de traducciones): nombrar uno no hace que dos issues se esperen | `[]` |
| `integration.generated` | rutas o globs de archivos generados (tipos de GraphQL, el lockfile de un generador de código): nunca hacen esperar a un issue, y un conflicto en uno se resuelve ejecutando `integration.regenerate` al fusionar la rama base en un build | `[]` |
| `integration.regenerate` | el comando que regenera los archivos de `integration.generated`, ejecutado desde la carpeta de la plataforma; obligatorio cuando esa lista no está vacía | ninguno |
| `worktree.setup` | comando opcional que Relevo ejecuta en cada worktree que crea (`go`, `review`, `fix`, `ship`), después de las dependencias y antes de cualquier otra cosa; cubre lo que solo el proyecto sabe, como archivos de entorno y puertos. Siempre se lee de la rama base, nunca de la rama de un issue. Sin él, Relevo solo lista por nombre los archivos que tiene el checkout principal y le faltan al worktree nuevo | ninguno |
| `skills.allow_scripts` | nombres de las skills extra que tienen scripts y pueden usarse; una skill con scripts que no está en la lista se deja fuera, y `/relevo:doctor` lo dice | vacío |
| `limits.built_unreviewed_per_person` | issues construidos que una persona puede tener esperando; un issue con una etiqueta `relevo:urgent` válida empieza igualmente | 2 |
| `limits.concurrent_agents` | ejecuciones sin supervisión a la vez | 3 |
| `limits.review_sla_hours` | horas antes de un recordatorio, y el mismo tiempo otra vez antes de escalar | 8 |
| `limits.run_max_turns` | turnos por ejecución sin supervisión: el runner limita al agente principal y Relevo limita a los subagentes juntos al mismo número; `none` apaga el límite (véase la nota sobre apagar los límites de turnos y de costo más abajo) | 100 |
| `limits.run_max_minutes` | minutos tras los cuales una ejecución sin supervisión no inicia más agentes (mínimo 5). Lo que ya está en marcha se corta 10 minutos después ([el tope duro](execution.es.md#cuando-una-ejecución-se-detiene-en-un-límite-o-la-cortan)). Mantenla al menos 5 por debajo del `timeout-minutes` del job de build del workflow go, que es 60 | 50 |
| `limits.building_alert_hours` | horas sin actividad antes de reportar como atascado un issue en `building` ([Dónde corre `go`](execution.es.md)) | 3 |
| `limits.shared_file_wait_hours` | horas que un issue espera por un archivo que otro issue activo o anterior también nombra antes de empezar de todos modos (un entero de al menos 1; [Dónde corre `go`](execution.es.md)) | 24 |
| `limits.run_max_cost` | **obligatorio** con `agent.build: claude` (el valor por defecto); puede coexistir con `limits.run_max_tokens` en equipos con ambas herramientas: dólares por ejecución sin supervisión, o `none` para no tener límite; elige el tuyo | 5 |
| `limits.run_max_tokens` | **obligatorio** con `agent.build: antigravity`; puede coexistir con `limits.run_max_cost` (por ejemplo para correr `/relevo:go <n> --local --agent antigravity` en un repositorio de Claude): tokens por ejecución sin supervisión, que la guardia de ejecución de Relevo hace cumplir porque Antigravity no tiene un límite propio | ninguno |
| `runner.labels` | runner de todos los workflows de Relevo, como lista de etiquetas (`[self-hosted, linux-build]`); `/relevo:init` la escribe en los archivos de workflow y `/relevo:doctor` comprueba que coincidan. Relevo asume que cualquier runner persiste entre jobs, así que no hay un ajuste para eso ([Runners self-hosted](execution.es.md#runners-self-hosted)) | `[ubuntu-latest]` |
| `runner.build_labels` | runner del job de build del workflow `go` solamente, como lista de etiquetas (`[self-hosted, relevo-build]`); los demás jobs siguen en `runner.labels`. `/relevo:init` la escribe en el job de build y `/relevo:doctor` comprueba cada job contra su propio ajuste. El número de runners con estas etiquetas es cuántos builds en la nube corre una máquina a la vez ([Runners self-hosted](execution.es.md#runners-self-hosted)) | ausente: el job de build corre en `runner.labels` |
| `agent.build` | qué agente construye en la nube: `claude`, o `antigravity` (lo que cada uno puede y no puede hacer cumplir está en [Seguridad](security.es.md)) | `claude` |
| `qa.retries` | intentos del desarrollador después de que QA rechaza | 1 |
| `agents.main.model`, `agents.main.effort` | modelo y esfuerzo del agente orquestador principal (opcional; en Antigravity usa `gemini-4-neon` y `high` por defecto, bajado a `medium` con `depth: prototype`) | por defecto de la herramienta |
| `agents.claude.*`, `agents.antigravity.*` | bloques opcionales por herramienta (`main`, `ladder`, `dev`, `qa.*`) para que Claude Code y Antigravity coexistan en un solo `relevo.yml`; si faltan, cae en `agents.*` de nivel superior y luego en los valores por defecto de la herramienta | por defecto de la herramienta |
| `agents.dev.model`, `agents.dev.effort` | modelo (un alias como `sonnet`, un nivel nativo de Antigravity o un identificador completo) y esfuerzo (`low`, `medium`, `high`, `xhigh`, `max`) del agente de desarrollo | Claude: `sonnet`, `high`; Antigravity: `inherit` |
| `agents.qa.<lente>.model`, `agents.qa.<lente>.effort` | lo mismo para cada revisor de QA: `spec`, `security`, `code`, `interface` o `bugs`. Una lente desconocida falla; solo el revisor `bugs` se puede apagar, con `qa.bugs` | Claude: `spec` y `security`: `opus`, `high`; `code` y `bugs`: `sonnet`, `high`; `interface`: `sonnet`, `medium`; Antigravity: `inherit` en las cinco |
| `qa.bugs` | si el revisor `bugs`, que busca defectos de correctitud, puede bloquear: `advisory` (sus hallazgos son notas y nunca bloquean), `blocking` (un hallazgo que marca `CONFIRMED` bloquea, uno `PLAUSIBLE` es una nota) u `off` (no corre) | `advisory` |
| `qa.rules_from` | reglas del proyecto que QA lee en cada ejecución: un archivo o una lista | `CLAUDE.md` |
| `evidence.policy` | `attach_to_pr`, o `local_only` para datos sensibles | `attach_to_pr` |
| `digest.issue` | número del issue donde se publica el resumen diario como comentario; `/relevo:init` añade el workflow del resumen solo si está definido | ninguno |
| `language` | idioma de todo comentario que publica el bot (`en`, `es`): traspasos, cola, consumo y los comentarios sobre una ejecución que falló o fue cortada | `en` |
| `design.images` | `true` descarga una imagen pegada en un issue y se la muestra al modelo (una captura puede mostrar datos de clientes); los archivos que ya están en el repositorio no dependen de esto | `false` |
| `design.system.tokens` | Archivos o carpetas dentro del repositorio con los colores, espacios y estilos de texto (un archivo de tema, un CSS de variables). El paso de interfaz de `think` lee solo estas rutas, o las que confirmes. Cada una debe existir y no ser restringida ni protegida | `[]` |
| `design.system.components` | Carpetas con los componentes reutilizables que una pantalla nueva debe usar | `[]` |
| `design.system.references` | Carpetas dentro del repositorio con capturas o bocetos para mirar | `[]` |
| `trust` | `private-team` o `public` | `private-team` |
| `run.full_output` | `true` imprime en el log de cada ejecución en la nube una versión redactada de la salida del agente y guarda el principio de cada resultado en la transcripción de una ejecución que termina de forma anormal. Puede exponer un secreto que el redactor no conoce, y se rechaza con `trust: public` ([Ver lo que hizo el agente](security.es.md#ver-lo-que-hizo-el-agente)) | `false` |
| `labels` | renombra cualquier etiqueta; las claves son fijas, los nombres son tuyos | `relevo:ready`, `relevo:built`, … |
| `labels.go` | nombre de la petición de build: aplicada a un issue `ready`, pide a la nube que lo construya, y la nube la quita cuando decide | `relevo:go` |
| `labels.local` | nombre de la marca de un build local: un build local la añade junto a `building` y se va con `building`; nadie la aplica a mano | `relevo:local` |

## Plataformas, perfiles y comprobaciones

- Cada entrada de `platforms` tiene un `stack`, un `path` y, para los stacks que los tienen, `targets`. [Stacks y plataformas](stacks.es.md) explica los perfiles que se incluyen.
- El perfil de un stack viene en capas: el archivo `stacks/<stack>.md` del plugin, y después `.relevo/stacks/<stack>.md` de tu repositorio. El tuyo añade texto de higiene, herramientas, skills y comandos que el plugin no tiene; no puede reemplazar un comando del plugin. Hazle commit, porque la nube y tus compañeros lo leen de git.
- Para reemplazar un comando, escríbelo en `platforms.<name>.checks`, a la vista, por ejemplo `analyze: "vendor/bin/pint --test && vendor/bin/phpstan analyse"`. Solo se pueden reemplazar los comandos que nombra el perfil (`analyze`, `test`, `format`).

## El modelo y el esfuerzo de cada agente

QA se compone de cinco revisores (ver [Qué lee cada revisor de QA de un perfil](stacks.es.md#qué-lee-cada-revisor-de-qa-de-un-perfil)), y el agente de desarrollo y cada revisor tienen su propio `model` y `effort` bajo `agents`. Escribe solo lo que quieras cambiar; lo demás conserva su valor por defecto.

```yaml
agents:
  qa:
    security: { model: sonnet }   # el revisor de seguridad con el modelo que de otro modo no usaría
```

- **Las claves**, completas: `agents.dev.model`, `agents.dev.effort`, `agents.qa.spec.model`, `agents.qa.spec.effort`, `agents.qa.security.model`, `agents.qa.security.effort`, `agents.qa.code.model`, `agents.qa.code.effort`, `agents.qa.interface.model`, `agents.qa.interface.effort`, `agents.qa.bugs.model`, `agents.qa.bugs.effort`.
- **El costo de los valores por defecto.** `spec` y `security` usan el modelo más potente (`opus`) por defecto, así que QA cuesta más que cuando era un solo agente con `sonnet`. Para mantener el costo anterior, pon ambos en `sonnet`:
  ```yaml
  agents:
    qa:
      spec: { model: sonnet }
      security: { model: sonnet }
  ```
  Los valores por defecto cambian solo con la evidencia de una evaluación de los revisores sobre defectos sembrados.
- **Un modelo es un nombre, no una lista.** Escribe un alias o un identificador completo; Relevo no lo comprueba contra una lista porque la lista cambia, y el entorno de ejecución rechaza el que no conoce.
- **Ningún ajuste apaga `spec`, `security`, `code` o `interface` ni baja lo que bloquean.** Las excepciones de un proyecto van en su propio archivo de reglas (`qa.rules_from`), que el revisor `spec` ya lee. Toda regla de ese archivo es un requisito salvo que su línea (o el encabezado que la contiene) esté marcada `[advice]`; un hallazgo que cita un requisito como `Rule: <archivo>:<línea> "<sus palabras>"` bloquea, sin importar qué revisor lo escribió. Un hallazgo que cita una línea `[advice]` es solo una nota cuando su texto nombra ese consejo; un problema real encontrado por `spec`, `security` o `code` que lleva una línea de consejo al lado sigue bloqueando.
- **El revisor `bugs` tiene un modo propio.** Busca defectos que tienen una entrada, un estado o un actor concretos que fallan, y marca cada hallazgo `CONFIRMED` (muestra la entrada y la línea) o `PLAUSIBLE` (lo decide un hecho fuera del diff). Con el valor por defecto `qa.bugs: advisory` sus hallazgos te llegan como notas en la entrega y nunca cambian el resultado de una ejecución, así que una compilación que pasaba antes sigue pasando. `blocking` deja que un hallazgo `CONFIRMED` devuelva el trabajo al desarrollador; `off` quita el revisor y su costo. No bloquea por defecto hasta que una evaluación sobre defectos sembrados lo respalde ([evaluación de las lentes](lens-evaluation.es.md)).
- **Con Antigravity** se aplican los valores por defecto de Gemini 4: `agents.main` usa `gemini-4-neon` con `effort: high` (`medium` bajo `depth: prototype`), la escalera de `auto` es `[flash_lite, flash, pro, inherit]`, y `dev` junto con las cinco lentes de QA usan `inherit` (con piso `auto` de QA en `inherit`). Pon las diferencias de cada herramienta en `agents.claude` y `agents.antigravity` para que ambas coexistan sin conflicto. `/relevo:doctor` y `/relevo:init` avisan solo de los campos que Antigravity no aplica (`effort` por subagente, IDs de modelo fuera de los niveles nativos de `invoke_subagent`, o conflictos de sufijo de esfuerzo en `agents.main`) mientras confirman que `agents.main` y los niveles válidos están activos.

### Elegir el modelo de cada issue: `auto`

Un rol puede ser `auto` en lugar de un nombre de modelo. Entonces un script (`scripts/model-plan.mjs`, que `go` ejecuta una vez antes del primer lanzamiento) escoge su modelo según el issue, entre un piso y un techo; el agente principal no decide nada.

```yaml
agents:
  ladder: [haiku, sonnet, opus]     # el orden de los modelos, de menor a mayor (es el valor por defecto)
  dev:
    model: auto
    ceiling: sonnet                  # opcional: el modelo más alto que auto puede usar para este rol
    floor: haiku                     # opcional: el más bajo que puede escoger por tamaño
  qa:
    spec:
      model: auto
```

- **La escalera** es solo un orden. Relevo no comprueba los nombres contra una lista de modelos; un modelo nuevo es una línea más en `agents.ladder`.
- **El rango.** Sin `ceiling` es el modelo por defecto del rol (desarrollador `sonnet`, spec y security `opus`, code, interface y bugs `sonnet`), y sin `floor` es un escalón más abajo. Una lente de QA nunca queda por debajo de `sonnet` por defecto (la evaluación de lentes no aprobó `haiku` para `code` e `interface`, `docs/lens-evaluation.md`); escribe un `floor` para bajar más. Así `auto` no puede costar más que los valores por defecto salvo que subas un techo.
- **La puntuación.** El tamaño del cambio (tareas pendientes más escenarios del issue: hasta 6 toma el piso, hasta 14 el punto medio, más el techo), subido un escalón cuando el issue permite un archivo de dependencias en `Allow-paths:` o nombra un área sensible para la seguridad (autenticación, credencial, token, contraseña, pago, permiso, secreto, cifrado). La lente de seguridad va a su techo en ambos casos. Si no hay tareas ni escenarios que puntuar, se usa el modelo por defecto del rol. El esfuerzo no se puntúa: sigue siendo el configurado.
- **El issue puede pedir.** Una línea `Model: <nombre>` (desarrollador) o `QA-model: <nombre>` (todas las lentes) se lee solo para un rol en `auto`. Puede elegir cualquier modelo dentro del rango del rol, entre su `floor` y su `ceiling`: un nombre por encima del techo se baja hasta él y uno por debajo del piso se sube hasta él, y el plan lo dice (cada lente de QA con su propio rango); un nombre que no está en la escalera se ignora, y con `trust: public` las líneas se ignoran. Las líneas son parte del texto del issue, así que el hash del issue las cubre. `/relevo:issue` puede proponer una, con su motivo, y la escribe solo si lo confirmas.
- **Un rol que no es `auto`** conserva el modelo escrito, diga lo que diga el issue. `limits.run_max_cost` sigue siendo el tope duro en todos los casos.
- **Las réplicas de una construcción replicada siguen al desarrollador.** Una réplica corre un nombre por debajo del modelo planeado del desarrollador, sin bajar de su `floor`, y solo cuando el desarrollador está en `auto` (ver [Construcciones replicadas](execution.es.md#construcciones-replicadas)). Por defecto el desarrollador está escrito, `sonnet`, así que cada réplica corre entonces en `sonnet` y replicar no ahorra nada: pon `agents.dev.model: auto` para tener réplicas más baratas. Un cambio pequeño ya se planea en el piso, y entonces una réplica tampoco tiene nada más barato.
- **El comentario dice qué se usó.** El comentario de uso de una corrida lista, para cada rol, el modelo, el esfuerzo, si vino de la configuración, de `auto` o del issue, y por qué. Si el plan no se puede hacer, `go` usa la configuración y lo dice.
- **Un reintento sube un escalón.** Cuando la puerta está en rojo o QA rechaza el trabajo y el desarrollador corre otra vez en modo fix, un desarrollador en `auto` sube un nombre en `agents.ladder` (`haiku` a `sonnet`, luego `opus`) y nunca pasa de su `ceiling`. Un desarrollador cuyo modelo está escrito en `relevo.yml` se queda en él, y las lentes no suben. Con el techo por defecto (`sonnet`) un reintento nunca cuesta más que los valores por defecto; sube `agents.dev.ceiling` para permitir un reintento en `opus`. El comentario dice cada paso.

## Qué significan los límites

- `limits.run_max_cost` es obligatorio cuando `agent.build` es `claude`, y `limits.run_max_tokens` es obligatorio cuando `agent.build` es `antigravity`. Ambos pueden coexistir en un mismo `relevo.yml` (el inactivo se valida si está presente, así que un repositorio de Claude puede fijar `limits.run_max_tokens` para correr `/relevo:go <n> --local --agent antigravity`). Con una clave de API de Anthropic, `run_max_cost` es un tope real de gasto por ejecución; con un token de suscripción el costo que reporta el log es nocional, así que es una red de seguridad contra una ejecución descontrolada.
- Con `agent.build: antigravity`, la guardia de ejecución de Relevo hace cumplir `limits.run_max_tokens` porque Antigravity no tiene límite de costo propio, y la cuota y el presupuesto del proyecto de Google Cloud dueño de `GEMINI_API_KEY` son el tope que de verdad se cumple. `trust: public` todavía no se acepta con él.
- `limits.run_max_turns` es el control principal con una suscripción, junto con un `limits.concurrent_agents` bajo: la cuota la comparten todas las ejecuciones y el uso interactivo de la cuenta.
- **Apagar los límites de turnos y de costo.** Un build que va bien puede cortarlo su límite de turnos o de costo, y reanudarlo cuesta más. `limits.run_max_turns: none` y `limits.run_max_cost: none` (la palabra, nada más: un valor vacío conserva el valor por defecto, y `0` o cualquier otra palabra se rechaza) los apagan, juntos o uno por uno, con cualquier credencial. La ejecución arranca entonces sin `--max-turns` ni `--max-budget-usd`, la guardia de los subagentes no se detiene por turnos y, con Antigravity, la guardia de ejecución no se detiene por pasos; el límite de tiempo `limits.run_max_minutes`, `limits.run_max_tokens` y la cuota de la cuenta siguen deteniendo una ejecución, y ninguno acepta `none`. Los valores por defecto no cambian: `/relevo:init --full` hace una sola pregunta, con límites o sin límite, y sugiere sin límite para un token de suscripción y con límites para una clave de API; la configuración rápida (`/relevo:init`) no pregunta y aplica esa sugerencia (100 turnos y 5 USD con una clave de API, `none` y `concurrent_agents: 1` con un token de suscripción). Con una clave de API y `limits.run_max_cost: none` una ejecución no tiene tope de gasto, y `/relevo:doctor` lo advierte. El workflow de la nube lee ambos límites de `relevo.yml`; un workflow go instalado por una versión anterior conserva los números escritos en él hasta que `/relevo:init` lo actualice.
- **Dos topes de turnos, no una suma.** El runner cuenta contra `--max-turns` solo los turnos del agente principal. Relevo cuenta a los subagentes: cuando cada uno termina, `go` registra sus llamadas a herramientas desde el bloque de uso que cierra su reporte (sus turnos son las llamadas más uno), y antes de lanzar el siguiente agente (el desarrollador otra vez, o la siguiente lente de QA) consulta a `run-budget.mjs`. Cuando los turnos de los subagentes juntos llegan a `limits.run_max_turns`, o la ejecución lleva `limits.run_max_minutes`, no empieza otro agente y la ejecución toma la ruta de fallo con la razón `run limit reached`, con el nombre de los agentes que no corrieron. El guardia detiene una ejecución solo con una cifra que puede leer; un agente que ya está corriendo no se detiene a la mitad. El comentario sobre la ejecución sigue diciendo cuándo el total de turnos pasó el límite.
- **El trabajo no se pierde en un límite.** Cuando `go` se detiene en un límite, hace commit del trabajo como `wip: stopped by limit (#N)` y lo sube a la rama del issue, y `/relevo:go <n> --resume` continúa desde ahí. Cuando el runner corta al agente (el límite de turnos o de costo del runner) o el job se cancela o vence, un paso del workflow go que siempre corre hace lo mismo con el árbol de trabajo que queda, con los mismos escaneos de cualquier commit (rutas protegidas, archivos restringidos, marcadores, credenciales); nunca fuerza un push y no sobrescribe nada: solo empuja un fast-forward de lo que hay en el remoto, y deja intacta una rama remota con commits que esta ejecución no tiene.
- Una ejecución que alcanza un límite de turnos, de minutos o de costo se detiene y el issue pasa a `build-failed` con el motivo, y el comentario dice si el trabajo se guardó. [Dónde corre `go`](execution.es.md) tiene el resto.
