# Primeros pasos

[English](get-started.md) · Español

Esta página te lleva de cero a tu primer pull request fusionado, trabajando solo en un repositorio. Cuenta con unos veinte minutos de tu tiempo, más la construcción, que tarda unos minutos y varía. Para un equipo, lee después la [Guía](guide.es.md) y la [Configuración](configuration.es.md).

## Antes de empezar

- **Claude Code**, instalado y con la sesión iniciada.
- **Un repositorio de GitHub** que administres, con un proyecto en Flutter, Vue, Laravel o Supabase.
- **La CLI de GitHub** con la sesión iniciada (`gh auth status`), y `git`.
- **Node.js 20.19 o más reciente**, que necesita la herramienta OpenSpec.
- **Una credencial del modelo** para las construcciones en la nube: una clave de API de la consola de Anthropic, o una suscripción de Claude.
- **Para una app Flutter en Android**, un teléfono o un emulador donde probar.

## 1. Instala el plugin

Relevo es un plugin de Claude Code. Abre una terminal **en la carpeta de tu proyecto** y ejecuta:

```bash
claude plugin marketplace add elalfner/relevo --scope project --sparse .claude-plugin
claude plugin install relevo@relevo --scope project
```

`--scope project` lo instala para este repositorio y lo anota en `.claude/settings.json`, así que tu equipo también lo recibe. Para instalarlo en todos los proyectos de tu máquina, quita los dos `--scope project`. Solo se instala el plugin (scripts, skills, agents, perfiles de stack y plantillas); la documentación está en línea.

- **Deberías ver**: los dos comandos terminan sin error y `claude plugin list` muestra `relevo@relevo`. Después de reiniciar Claude Code en tu proyecto, al escribir `/relevo:` aparecen los diez comandos.
- **Si no**: reinicia Claude Code en la carpeta del proyecto; si el plugin no se instala, actualiza Claude Code e inténtalo de nuevo. Más en [Instalación](install.es.md).

## 2. Comprueba tu entorno

En Claude Code, en tu proyecto:

```text
/relevo:doctor
```

- **Deberías ver**: un informe corto. Primero lo que falló (`FAILURES`): cada línea `[FAIL]` va seguida de `fix:` y el comando que lo resuelve. Después lo que conviene leer (`WARNINGS`, `[warn]`), que no te detiene, y las `NOTES` (`[note]`), que no te piden nada. Al final cuenta las comprobaciones que pasaron; ejecuta `/relevo:doctor --all` para verlas también, cada una empieza con `[pass]`. Un repositorio nuevo tiene varios fallos, y es normal.
- **Si no**: ejecuta el arreglo que da cada línea y vuelve a ejecutar `/relevo:doctor`. El paso 3 también ofrece instalar lo que falte.

## 3. Prepara el repositorio

```text
/relevo:init
```

Detecta el stack del proyecto y te pide que lo confirmes ("Este proyecto es Flutter, ¿es correcto?"). Todo lo demás toma un valor por defecto: nadie en la lista, el modo de revisión `none`, el idioma en que escribes, el agente `claude` y los límites según tu credencial (100 turnos y 5 USD con una clave de API, ninguno con un token de suscripción). Muestra un resumen corto de lo que hará (los archivos, las instalaciones con sus comandos, el commit y el push a la rama por defecto, las reglas de la rama) y respondes un solo sí. Después imprime una línea por etapa, hace commit y push de los archivos que creó, aplica las reglas de la rama, ejecuta el doctor, corrige lo que puede y termina con los valores que asumió y lo que te queda por hacer. No hace falta ejecutarlo dos veces. Para responder tú todas las preguntas (roles, modo de revisión, idioma, límites, dónde construye `go`, runners, repositorios enlazados, el agente), ejecuta `/relevo:init --full`.

