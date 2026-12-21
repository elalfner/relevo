# Stacks y plataformas

[English](stacks.md) · Español

Relevo construye más de un tipo de proyecto. Lo que cambia de uno a otro (los comandos que revisan el código, los errores típicos, las herramientas) vive en un **perfil de stack**, no en los agentes. Esta página explica cómo declarar tus plataformas, qué contiene un perfil y cómo agregar tus propias reglas.

## Declara las plataformas

Cada plataforma tiene un nombre, un stack, la carpeta donde vive y, en los stacks que los tienen, destinos. `relevo.yml` los guarda:

```yaml
platforms:
  app:
    stack: flutter
    path: .
    targets: [android, ios, web]
```

- Un repositorio con una plataforma usa `path: .`. Un monorepo tiene una entrada por plataforma, cada una con su carpeta.
- La línea anterior `platform: flutter-android` sigue funcionando y significa una plataforma Flutter con el destino Android. No pongas las dos.
- Con varias plataformas, cada issue dice para cuál es con una línea `Platform: web` (el nombre es una clave de `platforms`). Con una sola plataforma la línea es opcional. Un issue sin ella, o con un nombre que no existe, regresa a quien escribe la spec. Una funcionalidad que necesita dos plataformas son dos issues, el del front dependiendo del de back con `Depends-on:`.
- `/relevo:init` pregunta todo esto y lo escribe.

## Qué contiene un perfil de stack

Un perfil es el archivo `stacks/<stack>.md` del plugin. Su encabezado lo leen los scripts y su texto lo leen los agentes.

