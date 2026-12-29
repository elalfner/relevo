# Instalación

[English](install.md) · Español

¿Eres nuevo? [Primeros pasos](get-started.es.md) te lleva de cero a tu primer pull request fusionado, paso a paso. Esta página es la referencia de lo que necesitas.

Relevo es un plugin para Claude Code y para Antigravity. Para Claude Code, en una terminal:

```bash
claude plugin marketplace add elalfner/relevo --sparse .claude-plugin
claude plugin install relevo@relevo
```

Eso lo instala para todos los proyectos de la máquina. Para instalarlo solo en un repositorio, añade `--scope project` al segundo comando (compartido con el equipo en `.claude/settings.json`) o `--scope local` (solo para ti). Solo se instala el plugin (scripts, skills, agents, perfiles de stack y plantillas); la documentación está en línea.

Para Antigravity, con o sin Claude Code, un solo comando (necesita la CLI de Antigravity, `agy`, en el path); después escribe `/relevo:doctor` en Antigravity:

```bash
npx @elalfner/relevo install --tools antigravity
```

**No instales la URL del repositorio con `agy plugin install https://github.com/elalfner/relevo`.** Copia las fuentes sin generarlas, así que los scripts y los agents de Relevo no pueden ejecutarse (`/relevo:doctor` lo marca como fallo y da el comando para reemplazarlo). Ejecuta `relevo init --tools antigravity` (o el comando de arriba).

Un atajo, si prefieres un solo comando: `npm install -g @elalfner/relevo` te da `relevo install`, que pregunta dónde instalarlo (el proyecto viene preseleccionado; `relevo install --scope project` se salta la pregunta), `relevo update` y `relevo doctor`.

```bash
npm install -g @elalfner/relevo
relevo install
```

`relevo install` instala para las herramientas que encuentra, `claude` y `agy`:

- **Una de ellas:** instala para esa. Sin ninguna, se detiene y dice dónde conseguir cada una.
- **Las dos:** en una terminal pregunta cuáles (las dos preseleccionadas); sin terminal instala para las dos y lo dice. `--tools claude`, `--tools antigravity` o `--tools claude,antigravity` elige sin preguntar, y una herramienta elegida que falta lo detiene antes de instalar nada.
- **Ámbito:** `--scope user` (la máquina) y `--scope project` valen para las dos herramientas. `--scope local` solo existe en Claude Code, así que se rechaza cuando Antigravity está entre las herramientas.

Reinicia Claude Code en tu proyecto (o abre Antigravity) y ejecuta `/relevo:doctor` para ver qué falta todavía.

## Qué se instala