- **Deberías ver**: "Configuring your project, wait a moment" y una línea por etapa ("1/6 Detecting... done"), después una lista corta de lo que te queda por hacer (siempre el secreto del modelo del paso 4) y el bloque "Assumed values". Con `--full` ves además el plan completo, con una línea por cambio: `[will do]` es algo que `init` hace por sí mismo (crea `relevo.yml`, las etiquetas, las reglas de la rama (reglas que GitHub aplica a una rama, por ejemplo que se exija un pull request) y los workflows); `[by hand]` es algo que solo puedes hacer tú, como crear el secreto (un valor que GitHub guarda oculto y entrega a los workflows) del paso 4. Si el push a la rama por defecto se rechaza (sin permiso o rama protegida), `init` te dice qué subir a mano y aplica las reglas de la rama en la siguiente ejecución.
- **Si no**: la tabla del final cubre los casos habituales (no hay raíz de OpenSpec, no se encuentra el repositorio, GitHub rechaza la protección de ramas). Mira la [Configuración](configuration.es.md) y [Stacks y plataformas](stacks.es.md).

## 4. Añade la credencial del modelo

La construcción en la nube necesita una credencial para el modelo. La creas tú mismo en los secretos del repositorio: Relevo nunca la lee, y el valor nunca va en un archivo ni en la conversación.

```bash
gh secret set ANTHROPIC_API_KEY
gh secret list
```

`gh` pide el valor sin mostrarlo. Si usas una suscripción de Claude, ejecuta `claude setup-token`, copia el token y guárdalo con el nombre `CLAUDE_CODE_OAUTH_TOKEN`. El comando imprime el token en dos líneas, y un token guardado incompleto da el mismo error de autenticación que uno que falta, así que quita todos los espacios en blanco al guardarlo:

```bash
pbpaste | tr -d '[:space:]' | gh secret set CLAUDE_CODE_OAUTH_TOKEN
```

- **Deberías ver**: `gh secret list` muestra el nombre del secreto, nunca su valor.
- **Si no**: necesitas permisos de administrador en el repositorio para crear un secreto; ejecuta el comando dentro del clon, o añade `--repo owner/name`. La diferencia entre las dos credenciales está en [Dónde corre `go`](execution.es.md).

## 5. Escribe tu primer issue

Elige algo pequeño que puedas ver en una pantalla. Cuéntale la idea a `/relevo:issue`; pregunta solo lo que falta, comprueba el borrador con las mismas reglas que usa quien construye, lo muestra completo y lo crea cuando lo apruebas.

```text
/relevo:issue mostrar la versión de la app bajo el título de la pantalla de inicio
```

Título: Mostrar la versión de la app en la pantalla de inicio

```markdown
## Summary

Mostrar la versión de la app bajo el título de la pantalla de inicio, para que quien prueba sepa qué compilación tiene.

## Scenarios

- **WHEN** se muestra la pantalla de inicio
- **THEN** el texto "Version 1.2.0" aparece bajo el título

## Edge cases

- no se puede leer la versión: la línea no se muestra y la pantalla se abre igual

## Out of scope

- Cualquier otro cambio en la pantalla de inicio.
```

- **Deberías ver**: el borrador de arriba, una pregunta por el hito (un grupo de issues de GitHub; es opcional, pero te dice a qué lote o corte pertenece un issue) y la persona asignada (tú) y, cuando lo apruebas, el issue creado en GitHub con su enlace. Después, una pregunta aparte con tres respuestas: no poner nada, `ready` (la aprobación, que no inicia nada), o `ready` y `go` (la aprobación y la petición a la nube). Mira el paso 6.
- **Si no**: si la comprobación dice que faltan escenarios o casos borde, responde a lo que pregunta; no la rodees editando. Lo que necesita un issue está en [Cómo escribir un issue que Relevo pueda construir](issue-format.es.md).

## 6. Deja que se construya

`relevo:ready` aprueba el issue y no inicia nada. Para construirlo en la nube, pon también `relevo:go`: responde "`ready` y `go`" a la pregunta del paso 5, o, desde una terminal:

```bash
gh issue edit 1 --add-label relevo:ready
gh issue edit 1 --add-label relevo:go
```

Para construirlo en tu máquina, ejecuta `/relevo:go 1` después de `ready`: no hace falta la etiqueta `go`.

- **Deberías ver**: en menos de un minuto el issue recibe `relevo:building`. Después de unos minutos tiene un comentario que dice que el issue está construida ✅ (en el idioma de `language` de tu `relevo.yml`), con lo que pasó, la rama, qué probar y `Tu siguiente paso: /relevo:review 1`, y la etiqueta es `relevo:built`.
- **Si no**: si no empieza nada, comprueba que los workflows están en la rama por defecto, que el secreto existe y que el issue tiene persona asignada. Un issue sin ella se asigna a quien puso `go`, y un comentario pide asignarlo cuando no es posible. Un comentario que dice que la nube no está configurada significa que falta el secreto. Si la construcción termina como `relevo:build-failed` (QA es el segundo agente, que intenta rechazar el trabajo antes de que lo veas), mira primero lo que instala el build: el toolchain de tu stack (Flutter, Laravel; Vue solo necesita Node), pero **no las dependencias de tu proyecto**. Flutter no necesita nada más. Para Vue, activa `npm ci --ignore-scripts` y para Laravel `composer install --no-scripts` en el job de build de `relevo-go.yml` (el archivo trae un ejemplo comentado), o QA no podrá ejecutar tus tests. Mira [Dónde corre `go`](execution.es.md) y la [Guía](guide.es.md).

## 7. Revísalo

```text
/relevo:review 1
```

Conecta el teléfono o inicia el emulador, e inicia la app (`flutter run`). El agente muestra un resumen corto, las capturas que conviene tomar y una lista con una línea por escenario. Tú pruebas la app y escribes `ok 1`, `fail 2 <qué pasó>`, `capture <nombre>` o `done`. Cuando terminas audita el log y, con tu acuerdo, abre el pull request.