- Los comandos que verifican el código: `analyze`, `test` y `format`.
- Los archivos generados que se dejan fuera del diff que revisa QA.
- Las herramientas que necesita el stack y la que necesita cada destino (en Flutter: `adb` para Android, `xcrun` para iOS, que solo corre en macOS, y nada para la web). La revisión de un destino iOS corre en un iOS Simulator arrancado con `xcrun simctl`, solo de observación; un stack SwiftUI definido en `.relevo/stacks/swiftui.md` recibe la misma revisión.
- Las rutas que existen una vez instaladas sus dependencias (`installed`): Vue lista `node_modules`, Laravel `vendor` y Flutter `.dart_tool/package_config.json`, y Supabase no lista ninguna. El job de construcción las comprueba antes de que empiece el agente y se detiene, sin gastar un turno del modelo, cuando falta alguna (ver [Instalar las dependencias](#instalar-las-dependencias-antes-del-agente)). Un perfil de tu repositorio agrega rutas y nunca quita una.
- Las skills que requiere y las skills extra de cada rol.
- Un texto con la higiene que sigue el desarrollador y lo que QA busca en el diff.

Relevo trae los perfiles `flutter`, `vue`, `laravel`, `supabase`, `nhost`, `node` y `astro`. `/relevo:go` resuelve el perfil de tu plataforma y se lo entrega a los agentes de desarrollo y de QA.

El encabezado también puede decir qué tipo de interfaz construye el stack con `interface: web`, `interface: mobile` o `interface: none`. Sin la clave el stack no tiene interfaz y sus agentes no reciben reglas de interfaz. Flutter es `mobile` (y recibe también las reglas de `web` cuando una plataforma lista el destino `web`), Vue y Laravel son `web`, Supabase es `none`. Un stack que escribes tú en `.relevo/stacks/<stack>.md` declara el suyo con la misma clave. Las reglas y cómo las recibe un agente están en `knowledge/interface/`; un proyecto agrega las suyas en `.relevo/interface.json`, que puede agregar reglas y ejemplos y nunca quitar ni bajar una del plugin (`/relevo:doctor` lo valida y avisa de un intento).

## Los perfiles que trae Relevo

| Stack | `analyze` | `test` | `format` | Destino |
|---|---|---|---|---|
| `flutter` | `flutter analyze --no-pub` | `flutter test --reporter=compact --no-pub` | `dart format` | `android`, `ios`, `web` |
| `vue` | `vue-tsc --build` y luego `eslint . --cache` | `vitest run` | `prettier --write src/` | `web` |
| `laravel` | `vendor/bin/pint --test` | `php artisan test` | `vendor/bin/pint` | ninguno |
| `supabase` | `supabase db lint` | `supabase test db` | `npx prettier --write supabase/` | ninguno |
| `nhost` | `npm run --silent analyze` | `npm run --silent test` | ninguno | ninguno |
| `node` | ninguno | `npm test` | ninguno | ninguno |
| `astro` | `astro check` | `npm run build` | ninguno | `web` |

- El perfil `node` es para scripts probados con `node --test`: no tiene `analyze`, y un proyecto que usa un linter lo añade en su propio `.relevo/stacks/node.md`. El perfil `astro` es mínimo a propósito: los dos comandos, `interface: web` y una sección corta de Verificación, sin notas de higiene para el desarrollo ni para la auditoría por ahora; sus comandos corren desde la carpeta de la plataforma y solo donde esa carpeta existe.
- Los comandos que ejecuta QA nunca reescriben tu código. Importa en Vue: el script `lint` que genera `npm create vue` usa `--fix`, así que el perfil llama a las herramientas directamente (con `npx --no-install`, con las versiones que fija tu proyecto) y no usa `npm run lint`.
- El perfil `flutter` sigue la documentación oficial de Flutter (arquitectura, datos y backend, testing, performance y el servidor MCP de Dart), leída el 2026-10-22. El desarrollo evita, y QA busca en el diff, los errores comunes de layout, el trabajo caro en `build()`, las listas largas sin builder, `Opacity` y los recortes dentro de animaciones, el parseo pesado en el isolate de la UI y `dart:html` (impide compilar a Wasm). Con el servidor MCP de Dart los agentes usan solo las herramientas que no escriben nada (`analyze_files`, `lsp`, `read_package_uris`, y `run_tests` cuando está activo). El perfil no impone una arquitectura: los agentes siguen la que declaren tus reglas, y solo si no declaras ninguna el código nuevo usa las capas de la guía de arquitectura de Flutter. QA solo reporta un hallazgo de arquitectura contra una regla que escribiste. Si tu proyecto exige objetos Command y Result, un paquete de manejo de estado o una estructura de carpetas, escríbelo en tus reglas (`qa.rules_from`).
- El perfil `supabase` implementa *Database-as-Code* para proyectos monorepo (por ejemplo `app` en Flutter y `backend` en Supabase):
  - Todas las pruebas corren de forma hermética contra contenedores temporales en Docker local (`supabase test db` con pgTAP); los agentes de Relevo nunca tocan instancias en la nube.
  - El perfil asigna las skills oficiales de `supabase/agent-skills` (`supabase` y `supabase-postgres-best-practices`) a los roles `dev`, `qa` e `issue`.
  - `dev` mantiene datos de prueba en `supabase/seed.sql` de forma idempotente (`INSERT ... ON CONFLICT DO NOTHING`).
  - Para desplegar a la nube tras mergear un PR, usa la plantilla `.github/workflows/deploy-supabase.yml` (despliegue automático a Staging en `dev` y a Producción con aprobación humana en `main`).

- Cada perfil se ejecutó en un proyecto creado para eso (`npm create vue@latest` con TypeScript, Vitest, ESLint y Prettier; `composer create-project laravel/laravel`). El `analyze` de Vue falla con un error de tipos, un `v-for` sin `:key`, una variable sin usar, un `any` explícito y un componente de una sola palabra, y no falla con `v-html`, un listener que nunca se quita o props copiadas fuera de la reactividad. El `analyze` y el `test` de Laravel fallan con un problema de estilo y con una prueba que falla, y no fallan con una asignación masiva sin protección, una consulta N+1 o una autorización que falta. El texto de cada perfil le dice a QA cuáles de esas debe buscar leyendo.
- Un proyecto que usa `pnpm` o `yarn`, `oxlint` o PHPStan reemplaza el comando en `relevo.yml`, por ejemplo `checks: { analyze: "vendor/bin/pint --test && vendor/bin/phpstan analyse" }`.
- Solo `supabase` exige skills. El perfil `flutter` le da dos skills recomendadas a `dev` y `qa`, y `laravel` y `vue` usan skills solo cuando están instaladas (ver abajo). Para darle al desarrollo o a QA una skill propia (una de buenas prácticas de Laravel, por ejemplo), lístala en `.relevo/stacks/<stack>.md` bajo `skills`.
- Un perfil puede tener una sección `Questions for the issue writer`. `/relevo:issue` hace las preguntas que la idea deja abiertas (en un backend: quién está autorizado y cómo es un error; en todos los perfiles: cuántos elementos o filas tendrá una lista, tabla o colección y si ese número crece); el desarrollo y QA nunca la reciben.
- El perfil `laravel` le dice al desarrollo que pagine una colección que un cliente lee y que puede crecer, y QA busca en el diff un endpoint que devuelve todas las filas de una tabla o relación sin límite ni página. Una colección que el issue declara pequeña y fija no se reporta. Sus preguntas para quien escribe el issue incluyen cuántas filas puede tener la colección y si ese número crece; la respuesta se convierte en una línea `Constraints` que obliga al desarrollo y a QA.
- El perfil `supabase` le dice al desarrollo que lea las filas relacionadas en una sola consulta (una relación embebida, una vista o una función) y no llame al cliente dentro de un bucle, y que le dé un límite o un rango a una consulta sobre una tabla que puede crecer. QA busca ambas cosas en el diff. Sus preguntas para quien escribe el issue piden cuántas filas tendrá cada tabla dentro de un año.

### Usar el perfil `flutter` con las skills oficiales

El equipo de Flutter publica skills y un servidor MCP de Dart para agentes de código ([Get started with AI](https://docs.flutter.dev/ai/get-started), leído el 2026-10-28). El perfil le da dos de esas skills a `dev` y `qa`, `flutter-add-widget-test` y `dart-add-unit-test`, porque cubren cómo escribir las pruebas de una funcionalidad, algo que el texto del perfil no trae. Se recomiendan y nunca se exigen: el perfil funciona sin ellas, `/relevo:doctor` informa la que falta como una nota y `/relevo:init` ofrece la instalación como un comando opcional que confirmas.

| Herramienta | Cómo instalar | Dónde queda |
|---|---|---|
| Claude Code, y el runner en la nube | `npx skills add flutter/agent-plugins --skill flutter-add-widget-test --skill dart-add-unit-test --agent claude-code --copy --yes`, desde la carpeta de la plataforma (`cd app && ...` para `path: app`) | `.claude/skills/` y `skills-lock.json` en esa carpeta, la raíz para `path: .`: haz commit de ambos. |
| CLI de Antigravity | El mismo comando con `--agent universal` | `.agents/skills/` y `skills-lock.json` en esa carpeta: haz commit de ambos. El servidor MCP de Dart necesita una entrada en `.agents/mcp_config.json`: `{ "mcpServers": { "dart": { "command": "dart", "args": ["mcp-server"] } } }`. |
| IDE de Antigravity | Settings, Customizations, Build with Google Plugins, Download junto a "Dart and Flutter" | Dentro del IDE. `/relevo:doctor` no lo ve, así que nunca dice que estas skills faltan allí. |

- **El runner en la nube.** Lee solo lo que tiene commit en la rama base. Haz commit de la carpeta de skills y de `skills-lock.json`. Un plugin instalado en una máquina no llega al runner, y `/relevo:doctor` no lo cuenta como skills instaladas.
- **Qué reciben `dev` y `qa`.** Las skills del conjunto que tienen commit: Relevo le da a cada agente la ruta de su `SKILL.md`, buscando en `.claude/skills/` y `.agents/skills/`, primero en la carpeta de la plataforma y luego en la raíz, así que las skills instaladas para Antigravity también cuentan. Una skill del conjunto sin commit queda fuera de la ejecución, y `/relevo:doctor` informa una nota con su comando. Una ejecución en la nube con estas skills todavía no se probó.
- **Apagar una.** Lístala bajo `skills.disable` en `.relevo/stacks/flutter.md`, por ejemplo `skills: { disable: [flutter-add-widget-test] }`. Solo se puede apagar una skill de las listas del plugin, nunca una de `requires_skills`.
- **Están protegidas.** Una ejecución sin supervisión no puede cambiar las carpetas de skills ni `skills-lock.json`, dentro de la carpeta de cada plataforma igual que en la raíz.
- **Más skills.** `flutter/agent-plugins` trae 25 (también las de Dart). Instala otra con el mismo comando y lístala bajo `skills` en `.relevo/stacks/flutter.md` (ver [Skills extra por rol](#skills-extra-por-rol)); cada una que listes se lee en cada ejecución, y `/relevo:doctor` avisa cuando un rol pasa de 20 KB.
- **El plugin, para trabajar en tu máquina.** `claude plugin marketplace add flutter/agent-plugins`, luego `claude plugin install dart-flutter@dart-flutter`, instala todas y el servidor MCP de Dart en tu Claude Code. Es un extra opcional que se queda en tu máquina, y Relevo no lo cuenta.
- **Reglas.** Un plugin no carga reglas por sí mismo. Si quieres las oficiales, cópialas de la carpeta `rules` de `flutter/agent-plugins` al archivo de reglas de tu proyecto (`qa.rules_from`); `/relevo:init` lo lista como un paso tuyo y nunca escribe tu archivo de reglas.

### Usar el perfil `laravel` con Laravel Boost

Laravel publica su guía para agentes de código con [Laravel Boost](https://laravel.com/framework/docs/boost) (leído el 2026-10-29), una dependencia de desarrollo que instala skills para los paquetes que usa tu proyecto. El perfil usa dos de ellas, `laravel-best-practices` y `testing-best-practices`, solo cuando están instaladas y con commit; cuando no están, no se informa nada. Boost se recomienda y nunca se exige: `/relevo:doctor` informa una nota si falta y `/relevo:init` ofrece la instalación como comandos opcionales que confirmas uno por uno.

- **Instalar.** Desde la carpeta de la plataforma: `composer require laravel/boost --dev`, luego `php artisan boost:install --skills --no-interaction`. `--skills` instala las skills y deja quietos las guías (`CLAUDE.md`) y el servidor MCP, y `--no-interaction` instala para los agentes que encuentra en tu máquina sin preguntar. Boost elige las skills según `composer.json`: un proyecto Laravel 13 nuevo recibió `laravel-best-practices`, `testing-best-practices`, `tailwindcss-development`, `infer-conventions` y `deploying-to-cloud`.
- **Haz commit de lo que escribió.** `.claude/skills/`, `boost.json`, `composer.json` y `composer.lock`. Boost también puede escribir las carpetas de los otros agentes que encuentra (`.agents/`, `.kiro/`), de las que haces commit solo si las usas. La documentación de Laravel dice que los archivos generados pueden quedar fuera de git; para las skills eso las escondería del runner en la nube, que lee solo lo que tiene commit, y `/relevo:doctor` avisa cuando una carpeta de skills la ignora git.
- **Otras skills.** Las de Livewire, Inertia, Flux, Tailwind o Pest aplican solo si usas el paquete y pesan hasta 10 KB cada una, así que el perfil no las lista. Lista las que quieras bajo `skills` en `.relevo/stacks/laravel.md` (ver [Skills extra por rol](#skills-extra-por-rol)).
- **Apagar una.** `skills: { disable: [testing-best-practices] }` en `.relevo/stacks/laravel.md`.

### Usar el perfil `vue` con skills de la comunidad

Vue no publica skills para agentes de código. El conjunto más cercano es [vuejs-ai/skills](https://github.com/vuejs-ai/skills), un proyecto de la comunidad (MIT) que se declara un experimento temprano cuyas skills "pueden ser incompletas por alucinaciones". No es oficial. `/relevo:init` ofrece dos de sus skills, `vue-best-practices` y `vue-testing-best-practices`, como instalación opcional, y el perfil se las da a `dev` y `qa` solo cuando están instaladas. `/relevo:doctor` no dice nada cuando faltan.

- **Instalar.** `cd <carpeta de la plataforma> && npx skills add vuejs-ai/skills --skill vue-best-practices --skill vue-testing-best-practices --agent claude-code --copy --yes`. Escribe `.claude/skills/` y `skills-lock.json` en esa carpeta: haz commit de ambos. Los archivos son Markdown sin ningún script (comprobado el 2026-10-29).
- **Lo que cuestan.** `vue-testing-best-practices` es un índice de 2 KB cuyas referencias se leen según el síntoma. `vue-best-practices` pesa 10 KB y le dice al agente que lea cuatro archivos de referencia (34 KB) en cada tarea de Vue, así que suma unos 44 KB de lectura a cada ejecución de `dev` y de `qa`. Apágala si es demasiado.
- **Apagar una.** `skills: { disable: [vue-best-practices] }` en `.relevo/stacks/vue.md`.
- **El checklist está en el perfil, no en una skill.** El texto del perfil trae los puntos de seguridad, rendimiento y pruebas de la documentación de Vue que se pueden leer en un diff: una plantilla armada con texto del usuario, `innerHTML`, una prop compartida que cambia para todos los ítems de una lista, un snapshot como única aserción, y otros.

### Usar el perfil `supabase` en un repositorio

- **Estructura.** Los comandos del perfil corren desde la carpeta de la plataforma, y la CLI de Supabase busca `supabase/config.toml` dentro de ella. Una plataforma `backend` con `path: backend` contiene entonces `backend/supabase/` (`config.toml`, `migrations/`, `tests/`, `seed.sql` y `functions/` si usas funciones edge). Deja la app en su propia carpeta (por ejemplo `app/`, una plataforma Flutter con `path: app`): una plataforma cuya carpeta es `.` no tiene restricciones, así que un issue para ella podría cambiar la carpeta de la base de datos, mientras que con dos carpetas Relevo rechaza un cambio fuera de la plataforma del issue.
- **Una sola línea de migraciones.** La CLI aplica `supabase/migrations/` en un único orden. Agrupa por módulo con el nombre del archivo (`<timestamp>_<modulo>_<cambio>.sql`) y por carpeta en `tests/` y en los archivos de semilla (`[db.seed] sql_paths` en `config.toml`), no con un conjunto de migraciones por módulo.
- **Desde un proyecto remoto existente.** Ejecuta `supabase init` en la raíz de la plataforma, `supabase login`, `supabase link --project-ref <id>` y `supabase db pull`. El pull escribe `supabase/migrations/<timestamp>_remote_schema.sql` como migración base y la registra como aplicada en el proyecto enlazado. Lee ese archivo antes de commitearlo: puede traer sentencias inesperadas, como quitar una extensión que el stack local activa por defecto. Escribe `supabase/seed.sql` a mano en vez de volcar datos de producción.
- **Un segundo proyecto (staging y producción).** El pull marca la migración base como aplicada solo en el proyecto que enlazaste. Antes de que `supabase db push` corra contra el otro proyecto, aplica allí la base o márcala como aplicada, o el push intentará crear lo que ya existe. `templates/deploy-supabase.yml` publica en staging desde la rama base y en producción desde la rama de release, y no hace nada hasta que cambia `supabase/migrations/`.
- **El build en la nube.** La plantilla de `relevo-go.yml` instala la CLI de Supabase para una plataforma Supabase, y el runner de GitHub ya trae Docker. `/relevo:doctor` falla si el workflow no tiene un paso de Supabase activo. Copia `relevo-go.yml` otra vez si tu workflow es anterior.

Esta sección sigue la documentación de Supabase (guías de flujo de desarrollo local y de la CLI) leída el 2026-10-27. Describe la CLI de Supabase, no el comportamiento de Relevo; revisa las guías si un comando difiere en tu versión.

## Agrega tus propias reglas

| Capa | Dónde | Para qué sirve |
|---|---|---|
| 1 | `CLAUDE.md`, o varios archivos en `qa.rules_from` | Las convenciones de tu proyecto. Es la más común. |
| 2 | `platforms.<nombre>.checks` en `relevo.yml` | Otro comando para una verificación, por ejemplo `fvm flutter test`. |
| 3 | `.relevo/stacks/<stack>.md` | Más higiene, herramientas o skills para un stack. Se suma al perfil del plugin y nunca lo reemplaza. Un stack que el plugin no trae se define solo con este archivo ([cómo](#tu-propio-stack)). |

**Un perfil no puede reemplazar un comando.** Si `.relevo/stacks/<stack>.md` define `commands.test` (o `analyze`, o `format`) en un stack que el plugin trae, el comando del plugin se queda, así que un repositorio no puede debilitar la compuerta. Lo sabes sin ejecutar `/relevo:doctor`: `stack-profile.mjs` lista la clave ignorada en `warnings`, y una compuerta en rojo imprime, bajo el comando que falló, lo que pedía el perfil y lo que conservó el plugin. Para usar tu propio comando, defínelo en `relevo.yml`, por ejemplo `platforms.api.checks.test: npm run --silent test:core`; `checks` reemplaza el comando del plugin y entonces no se ignora nada. (El `test` del bloque `review` del perfil es otra clave, el comando que ejecuta el review, y ahí sí se puede reemplazar.)

`/relevo:init` puede crear un archivo comentado para la tercera capa y lo deja para que le hagas commit. Hazle commit: la ejecución en la nube y tus compañeros lo leen de git, así que un archivo que se queda solo en tu máquina solo aplica ahí. `/relevo:doctor` muestra qué capas usa cada plataforma, y avisa mientras git no rastree ese archivo.

## Ajusta cómo se revisa un stack

El encabezado de `.relevo/stacks/<stack>.md` puede llevar un bloque `review`, y su cuerpo una sección `## Review`. Los perfiles `laravel`, `supabase` y `nhost` del plugin ponen los valores por defecto, así que un repositorio Laravel, Supabase o Nhost no necesita ninguno de los dos.

```yaml
review:
  log: storage/logs/*.log        # los archivos que lee la auditoría (una ruta o un glob); el valor por defecto de laravel
  test: php artisan test         # el comando base; el agente le añade --filter para probar una línea
  serve:                         # opcional; sin él el agente no arranca ningún servidor
    command: php artisan serve --port={port}
    url: http://localhost:{port}
    env:
      APP_ENV: testing
```

- Una clave que escribes reemplaza el valor por defecto del plugin para esa clave (`/relevo:doctor` lista las que reemplazaste). Es el único lugar donde un repositorio puede reemplazar un valor de un perfil, porque el bloque dice cómo se conduce el review y no es una verificación del código: `analyze`, `test` y `format` se siguen reemplazando solo con `checks`.
- `serve` se arranca solo con `review.autopilot` en `precheck` o `verify`, después de que confirmaste que los datos no son de producción, en un puerto libre de `localhost`, con el script que lo registra y lo detiene. Su `url` debe estar en `localhost`, `127.0.0.1` o `[::1]`, y el comando se lee solo de este archivo en la rama base, nunca de un issue ni de un comentario.
- La sección `## Review` es texto libre para el agente, que solo lo lee en un review. Puede añadir pasos y pedir más evidencia. No puede cambiar que tú confirmas cada línea, que se audita el log, que `decide` controla el pull request, que nunca se leen los archivos restringidos (la lista está en [Seguridad](security.es.md)), que no se sugiere un waiver ni que no se parchea código en un review: `/relevo:doctor` avisa de una línea que pida alguna de esas cosas, y el review la ignora.
- `log` es una ruta o un glob de archivos, o `docker:<contenedor>` para el log de un contenedor; en un nombre `docker:`, `{project_id}` es el `project_id` de `supabase/config.toml`. El valor por defecto de `supabase` es `docker:supabase_db_{project_id}` con `test: supabase test db`.
- Un review de Laravel no tiene dispositivo ni navegador. Con `review.autopilot` en `off` corres los tests del proyecto y se lo dices al review (`ran <código de salida>`); con `precheck` o `verify` el agente corre el test que ya existe para cada línea y nunca escribe uno. Una corrida de tests que pasa no escribe nada en `storage/logs`, así que lo que muestra que el código se ejercitó es la corrida registrada, no el log.
- Un review de Supabase tampoco tiene dispositivo ni navegador, y solo toca los contenedores locales: `review.test` se rechaza si nombra `--linked`, `--db-url`, `link`, `push` o `pull`, y el review nunca lee archivos `.env` ni `supabase/.temp`, aunque la carpeta esté enlazada a un proyecto remoto. Cada línea se prueba con el archivo pgTAP de su escenario en `supabase/tests/` (`supabase test db <archivo>`); el log es el del contenedor de la base de datos, leído desde que empezó el review. Un `throws_ok` captura su denegación dentro del test y no la escribe en el log, así que la prueba de que una política deniega es la corrida registrada; un error de permiso, de row-level security o de constraints que sí llegue al log se lista como denegación esperada, y la entrada `FATAL: role "postgres" does not exist` de un `supabase db reset` como entrada de arranque esperada. Cualquier otro `FATAL`, un deadlock o cualquier otro `ERROR` es un hallazgo.

### Preparar la instancia local

Un backend cuyos tests usan una instancia local puede dejar la compuerta en rojo solo porque a la instancia le faltan las migraciones de la rama en revisión. `review.prepare` es el comando de tu proyecto que la pone al día:

```yaml
review:
  prepare: supabase db reset     # cualquier stack; ningún stack del plugin trae uno
```

- `/relevo:review` y `/relevo:fix` muestran el comando completo (`review` antes de la compuerta, `fix` antes del agente desarrollador), avisan que puede cambiar o borrar datos locales y lo corren solo después de que digas que sí y confirmes que los datos no son de producción. Un sí cubre la corrida: se vuelve a ejecutar, sin preguntar, antes de una compuerta posterior cuando el diff cambió. Si cambia el texto del comando, se vuelve a preguntar.
- **Debe ser seguro ejecutarlo más de una vez.**
- Puede borrar datos locales, por ejemplo para reconstruir una base que tiene migraciones de otra rama. Corre desde la carpeta de la plataforma.
- Se rechaza igual que `review.test` cuando nombra un destino remoto (`--linked`, `--db-url`, `link`, `push`, `pull`; en un adaptador declarado también una dirección que no sea local). Es una alarma y no ve todos los destinos remotos, por eso se te pregunta por los datos.
- El agente sigue sin arrancar ni detener la instancia y sin leer archivos `.env`. `go` y `check` nunca lo ejecutan.

### El perfil `nhost`

Un backend en Nhost (Postgres, Hasura, Auth y un servicio de funciones en los contenedores de un proyecto de Docker Compose) trae su propio adaptador de review, `api`, sin que escribas un bloque `review`. Sus valores por defecto son `log: compose:` (el log de todos los servicios del proyecto Compose en la carpeta de la plataforma, leído desde que empezó el review), `test: npm run --silent test` y las herramientas `docker` y `npm`. Es el mismo adaptador que uno declarado: confirmas por escrito que los datos no son de producción antes de que el agente corra nada, levantas tú la instancia, y el review no prueba ninguna línea por separado porque la suite no tiene filtro y corre una sola vez.

Reemplaza `log` y `test` en `.relevo/stacks/nhost.md` cuando tu proyecto sea distinto, por ejemplo `log: compose:postgres,graphql,auth,functions` (un nombre que el proyecto no tiene deja el log ilegible) y `test: npm run --silent test:integration`. `needs` y `adapter` siguen siendo los del plugin, y ambas claves solo pueden alcanzar `localhost`, `127.0.0.1` o `[::1]`. Los comandos de la compuerta (`analyze`, `test`) se reemplazan con `checks` en `relevo.yml`, no en el perfil: si ya tienes un perfil propio completo de `nhost`, `/relevo:doctor` avisa de cada comando que ignora.

Los errores que tus propias reglas lanzan a propósito (un disparador o función con `RAISE EXCEPTION 'código: texto'`, provocado por una prueba ligada a un escenario) serían cada uno un hallazgo `database-error`. Lista los códigos en `.relevo/stacks/nhost.md` y la auditoría los reporta como esperados:

```yaml
review:
  expected_errors: [permiso_denegado, bitacora_inmutable]
```

Cada entrada es un texto plano (de 3 a 100 caracteres de letras, dígitos, espacio y `_ . : , ' / -`) que el mensaje después de `ERROR:` contiene, por ejemplo `bitacora_inmutable` en `ERROR:  bitacora_inmutable: no se puede modificar`. Una línea que coincide se lista en `evidence/review-report.md` con el patrón, su cuenta y unas líneas del log, mientras haya una ejecución de pruebas registrada; no es un hallazgo. Un `FATAL`, un deadlock, un mensaje de memoria agotada y un estado HTTP de 500 o más siguen siendo hallazgos pase lo que pase con la lista; una entrada que nombre alguno de ellos (o `ERROR` mismo) es inválida, y un `ERROR` que no coincide con ninguna entrada sigue siendo un hallazgo. La clave solo la lee un adaptador declarado (`nhost` o un stack con `adapter: api`); en `supabase` y `laravel` se ignora y `/relevo:doctor` avisa. El perfil `nhost` del plugin no trae lista por defecto, porque los códigos son de tu proyecto. La lista es tu declaración, revisada en el pull request que la cambia; el agente nunca agrega un código ni exonera un hallazgo, que sigue siendo decisión de la persona.

Un `FATAL` que tu arnés de pruebas provoca a propósito no cabe en esa lista. El caso habitual es un arnés que borra sus bases temporales con `DROP DATABASE ... WITH (FORCE)`: Postgres termina el proceso de autovacuum de esa base y escribe `FATAL:  terminating autovacuum process due to administrator command` (el `LOG:  checkpoint starting: immediate force wait` que viene después no es un hallazgo). Decláralo con su propia clave:

```yaml
review:
  expected_fatals: [terminating autovacuum process due to administrator command]
```

Una entrada es el **mensaje completo** que va después de `FATAL:`, comparado por igualdad con los espacios colapsados: `terminating connection due to administrator command`, o el mismo texto con algo más detrás, sigue siendo un hallazgo. Tiene el mismo alfabeto y largo que un error esperado, no puede nombrar `PANIC`, un deadlock, falta de memoria ni un estado HTTP de 500 o más, y no empieza por `FATAL` (el nivel no es parte del mensaje). Una línea que coincide se lista en `evidence/review-report.md` con el mensaje y su conteo, mientras hay una corrida de pruebas registrada; sin ninguna corrida registrada es un hallazgo. La clave solo la lee un adaptador declarado, se ignora con un aviso de `/relevo:doctor` en cualquier otro, y el plugin no trae ninguna por defecto. Es tu declaración, revisada en el pull request que la cambia; el agente nunca agrega un mensaje ni exonera un hallazgo.

### Declara un adaptador de review para tu propio stack

El plugin trae un adaptador de review para `flutter`, `vue`, `laravel` y `supabase`. Un stack que escribes tú (ver [Tu propio stack](#tu-propio-stack)) no tiene ninguno, y `/relevo:review` se detiene para él dejando el issue en `built`. Un backend sin pantalla puede declarar un adaptador `api` en el bloque `review` de su propio `.relevo/stacks/<stack>.md`, sin esperar una versión del plugin:

```markdown
---
stack: backend-api
commands:
  analyze: npm run --silent analyze
  test: npm run --silent test:integration
tools: [node]
review:
  adapter: api
  log: compose:postgres,api,auth
  test: npm run --silent test:integration
  needs: [node, docker]
---

# Backend API
```

- **Qué se puede declarar.** Solo `adapter: api`, con un `log` y un `test` (los dos obligatorios) y una lista `needs`. Un dispositivo o un navegador necesita `adb`, un simulador o Playwright, que se quedan en el plugin, así que `adapter: browser` o `adapter: device` es inválido. Un stack que define `targets` no puede declarar uno. El perfil de un stack que trae el plugin no puede cambiar su adaptador: `adapter` y `needs` se ignoran ahí, y `/relevo:doctor` avisa.
- **`needs`.** Nombres de herramientas, nunca rutas. El review busca cada una en el `PATH` sin ejecutarla, y para `docker` además comprueba que el demonio responde (`node scripts/api-preflight.mjs --needs node,docker`). Una herramienta que falta detiene el review antes de cambiar nada, y `/relevo:doctor` avisa. El preflight también mira el checkout, por la existencia de rutas y nunca leyendo un archivo: con `npm` en `needs` y un `package.json`, pide `node_modules`; con un `.env.example` o `.env.sample`, pide un `.env`. Si falta uno no detiene el review (salida 5): se nombra, y el review te pregunta antes de correr cualquier test. Con `--compose` además dice desde dónde se arrancó el proyecto de Compose que está corriendo y avisa cuando no es este checkout, porque entonces los tests ejercitan el código de esa instancia, que puede ser otra rama.
- **`log: compose:<servicios>`.** El log de servicios de un proyecto de Docker Compose, como una lista de nombres separados por comas (todos los servicios si no nombras ninguno). Se lee con `docker compose logs --since <inicio> <servicio>` desde la carpeta de la plataforma, un servicio a la vez (los servicios se listan con `docker compose config --services` cuando no nombras ninguno), solo lo que los servicios escribieron desde que empezó el review. Cuando el log de un servicio es mayor de lo que una lectura permite (256 MiB), el informe nombra ese servicio y dice que `reset-log` empieza la ventana desde ahora al costo de las corridas registradas hasta entonces; el veredicto es `REVIEW INCONCLUSIVE`. Cuando no se puede leer (no hay archivo de Compose, Docker está detenido, un servicio no existe) el veredicto es `REVIEW INCONCLUSIVE` y no se puede perdonar. Compose puede leer por su cuenta un `.env` de esa carpeta, cosa que Relevo nunca hace: si no puede arrancar sin él, el log es ilegible y el review queda inconcluso, nunca un falso pase. También sirven una ruta, un glob o `docker:<contenedor>`.
- **Solo lo local.** `review.test` y `review.log` se rechazan si nombran `--linked`, `--db-url`, `link`, `push` o `pull`, o una dirección `esquema://host` cuyo host no es `localhost`, `127.0.0.1` ni `[::1]` o es una variable. Es una alarma, no una garantía: no ve un host suelto (`psql -h db.example.com`) ni una dirección que defina un archivo de entorno. La guarda que importa es la siguiente.
- **La confirmación.** Antes de que el agente corra nada, el review pide en un solo mensaje tu palabra escrita de que los datos que tocan los tests no son de producción y de que la instancia local está arriba. El agente nunca arranca ni detiene esa instancia, nunca escribe un test y nunca lee archivos `.env`. Con `review.autopilot` en `off` el agente no corre nada: corres `review.test` en tu terminal y se lo dices al review (`ran <código de salida>`), y no se pregunta nada.
- **`{filter}`.** `review.test` puede llevar el marcador `{filter}`, como `npm run test:integration -- {filter}`. Con `precheck` o `verify` el agente lo reemplaza por un solo nombre de test hecho de letras, dígitos y `_ . / : # @ -` y prueba la línea con ese test; una línea sin ese nombre queda para ti. Sin el marcador el agente no prueba ninguna línea: corre la suite completa una vez al final y tú confirmas cada línea. Es lo correcto para una suite que no se puede filtrar o que tiene un límite de peticiones. `/relevo:doctor` lo avisa como nota cuando `review.autopilot` no es `off`.
- **Qué marca la auditoría.** El tramo del log desde que empezó el review: `FATAL`, `PANIC`, un deadlock, falta de memoria, un `ERROR` de base de datos que no sea una denegación y un estado HTTP de 500 o más son hallazgos. Los errores de permisos y de constraints se listan como esperados mientras hay una corrida registrada. Un error sin esas señales, como una petición rechazada que un servicio registra como `"level":"error"`, no se detecta, y el informe lo dice: la prueba es la corrida registrada. Un tramo vacío sin corrida registrada es `REVIEW INCONCLUSIVE`. También lo es cualquier tramo después de `reset-log` hasta que se registre una corrida posterior al reinicio: una corrida anterior no prueba la ventana nueva, aunque una corrida que falló sigue contando hasta que otra posterior la reemplace.

## Qué lee cada revisor de QA de un perfil

QA se compone de cinco revisores (lentes), y cada uno lee solo la parte del perfil que necesita, así que ninguno carga el contexto de los demás:

| Revisor | Qué lee del perfil |
|---|---|
| `spec` | nada: compara el código con la especificación |
| `security` | la sección `## Security review` |
| `code` | `## Architecture` y `## What the auditor looks for in the diff` |
| `interface` | nada del perfil: sus reglas vienen del conocimiento de interfaz |
| `bugs` | nada: lee el código y a quienes llaman lo que cambió |

El agente de desarrollo sigue recibiendo el cuerpo completo, ahora con la sección `## Security for the developer`, y nunca la `## Security review`. Para ver lo que recibe un revisor: `node scripts/stack-profile.mjs --platform <nombre> --lens security`.

Las dos secciones de seguridad son opcionales. Un stack sin ellas funciona desde el primer día: el revisor de seguridad usa entonces las categorías genéricas de su agente (inyección, autenticación y autorización, secretos en el código, deserialización insegura, confianza en la entrada del cliente, redirecciones abiertas, dependencias nuevas). Cada elemento de una `## Security review` que trae Relevo nombra su fuente y la fecha en que se leyó (`Source: <dirección>. Read: <fecha>.`). Tu propio perfil en `.relevo/stacks/<stack>.md` puede tener las mismas secciones: su texto se suma al del plugin y no le quita nada.

### Qué cubren las secciones de seguridad que trae Relevo

Los cuatro stacks incluidos tienen las dos secciones, y cada elemento nombra la página oficial de la que sale y la fecha en que se leyó (2 de noviembre de 2026): Supabase (seguridad a nivel de fila, la clave secreta, vistas, funciones, políticas de almacenamiento), Laravel (asignación masiva, políticas, consultas crudas, salida sin escapar, subidas, CSRF), Vue (plantillas no confiables, `v-html`, URLs, estilos, CSRF) y Flutter (SDK y dependencias, registros, tráfico sin cifrar, enlaces profundos, el almacén de claves de la plataforma). Donde la documentación oficial de un stack no dice nada de un tema, no hay un elemento para él en lugar de uno sin fuente: en Vue son dónde se guardan los tokens, los mensajes entre ventanas y los scripts de terceros, y en Flutter los canales de plataforma. El revisor de seguridad los sigue mirando con sus categorías genéricas. Vuelve a leer las páginas antes de fiarte de un elemento: la documentación cambia.

## Lectura de los tokens de diseño

Para un stack con interfaz, `node scripts/design-tokens.mjs` lee los colores, estilos de texto, espacios y radios de tu sistema de diseño desde su código y muestra cada uno con el archivo y la línea de donde salió. El paso de interfaz de `think` te enseña esa tabla antes de dibujar nada.

- **Solo lee las rutas que declaraste** en `design.system.tokens` de `relevo.yml`, o las que confirmaste cuando listó lo que encontró por convención (la configuración de la herramienta de estilos, una hoja de estilos con propiedades personalizadas en la raíz, un archivo Dart con nombre de tema). Nunca lee el resto del repositorio, nunca abre un archivo restringido (dice cuáles omitió), no ejecuta nada de tu código y no usa la red.
- **Dart:** literales de color, constantes seguidas hasta su definición, un esquema de color escrito con colores explícitos, los tonos de la paleta estándar desde una tabla fija, una opacidad sobre un color conocido (marcada como derivada), clases que extienden el tema, estilos de texto, constantes de espacio y de radio, y un tema oscuro como segundo conjunto.
- **Web:** propiedades personalizadas en la raíz y en un bloque de modo oscuro (una propiedad que remite a otra se resuelve) y las escalas literales de color, espacio y radio de la configuración de la herramienta de estilos.
- **Nunca se adivina:** un esquema de color derivado de una semilla, un color que viene del dispositivo o de un servidor, un tono que no está en la tabla fija y una referencia que no puede seguir se listan como no resueltos con su archivo y línea. `think` te pide esos colores en lugar de inventarlos.
- **Varias marcas o sabores** se listan como conjuntos separados y nunca se mezclan: tú eliges uno.

## Skills de diseño evaluadas

Relevo no instala ninguna skill de diseño y no recomienda ninguna por defecto. Se leyeron cuatro públicas el 2 de noviembre de 2026 para ver qué aportaría cada una; cualquiera puede añadirse a un rol con el mecanismo de [Skills extra por rol](#skills-extra-por-rol), y `/relevo:init` no instala ninguna. «Coste» es el tamaño del archivo que carga el agente cuando la skill está activa, a unos cuatro caracteres por token.

| Skill | Licencia que declara | Para qué sirve | Encaje en un rol | Coste al cargarla |
|---|---|---|---|---|
| `frontend-design` (colección `anthropics/skills`) | Apache-2.0 | Dirección de arte para una interfaz web distintiva | `dev`, para una página nueva donde se quiere un estilo; empuja hacia una identidad visual fuerte, así que puede chocar con un sistema de diseño existente | unos 9 KB (2.300 tokens) |
| Taste (`Leonxlnx/taste-skill`) | MIT | Dirección de arte para sitios web, destilada de un estudio de sitios de galería | `dev` para una landing o un sitio de marketing; no para una aplicación con sistema propio | unos 40 KB (10.000 tokens) |
| Hallmark (`Nutlope/hallmark`) | MIT | Una skill de diseño para sitios y páginas nuevas, con modos de rediseño y auditoría | `dev` para un sitio nuevo; dice que no se use sobre un diseño existente salvo que se nombre | unos 18 KB (4.500 tokens) |
| UI UX Pro Max (`nextlevelbuilder/ui-ux-pro-max-skill`) | MIT | Un cuerpo de guías de UI y UX, estilos, paletas y notas por stack, con búsqueda | La fuente de las [reglas de interfaz](../knowledge/interface/CURATION.md) propias de Relevo; la skill en sí añade un conjunto de datos grande | un archivo de skill de unos 16 KB (4.000 tokens) más datos de unos 3 MB, que busca un script |

Qué se concluye de la lectura: las tres que dan un estilo son para sitios nuevos, y un proyecto con sistema de diseño quiere lo contrario (reutilizar sus tokens y componentes), que es lo que hace el paso de interfaz. Las reglas propias de Relevo vienen de la cuarta y se cargan por rol y presupuesto, no enteras. Lee la licencia vigente y el archivo que añadirías antes de hacerlo; son obras de terceros que cambian.

## Tu propio stack

Relevo trae perfiles para `flutter`, `vue`, `laravel` y `supabase`. Para cualquier otro stack (Go, Python, Rust...) escribes tú el perfil, y el archivo es el perfil completo:

1. Pon `stack: go` (o el nombre que quieras) en la plataforma de `relevo.yml`. `/relevo:init` propone entonces `.relevo/stacks/go.md` por su cuenta, con los comandos comentados; también puedes crearlo a mano.
2. Escribe los comandos que ejecuta QA, desde la carpeta de la plataforma. `analyze` y `test` no deben reescribir tu código; solo `format` puede:

   ```markdown
   ---
   stack: go
   commands:
     analyze: go vet ./...
     test: go test ./...
     format: gofmt -w .
   generated: ['**/*.pb.go']
   tools: [go]
   ---

   # Go

   ## Hygiene for the developer

   - Return errors; do not discard them with `_`. Wrap them with `%w`.
   - Close what you open (`defer`), and pass a `context.Context` to what can block.

   ## What the auditor looks for in the diff

   - An ignored error, a goroutine with no way to stop, a shared map written without a lock.
   ```

   Es un ejemplo: ajusta los comandos a tu proyecto. Un comando se reemplaza después, sin tocar el archivo, con `platforms.<nombre>.checks` en `relevo.yml` (`analyze`, `test` y `format` se aceptan siempre ahí).
3. Hazle commit al archivo. La ejecución en la nube y tus compañeros lo leen de git; sin él no tienen perfil para el stack.
4. Si la nube construye, agrega un paso para la toolchain al job de build de `.github/workflows/relevo-go.yml`, protegido por el nombre del stack, para que un issue de otra plataforma no lo instale:

   ```yaml
   - if: needs.decide.outputs.stack == 'go'
     uses: actions/setup-go@v5
     with:
       go-version-file: ${{ needs.decide.outputs.path }}/go.mod
   ```

   Instala las dependencias como prefiera tu proyecto, desde `needs.decide.outputs.path`. Si tu perfil lista `installed:` (las rutas que existen después, relativas a la carpeta de la plataforma), la construcción se detiene antes del agente cuando falta alguna, y `/relevo:doctor` avisa cuando ningún paso instala las dependencias.

`/relevo:doctor` avisa cuando el perfil de un stack así no tiene `analyze` o no tiene `test`, y cuando el workflow de go no tiene un paso protegido por el nombre del stack (no avisa para un stack cuyas herramientas son solo `node` y `npm`, porque el job ya instala Node). También avisa mientras el archivo no está en git.

## Instalar las dependencias antes del agente

El agente y QA ejecutan los comandos del perfil, y necesitan que existan las dependencias del proyecto. La plantilla no las instala, porque el gestor de paquetes y el archivo de bloqueo varían: agrega el paso de tu stack al job de construcción de `.github/workflows/relevo-go.yml`, protegido por el nombre del stack y ejecutado desde la carpeta de la plataforma. La plantilla lo muestra, comentado, para cada stack:

```yaml
- if: needs.decide.outputs.stack == 'vue'
  working-directory: ${{ needs.decide.outputs.path }}
  run: npm ci --ignore-scripts
```

- Instala sin los scripts de los paquetes donde la herramienta lo permita (`npm ci --ignore-scripts`, `composer install --no-scripts`). `flutter pub get` no ejecuta ninguno.
- El paso "Check the toolchain" busca, cuando las herramientas están, cada ruta que el perfil lista en `installed`. Cuando falta alguna el issue pasa a `relevo:build-failed`, el comentario nombra la ruta y dice que se active el paso de instalación, y no se gasta ningún turno del modelo.
- `/relevo:doctor` avisa, por cada plataforma cuyo perfil lista `installed`, cuando el workflow de go no tiene un paso activo que instale sus dependencias. Un ejemplo comentado, y una instalación en otra carpeta (los pasos que instalan OpenSpec y los scripts de Relevo), no cuentan.

## Skills extra por rol

- Un perfil puede listar skills para los roles `dev`, `qa`, `issue` y `review`. `fix` usa las de `dev` y `qa`.
- El agente lee el `SKILL.md` de cada una y solo las partes que aplican. Las reglas de Relevo y de tu proyecto mandan sobre cualquier skill.
- Una skill se usa solo si está en la rama base, si la persona no la reservó para sí con `disable-model-invocation` y si no tiene scripts. Una skill con scripts debe nombrarse una por una en `skills.allow_scripts`.
- `/relevo:doctor` lista las skills que se dejaron fuera y por qué, y avisa cuando las skills de un rol pesan más de 20 KB.
- Una skill que un perfil lista en `requires_skills` es exigida: `/relevo:doctor` falla cuando no está instalada. Una skill en `skills` se le da a ese rol. Un stack puede usar las dos para la misma skill: `supabase` exige `supabase` y `supabase-postgres-best-practices` y se las da a `dev`, `qa` e `issue`. Una skill recomendada es la que el perfil del plugin le da a un rol sin exigirla (las dos de `flutter`): si falta, `/relevo:doctor` informa una nota y la ejecución sigue sin ella.
- Para apagar una skill del plugin, nómbrala en `skills.disable` de `.relevo/stacks/<stack>.md`; una exigida no se puede apagar.
- Un perfil también puede listar skills bajo `skills_when_installed`: se le dan al rol cuando su carpeta está en la rama base, y no se informa nada cuando no está. `laravel` y `vue` lo usan, porque las skills que usan dependen de lo que el proyecto instaló.

## Lo que una ejecución sin supervisión no puede cambiar

- `relevo.yml`, todo lo que está en `.relevo/`, las carpetas de skills y `skills-lock.json` (también dentro de la carpeta de cada plataforma), porque deciden las verificaciones a las que se somete el trabajo. Una ejecución que los toca termina en `build-failed`.
- Los archivos que listas en `qa.rules_from`.
- Los archivos fuera de la carpeta de la plataforma del issue (salvo la spec del propio cambio, `GLOSSARY.md` y `docs/adr/`), a menos que el issue los liste en `Allow-paths:`.
- El comando de una verificación, desde un perfil: solo `relevo.yml` puede reemplazarlo.