- **El plugin, y solo el plugin.** El paquete `@elalfner/relevo` contiene el manifiesto, los scripts, las skills, los agents, los perfiles de stack, las plantillas, la licencia y el aviso. No contiene la documentación, los tests, el historial de OpenSpec, el changelog ni el material de marca; léelos en línea en el [repositorio](https://github.com/elalfner/relevo).
- **Máquina o proyecto.** `claude plugin install relevo@relevo` (ámbito `user`, el predeterminado) deja los comandos disponibles en todos los proyectos de la máquina. `--scope project` declara el plugin en `.claude/settings.json` del repositorio, así que quien lo abra recibe el mismo plugin; `--scope local` lo deja solo para ti. `claude plugin marketplace update relevo` y `claude plugin update relevo@relevo` lo actualizan, y `relevo update` lo hace en un solo comando.
- **OpenSpec y el plugin en una sesión web.** Una sesión de Claude Code en la web empieza en un contenedor nuevo sin OpenSpec y sin el plugin. `/relevo:init` ofrece dos hooks `SessionStart` en `.claude/settings.json`, solo para una sesión remota: uno instala OpenSpec cuando falta (`npm install --global @fission-ai/openspec`) y otro instala el plugin ([Trabajar en la web sin clonar](#trabajar-en-la-web-sin-clonar)); sube el archivo. Sin el primero, `go` se detiene con el comando de instalación en lugar de seguir sin OpenSpec.
- **En los workflows.** Cada workflow descarga el mismo paquete en la versión que fija (`RELEVO_VERSION`), nunca el repositorio, y se detiene con el nombre del archivo que falta si el paquete no tiene un script. El agente de un build en la nube carga su plugin de ese mismo paquete (`--plugin-dir` sobre la carpeta desempacada), así que la versión fijada decide también las skills, no se clona nada del repositorio del plugin y no hace falta ningún token para leerlo. Cómo pasar un proyecto de una versión vieja a una nueva está en [Actualizar](upgrading.es.md). La primera línea de cada workflow, `# relevo-template: X.Y.Z`, es la versión del texto del que se copió: no es la versión fijada, y subir esa versión a mano mueve los scripts pero no el texto. Para pasarlos a una versión más nueva, cambia la versión fijada en cada workflow después de leer el changelog; `relevo update` no toca tus workflows. `/relevo:doctor` avisa de un workflow sin versión fijada, con una versión distinta de la del plugin instalado, o de la época en que clonaban el repositorio.

## Otras herramientas: Antigravity

Claude Code instala el plugin por sí mismo. Otra herramienta recibe un plugin generado para ella desde las mismas fuentes, con los mismos comandos (`/relevo:go`, `/relevo:issue`, …). `relevo init` lo prepara:

```bash
relevo init
relevo init --tools claude,antigravity --scope project
```

- **Qué herramientas, y dónde.** En una terminal pregunta qué herramientas (Claude Code, Antigravity) y si el ámbito es el proyecto o la máquina, con el proyecto preseleccionado dentro de un repositorio git. `--tools`, `--scope project|machine` y `--yes` se saltan las preguntas, y sin terminal nunca espera.
- **Claude Code:** lo mismo que `relevo install --tools claude`; no se genera nada para él.
- **Antigravity, proyecto:** el plugin se escribe en `.agents/plugins/relevo/`, que leen el IDE, la App y la CLI. Haz commit para compartirlo. Un archivo `.relevo-adapter.json` dentro registra la versión y un hash de cada archivo.
- **Antigravity, máquina:** el plugin se genera y se instala con `agy plugin install` (necesita la CLI de Antigravity, `agy`, en el path) en `~/.gemini/config/plugins/relevo/`.
- **Mantenlo al día.** `relevo update` vuelve a generar el plugin, y `relevo doctor` (y `/relevo:doctor`) avisan de un archivo que falta, de uno de otra versión y de uno editado a mano. `update` no sobrescribe un archivo editado salvo que pases `--force`.
- **La carpeta del plugin no puede tener un espacio** (ni un carácter de shell) en su ruta, porque las skills ejecutan sus scripts por esa ruta; el comando lo dice y no cambia nada.
- **`relevo init` no es `/relevo:init`.** El comando deja en su sitio los archivos de Relevo para una herramienta; la skill prepara las etiquetas, las reglas y los workflows del repositorio. Haz las dos cosas.
- **Qué cambia respecto de Claude Code:** la construcción en la nube y lo que puede hacer cumplir ([Seguridad](security.es.md#qué-agente-construye)), y `/relevo:go <n> --local`, que inicia `claude`, o `agy` cuando `agent.build` es `antigravity` o se pasa `--agent antigravity`, en un worktree aparte; en una sesión de Antigravity `/relevo:go <n>` ya construye en un worktree aislado propio. Una construcción local completa con Antigravity (`agy 1.5.19`, defaults de Gemini 4, cinco lentes de QA en paralelo) ya se verificó de extremo a extremo; en la nube se verificaron el montaje del runner, la descarga comprobada de la CLI y el reencolado por cuota, y una construcción completa en la nube con una `GEMINI_API_KEY` con cuota todavía no se ha completado (`docs/pilot-findings.md`).

## Trabajar en la web sin clonar

Quien trabaja solo en Claude Code en la web (un PM, por ejemplo) no instala ni clona nada. Alguien lo hace una vez, desde un clon, y sube el resultado.

**Declarar el plugin en el proyecto no basta en la web.** Una sesión en la nube no instala los plugins que activa `.claude/settings.json`, porque añadir su marketplace exige el diálogo de confianza del espacio de trabajo, que una sesión en la nube nunca muestra ([Claude Code en la web](https://code.claude.com/docs/en/cloud-environments)). La declaración (`--scope project`) sirve para una terminal: quien clona el repositorio recibe la oferta del plugin. Para la web, el repositorio necesita además un hook `SessionStart` que instale el plugin al empezar la sesión.

1. Ejecuta `/relevo:init` (requiere permisos de admin). Ofrece, con un sí para cada uno, la declaración (`install.plugin-project`), el hook que instala OpenSpec (`install.web-hook`) y el hook que instala el plugin (`install.web-plugin-hook`). Sin el hook de OpenSpec, `go` se detiene en una sesión web; sin el del plugin no hay comandos `/relevo:`.
2. Crea el secreto del modelo (`ANTHROPIC_API_KEY` o `CLAUDE_CODE_OAUTH_TOKEN`) en los secretos de GitHub Actions, para que los builds en la nube puedan correr.
3. Haz commit y push de `.claude/settings.json`, `relevo.yml` y los workflows a la rama por defecto. Los workflows se ejecutan desde la rama por defecto, así que con `main` por defecto y `dev` como base solo llegan a la nube cuando `dev` se promueve ([Dónde corre `go`](execution.es.md)).

El hook del plugin corre solo en una sesión remota. Añade el marketplace e instala el plugin en el ámbito **local**, de modo que ningún archivo que el repositorio versiona cambia, guarda lo que imprimen en `relevo-plugin-hook.log` dentro de la carpeta temporal y nunca hace fallar la sesión:

```bash
claude plugin marketplace add elalfner/relevo --sparse .claude-plugin --scope local
claude plugin install relevo@relevo --scope local
```

Desde entonces, quien abra el repositorio en Claude Code en la web encuentra los comandos `/relevo:` en la lista de la sesión, y al poner `relevo:go` en un issue aprobado con `relevo:ready` el build arranca en GitHub Actions, que corre en los runners de GitHub y no depende de la sesión. Cuáles de ellos funcionan en esa sesión es otra cuestión: mira la primera nota de abajo. La revisión en un dispositivo real sigue necesitando a una persona con el dispositivo.

- **Los comandos aparecen tras el primer mensaje.** Una sesión web nueva no ha arrancado su contenedor cuando la abres, así que la lista que muestra `/` solo tiene los comandos de la aplicación. El hook instala el plugin al empezar la sesión, y los comandos `/relevo:` aparecen cuando ha procesado un primer mensaje (cualquiera, o `/reload-plugins`). Díselo a quien abra el repositorio por primera vez.
- **Qué funciona en la web y qué no.** Una sesión de Claude Code en la web bloquea la API GraphQL de GitHub: `gh issue list`, `gh label list` y `gh pr list` fallan con `HTTP 403: GitHub GraphQL is not available from Claude Code sessions; use the REST API`, y `gh auth status` falla con un token que sí funciona. Para los comandos de quien escribe issues, Relevo responde por la API REST allí: `/relevo:issue`, `/relevo:status`, `/relevo:think`, `/relevo:init` y `/relevo:doctor` llaman a `scripts/gh-web.mjs`, que recibe los argumentos de `gh` y, en una terminal, ejecuta `gh` sin cambios. Comprobado en una sesión web sobre un repositorio sandbox: el script creó un issue con hito y asignado, cambió su cuerpo y sus etiquetas, listó y buscó issues y creó una etiqueta; `/relevo:doctor` llegó a GitHub y leyó los workflows del repositorio; `/relevo:status` imprimió su informe (no puede leer la variable `RELEVO_CLOUD_GO` a través del proxy de la sesión y lo dice); `/relevo:init` imprimió su plan. Todavía no se ha probado que una persona escriba `/relevo:issue` allí, porque solo una persona puede iniciarlo. `/relevo:fix` funciona ahí de principio a fin sobre un issue construido, sin ninguna opción: su preflight lee el repositorio por REST, y lee el pull request y comenta en el issue con el mismo script. `/relevo:go` no construye nada ahí por defecto y ofrece la etiqueta `go` para un issue `ready` o una recuperación que consiste en continuar (`--local` no funciona ahí); `/relevo:go <n> --here`, que solo escribe una persona, construye en el contenedor de la sesión y gasta tu propio uso ([dónde corre `go`](execution.es.md#en-una-sesión-de-claude-code-en-la-web)); y su planificador lee GitHub por REST: compara el título y la descripción con el registro del texto aprobado, así que un comentario, una etiqueta o un responsable posteriores no detienen el build ([comandos](commands.es.md) dice qué pasa cuando no hay registro o no coincide), `--resume` compara el texto con el hash de la rama, `--retry` se rechaza (pon `ready` de nuevo), y los mensajes que piden borrar una rama apuntan a la página de ramas del repositorio en GitHub, porque la sesión no puede borrarla. `/relevo:ship` y `/relevo:review` siguen llamando a `gh pr`, que falla igual: no los uses en la web. Un comando que necesite un subcomando o una opción que el script no cubre se detiene y la nombra. El build en GitHub Actions no depende de la sesión.
- **Comprobado en un repositorio sandbox.** Una sesión web nueva con el hook instaló el plugin (0.12.0 y luego 0.13.0, ámbito de proyecto, habilitado), mostró `relevo:doctor`, `relevo:status` y los agentes de desarrollo y de QA en su primer turno, y `/relevo:doctor` reconoció el hook. Una sesión sin el hook no mostró ningún plugin. El build en GitHub Actions no formó parte de esa prueba.
- **Un hook antiguo reescribe `.claude/settings.json`.** El hook de la 0.13.0 y la 0.14.x instalaba en el ámbito del proyecto, y eso hace que la herramienta reescriba el archivo versionado con sus claves en otro orden: una sesión web ve un cambio por subir y puede abrir un pull request por él. El hook que escribe ahora `/relevo:init` instala en el ámbito local y no toca archivos versionados. Un proyecto con el hook antiguo sigue funcionando; `/relevo:doctor` avisa de él en una sesión web, y `/relevo:init` muestra el comando que hay y el que lo reemplaza, y cambia solo ese comando tras un sí.
- **Una configuración para toda la organización.** La alternativa que nombra la documentación son los ajustes gestionados por servidor de la organización (`extraKnownMarketplaces` y `enabledPlugins` en Organization settings, Claude Code, Managed settings; requiere el rol Owner). Aplican a todos los repositorios de la organización, no a uno.

## Qué necesitas

- **Claude Code o Antigravity**, donde corre el plugin.
- **Un repositorio de GitHub.** La versión 1 usa GitHub para los issues, los pull requests y las Actions.
- **Un proyecto en Flutter, Vue, Laravel o Supabase.** Son los stacks para los que Relevo trae un perfil; en Flutter, `review` funciona hoy con Android en un dispositivo (la web necesita el autopilot, que está desactivado por defecto); Laravel y Supabase se revisan con sus propios tests. Los demás stacks se declaran en [Stacks y plataformas](stacks.es.md).
- **Herramientas con las que Relevo trabaja pero que no incluye:** la herramienta de línea de comandos de [OpenSpec](https://github.com/Fission-AI/OpenSpec) (versión 1.13.2 o más reciente, que necesita Node.js 20.19 o más reciente; `go` y `doctor` rechazan una anterior), `git`, la CLI de GitHub (`gh`), la toolchain de tu plataforma y, para `think`, las skills que aparecen en [Comandos](commands.es.md#skills-que-usa-think). `/relevo:init` ofrece instalar lo que falte, un comando a la vez.
- **Un secreto con la clave de API del modelo** en los secretos de GitHub Actions del repositorio, para las ejecuciones sin supervisión.
- **Protección de ramas en la rama de integración.** En GitHub necesita un repositorio público o un plan de pago. Sin ella, aprobar y mergear solo se impone con la confirmación escrita que pide `ship`.
- **Alguien con permisos de administrador** que ejecute `/relevo:init` una vez.

## Primeros pasos

1. Instala el plugin como arriba y ejecuta `/relevo:doctor`.
2. Ejecuta `/relevo:init`. Muestra un plan primero, y se puede volver a ejecutar sin problema.
3. Ajusta `relevo.yml` ([Configuración](configuration.es.md)).
4. Piensa una idea con `/relevo:think`, crea los issues con `/relevo:issue`, apruébalos con `relevo:ready` y constrúyelos con `relevo:go` (la nube) o `/relevo:go <n>` (tu máquina). Desde ahí corre [el ciclo](how-it-works.es.md).