- **Un backend Laravel no tiene dispositivo**: corres `php artisan test` tú y escribes `ran <código de salida>`, o configuras `review.autopilot` y el agente corre el test de cada línea; mira [Revisar un backend Laravel](commands.es.md#revisar-un-backend-laravel).
- **Una base de datos Supabase tampoco tiene dispositivo**: corres `supabase test db` tú y escribes `ran <código de salida>`, o configuras `review.autopilot` y el agente corre el archivo pgTAP de cada línea; solo toca los contenedores locales. Mira [Revisar una base de datos Supabase](commands.es.md#revisar-una-base-de-datos-supabase).
- **Deberías ver**: la lista; tras `done`, un veredicto `REVIEW PASSED`; después tu pregunta de si se abre el pull request, y el issue termina como `relevo:pr-open`.
- **Si no**: si no hay dispositivo, te dice qué conectar. Si una línea falla, escribe `fail <número> <qué pasó>`, ejecuta `/relevo:fix 1 <qué pasó>` y revisa otra vez. Un veredicto no concluyente significa que el log no tenía nada de tu app: iníciala de nuevo y repite los pasos. Mira [Comandos](commands.es.md) y la [Guía](guide.es.md).

## 8. Fusiónalo

```text
/relevo:ship 1
```

- **Deberías ver**: un resumen del pull request y de lo que va a pasar, y luego una pregunta que espera un sí escrito. Con tu sí archiva la especificación, fusiona el pull request en la rama de integración, cierra el issue y quita las etiquetas.
- **Si no**: si dice que las comprobaciones están corriendo o fallando, espera o arréglalas y vuelve a ejecutarlo; si dice que el issue no está listo, ejecuta el comando que nombra. Llevar la rama de integración a la de publicación es un pull request aparte. Mira la [Guía](guide.es.md).

## Sin GitHub: un proyecto de una persona

Para un prototipo no necesitas un repositorio en GitHub. Con `tracker: files` y `git_provider: local` en `relevo.yml`, una persona trabaja en un repositorio git local sin remoto:

- Un issue es un archivo, `.relevo/issues/<n>.md`, con las mismas secciones que cualquier issue. Se confirma en un commit una sola vez, cuando lo apruebas.
- Su estado (`ready`, `building`, `built`), sus comentarios y el hash del texto aprobado se quedan en esta máquina, dentro de la carpeta `.git`. Nunca se versionan y un cambio de estado no crea ningún commit.
- Nadie más lo revisa: no hay roles, responsables, hitos ni cola, y un issue solo puede depender de otro issue del mismo proyecto.

```
tracker: files
git_provider: local
depth: prototype
```

El estado no se comparte: otro clon del repositorio empieza sin él, y un issue vuelve a `ready` aprobándolo otra vez. Todo lo demás funciona como en los pasos anteriores.

## Qué sigue

- Trabajar con otras personas: pon `review.mode` en `peer` y lista al equipo en la [Configuración](configuration.es.md); la [Guía](guide.es.md) dice quién hace qué en cada estado.
- Añadir una segunda plataforma, o una de Vue o Laravel: [Stacks y plataformas](stacks.es.md).
- Construir en tu propia máquina, o pausar la nube: [Dónde corre `go`](execution.es.md).
- Entender qué está protegido y qué no antes de usarlo en un repositorio público: [Modelo de seguridad](security.es.md).
- Cada comando con sus argumentos: [Comandos](commands.es.md).

## Si algo sale mal

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| `/relevo:` no muestra comandos | el plugin no está instalado, o no se reinició Claude Code | repite el paso 1 y reinicia Claude Code en el proyecto |
| `/relevo:init` no encuentra el repositorio | no estás en un clon con un remoto de GitHub, o `gh` no tiene la sesión iniciada | ejecuta `gh auth login` e inicia Claude Code dentro del clon |
| `/relevo:init` dice que no hay raíz de OpenSpec | el proyecto no tiene la carpeta `openspec/`, donde viven las especificaciones | ejecuta `openspec init` en el proyecto (con OpenSpec 2.x también escribe la skill `openspec-explore` en `~/.agents/skills`, para todos los proyectos de tu máquina; `--scope project` la deja en el repositorio) y vuelve a ejecutar `/relevo:init` (nunca crea esos archivos por sí mismo) |
| `/relevo:init` dice que GitHub rechaza la protección de ramas | un repositorio privado gratuito no la ofrece | sigue: la confirmación escrita de `ship` es tu protección |
| Poner `ready` no inicia nada | es lo esperado: `ready` es la aprobación | pon también `relevo:go`, o ejecuta `/relevo:go <n>` |
| Poner `go` no inicia nada | los workflows no están en la rama por defecto, o `RELEVO_CLOUD_GO` está en `off` (la etiqueta espera entonces a que la nube se reanude) | fusiona los archivos del paso 3 y revisa la variable del repositorio |
| Un comentario dice que la nube no está configurada | no hay secreto del modelo | créalo como en el paso 4 y vuelve a poner `go` |
| El issue volvió a `relevo:needs-spec` | está incompleto o tiene una pregunta abierta | lee el último comentario y ejecuta `/relevo:issue 1` |
| La construcción terminó como `relevo:build-failed` | QA lo rechazó incluso después del reintento, el job de build no instaló ningún toolchain (el comentario dice que el SDK no está instalado), o no se instalaron las dependencias de un proyecto Vue o Laravel | ejecuta `/relevo:doctor` y activa el paso del toolchain de `relevo-go.yml`, activa ahí la instalación de tus dependencias, o ejecuta `/relevo:fix 1` y describe lo que encontró QA |
| La revisión dice que el veredicto no es concluyente | el log no tenía ninguna línea de tu app | inicia la app de nuevo, repite los pasos y termina otra vez |
| `ship` se niega | las comprobaciones están corriendo o fallando, o la revisión no ha abierto el pull request | espera a las comprobaciones, o ejecuta antes `/relevo:review 1` |
