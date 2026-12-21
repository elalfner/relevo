# Cómo escribir un issue que Relevo pueda construir

[English](issue-format.md) · Español

Relevo construye un issue sin hacerle preguntas a nadie, así que el issue ya debe decir qué significa "terminado". `/relevo:go` comprueba tres cosas antes de empezar, y devuelve el issue a quien lo escribió si una falla.

## Qué debe contener el issue

### 1. Escenarios, como pares WHEN / THEN

Cada escenario es una línea `WHEN` (la situación) y una línea `THEN` (el resultado observable). `GIVEN` también sirve para la situación. Las negritas y las viñetas son opcionales.

```markdown
## Scenarios

- **WHEN** la persona abre el resumen y hay 3 clientes que cumplen años hoy
- **THEN** la lista muestra los 3 nombres, cada uno con un botón de enviar

- **WHEN** nadie cumple años hoy
- **THEN** la pantalla dice "Nadie cumple años hoy"
```

Un `WHEN` sin `THEN` no cuenta.

### 2. Casos borde, como lista bajo un encabezado "Edge cases"

```markdown
## Edge cases

- un cliente sin número de teléfono: el botón de enviar está desactivado y dice "sin teléfono"
- 29 de febrero en un año que no es bisiesto: se muestra el 28 de febrero
- sin red: se sigue mostrando la última lista guardada
```

El encabezado puede escribirse `Edge cases`, `Edge case`, o `Casos borde` / `Casos límite`. Solo se cuentan los elementos de la lista que están directamente bajo ese encabezado.

### 3. Dependencias (opcional)

```markdown
Depends-on: #12, #13
```

Un issue de otro repositorio se escribe `owner/repo#12`, y el repositorio debe estar en `links` de `relevo.yml` (un repositorio fuera de la lista devuelve el issue a quien escribe la spec). Un repositorio privado se lee con el secreto de solo lectura `RELEVO_LINKS_TOKEN`; uno público no necesita ninguno. El issue espera hasta que el otro se cierre como completado, y lo nota en el horario de la cola, porque los eventos no cruzan repositorios.

```markdown
Depends-on: #3, acme/api#12
```

El issue no empieza hasta que cada issue listado esté cerrado como completado (su pull request fusionado). Hasta entonces tiene la etiqueta de bloqueado y empieza solo después.

### 4. Documentación (opcional)

Cuando quien escribe la spec acordó términos o decisiones que deben quedar registrados, el issue los lleva en una sección `## Documentation`, con el texto exacto. `go` hace que el desarrollo escriba ese texto y los archivos llegan en el mismo pull request que la funcionalidad, así nadie tiene que subir la documentación a mano.

```markdown
## Documentation

- Add these entries to `GLOSSARY.md`, under its existing heading, after the existing ones, exactly as written. They are vocabulary only; nothing else in that file changes.

**Build number**:
The number after the `+` in the `version` of `pubspec.yaml`, shown in the app bar subtitle as "Build N".
_Avoid_: Build label, build, build version
```

Una entrada de glosario es un nombre, una definición de una o dos frases y las palabras que se deben evitar. Un registro de decisión es un título y un texto, sin número: se numera cuando se escribe (el número más alto de `docs/adr/` más uno). La sección nombra solo `GLOSSARY.md` y `docs/adr/`. No es un escenario ni un caso borde, y un issue es válido con ella o sin ella.

### 5. Archivos de dependencias que el cambio puede tocar (opcional)

Una ejecución sin supervisión nunca cambia los workflows (`.github/`), `relevo.yml`, `.relevo/`, las carpetas de skills, el archivo de reglas del proyecto ni un `CLAUDE.md`, `AGENTS.md` o `GEMINI.md` en cualquier carpeta, y no cambia los manifiestos de dependencias ni los archivos de bloqueo (`pubspec.yaml`, `pubspec.lock`, `package.json`, `composer.json` y sus archivos de bloqueo) salvo que el issue lo diga. Cuando el cambio necesita una dependencia nueva, lista los archivos que puede tocar:

```markdown
Allow-paths: pubspec.yaml, pubspec.lock
```

Cada entrada es una ruta o un patrón (`*` se queda dentro de una carpeta, `**` cruza carpetas; un nombre sin barra coincide a cualquier profundidad). El primer grupo nunca puede permitirse: listar `.github/workflows/ci.yml` o `**` hace que el issue falle su comprobación. Sin la línea, una ejecución que toca un archivo de dependencias termina en `build-failed` con el motivo "protected path in the diff".

### 6. Plataforma (cuando el repositorio tiene varias)

Cuando `relevo.yml` declara más de una plataforma (un front y un back en un repositorio, por ejemplo), el issue dice para cuál es:

```markdown
Platform: web
```

El nombre es una de las claves de `platforms` en `relevo.yml`. Con una sola plataforma la línea es opcional. Un issue pertenece a una plataforma; una funcionalidad que necesita dos son dos issues, el front dependiendo del back con `Depends-on:`. Sin la línea, o con un nombre que no existe, el issue vuelve a quien escribe la spec con la lista de plataformas. Una ejecución sin supervisión cambia solo archivos dentro de la carpeta de la plataforma (más la especificación del propio cambio, `GLOSSARY.md` y `docs/adr/`); para dejarle tocar una carpeta compartida, lístala en `Allow-paths:`.

### 7. Lo que dejó decidido el acuerdo (secciones opcionales)

Estas secciones llevan lo que `/relevo:think` decidió además de los escenarios. `go` las copia palabra por palabra al `design.md` del cambio bajo "From the issue: <Section>", y QA rechaza una construcción que rompa una decisión o una restricción, citando su id. Los encabezados van siempre en inglés; los contenidos, en el idioma del repositorio.

```markdown
## Outcome
La lista muestra los cumpleaños de hoy y nada más.

## Decisions

### D1. Ordenar por nombre
Decided: la lista se ordena por nombre.
Why: la gente busca a una persona, no una fecha.
Discarded: ordenar por fecha (nadie lo pidió).

## Constraints

- C1: la lista carga en menos de un segundo con 500 clientes.

## Code pointers

- `lib/clients/repository.dart`: donde se leen los clientes.

## Verification

- En un dispositivo con la cuenta de prueba "demo", la lista se desplaza sin saltos.

## Assumptions

- Los cumpleaños se leen de la tabla de clientes.

## Open questions
```

- Una decisión es `### D<número>. <título>`, una restricción es `- C<número>: <límite>`. Los ids no se repiten.
- Un code pointer a un archivo de otro repositorio se escribe `owner/repo:path` entre comillas invertidas, y el repositorio debe estar en `links` de `relevo.yml`. `go` lo obtiene para quien construye, que lo lee como una pista que comprobar, igual que cualquier pointer. Cuenta para las cinco referencias de la sección siguiente. Escribe el proceso que sigue en `Decisions` y `Constraints`; el pointer solo nombra los archivos que quien construye debe ver.
- **`Open questions` bloquea la construcción.** Un issue que tiene una pregunta ahí, o el texto `NEEDS CLARIFICATION` en cualquier parte, falla la comprobación y vuelve a quien lo escribió como ambiguo. Responde la pregunta y borra la sección.
- `Related: #14, #15` lista issues de la misma idea. Solo informa; lo que bloquea es `Depends-on:`.
- Un cuerpo de más de unos 8.000 caracteres pasa con un aviso: los issues más cortos y bien delimitados se construyen mejor.

### 8. Referencia de diseño (opcional)

Cuando la pantalla debe verse como algo, señálalo. Una viñeta por referencia, como máximo cinco junto con los code pointers de otros repositorios, y cada una dice después de los dos puntos qué debe coincidir (estructura, espaciado, tipografía, color, estados):

```markdown
## Design reference

- `design/home.png`: estructura, espaciado y color de la lista
- https://github.com/user-attachments/assets/0a1b2c3d-1111-2222-3333-444455556666: el estado vacío
- `acme/design:components/Card.vue`: la tarjeta que se reutiliza; conserva sus estados
```

- Un archivo de este repositorio se escribe entre comillas invertidas y debe existir; siempre está disponible para quien construye.
- Un archivo de otro repositorio se escribe `owner/repo:path`, y el repositorio debe estar en `links` de `relevo.yml`. Puede ser texto de hasta 200 KB o una imagen PNG, JPEG, GIF o WebP de hasta 5 MB, y no depende de `design.images`: alguien lo subió a propósito. Un repositorio privado se lee en la nube con el secreto `RELEVO_LINKS_TOKEN`, que necesita acceso de lectura a su contenido.
- Una imagen se pega en el issue desde su página web (GitHub no tiene forma de adjuntar una desde una herramienta) y GitHub escribe el enlace. Se descarga y se muestra al modelo solo cuando `design.images` es `true` en `relevo.yml`, porque una captura puede mostrar datos de clientes. Si no, sube la imagen al repositorio y señala el archivo.
- El código de ejemplo va en un bloque de código en la misma sección.
- `go` copia la sección al diseño, añade un escenario "Matches the reference <nombre>" por cada viñeta, y QA comprueba el código contra ella. En la revisión ese escenario es una línea que confirmas mirando tu pantalla. Si una referencia no se puede obtener, el issue vuelve a quien lo escribió diciendo cuál.

**Una vista previa elegida en `think`.** Cuando elegiste una de las vistas previas en HTML que dibujó `think`, `issue` la escribe aquí como código de ejemplo, en una viñeta que dice qué debe coincidir. En la web: la estructura, los tokens y los estados, no el texto de ejemplo ni los píxeles exactos. En un boceto móvil: la disposición, el espaciado, los estados y el papel de cada color, y que su marcado no debe reproducirse (el boceto es aproximado, no una captura de la app); la decisión con su tabla de estados va en `Decisions`.

````markdown
## Design reference

- Vista A (aprobada en `think`): la estructura, los tokens `--app-primary` y `--app-surface`, y los cinco estados; no los nombres de ejemplo

```html
<!-- Proposal: option A. Tokens: --app-primary (lib/theme/colors.dart:3) -->
<main>…</main>
```
````

Límites del código de ejemplo, que tiene los suyos: no cuenta para el aviso de 8.000 caracteres del texto. Un bloque de más de 16 KB da un aviso y de más de 32 KB falla, todos los bloques juntos por encima de 32 KB dan un aviso, y un cuerpo de más de 65.536 caracteres (lo que acepta GitHub) falla. Para un archivo más grande, súbelo al repositorio y señálalo con una viñeta, o sube una imagen del boceto y señala esa.

**Tamaño, archivos de fuera y pantalla nueva.** La comprobación avisa, y nunca falla, cuando un borrador tiene más de 10 escenarios `WHEN` / `THEN` (los casos borde no cuentan; exactamente 10 está bien) e `issue` propone cómo dividirlo, y cuando una línea pide cambiar un archivo fuera de la carpeta de la plataforma que ninguna línea `Allow-paths:` cubre, e `issue` propone esa línea y la escribe solo si la aceptas (`GLOSSARY.md`, `docs/adr/` y `openspec/` nunca se reportan, ni nada cuando la plataforma es la raíz). `issue` también pide una referencia o un boceto aprobado cuando el borrador es de una pantalla que aún no existe y no tiene sección `Design reference`. Puedes rechazar cada aviso y el issue se crea.

**Palabras vagas de apariencia.** La comprobación avisa, y nunca falla, cuando un escenario, una decisión, una restricción o una viñeta de referencia dice cómo debe verse algo sin decir qué construir (por ejemplo «discreto», «moderno», «limpio»). `issue` muestra cada aviso y pregunta qué valor, token o referencia se quiere decir. Una frase que da un número con unidad, un token entre comillas invertidas o una referencia no se marca. Si quieres la palabra, dilo y se queda. Las listas existen en inglés y español; cualquier otro idioma usa la de inglés.
### 9. Insumos externos (opcional)

Cuando el trabajo necesita algo que no está en el repositorio (una clave, un archivo, un endpoint, otro repositorio), dilo. Un script comprueba lo que puede antes de que empiece la construcción, para que el issue no gaste una construcción y un reintento en algo que no puede salir bien:

```markdown
## External inputs

- file: `design/logo.svg`: el logo de la pantalla de acceso
- link: `acme/api:schema/schema.graphqls`: el schema del que se generan los tipos
- secret: `RECAPTCHA_SITE_KEY`: la clave de la pantalla de acceso
- variable: `API_URL`: la dirección del backend
- manual: los términos de uso: el cliente envía el texto
```

- Un bullet por insumo, `<tipo>: <nombre>: <para qué sirve>`. Los tipos son `file` (una ruta de este repositorio), `link` (`owner/repo:path` de un repositorio vinculado), `secret` y `variable` (el nombre de un secreto o de una variable del repositorio) y `manual` (cualquier cosa que una persona tiene que confirmar).
- `file` debe existir en la rama base cuando empieza la construcción, y un `link` nombra un repositorio que está en `links` de `relevo.yml`. Escribe entre acentos graves una ruta, un `owner/repo:path` y el nombre de un secreto o de una variable.
- Escribe el **nombre** de un secreto o de una variable, nunca su valor. Solo se comprueba que exista: el valor nunca se lee, se imprime ni se guarda. Un nombre sin acentos graves se rechaza, porque un nombre largo se parece a un valor para el escaneo de credenciales.
- `manual` nunca bloquea la construcción: el mensaje de entrega lo lista para que una persona lo confirme. Un insumo de un tipo que el job de construcción no puede comprobar (por ejemplo, un secreto que el job no ve) se trata igual.
- Un insumo que falta devuelve el issue a `needs-spec` con el motivo `inputs`, antes de que empiece el agente y sin gastar un turno del modelo. El comentario nombra cada insumo que falta.
- La sección es opcional. `/relevo:issue` pregunta por los insumos del trabajo y la escribe.

### 10. Contradicciones con las reglas del proyecto (se comprueba, no hay nada que escribir)

Antes de crear el issue, y otra vez antes de que un build gaste un turno de modelo, un script compara cada línea de `## Out of scope` con las reglas del proyecto (`qa.rules_from`) y con los escenarios del propio issue. Si una línea de `Out of scope` excluye algo que una regla exige, o limita algo que un escenario necesita, el issue vuelve a quien lo escribió con las dos líneas citadas (archivo y línea de la regla, el escenario y el límite). El script nunca decide cuál gana: lo decides tú.

- Para cambiar el issue, edita la línea o el escenario.
- Para saltarte la regla a propósito, déjalo escrito en una decisión: agrega la línea `Overrides: CLAUDE.md:12` (archivo y línea de la regla) dentro de un bloque `### D<n>.` de `## Decisions`. La comprobación salta esa regla y QA sigue la decisión.
- Una regla es un requisito salvo que el archivo de reglas la marque como consejo: escribe `[advice]` en su línea, o en un encabezado para marcar todo lo que está debajo. Una regla marcada `[advice]` nunca bloquea, y un hallazgo que trata solo de ella (su texto repite las palabras de la línea) es una nota; un hallazgo del revisor `spec`, `security` o `code` que describe otro problema bloquea aunque cite una línea de consejo.

Una regla que el issue no salta sigue bloqueando en QA: un revisor que encuentra un cambio que la rompe la cita como `Rule: <archivo>:<línea> "<sus palabras>"`, y el build falla aunque el hallazgo venga del revisor `interface` en el último intento.

### 11. Rutas protegidas y nombres sin confirmar (se avisa, no hay nada que escribir)

Mientras escribes el issue, un script avisa de dos cosas y nunca hace fallar la comprobación: una ruta que una corrida sin supervisión no cambia (el archivo de reglas, un `CLAUDE.md`, `AGENTS.md` o `GEMINI.md` en cualquier carpeta, un workflow, `relevo.yml`, una carpeta de skills, o un manifiesto de dependencias que ninguna línea `Allow-paths:` cubre) que una línea pide cambiar o, las duras, solo nombra; y un supuesto de `## Assumptions` sobre algo fuera del repositorio (un permiso, endpoint, campo o claim, escrito entre comillas invertidas) que ningún archivo del repositorio contiene. No se leen las líneas de `Out of scope`, `Code pointers`, `Design reference`, `External inputs`, el código entre cercas ni las líneas que dicen "no cambiar".

- Para una ruta protegida: una persona hace esa edición y el issue la deja fuera, o la tarea se reescribe para que nada la necesite; para un manifiesto de dependencias, también se lista en `Allow-paths:`. Una ruta dura no se puede listar ahí, y la comprobación dice por qué. Si el build llega hasta ahí, la comprobación de la especificación y la guarda del commit igual detienen el cambio, y el comentario nombra la política ("una corrida sin supervisión no puede editar este archivo").
- Para un nombre sin confirmar: confírmalo y escríbelo en `Data contract`, `Decisions` o `Constraints`; o déjalo como insumo `manual` en `External inputs`, y el build sigue y el traspaso lo lista en "Supuesto, sin confirmar"; o escríbelo en `## Open questions`, y el build espera hasta que una persona responda.

El traspaso también lista, en "Código compartido tocado", los archivos del build que más de un archivo importa o que viven en una carpeta compartida (`components/`, `shared/`, `common/`...). Es información para quien revisa; no se bloquea nada.

### 12. Un patrón a seguir (opcional)

```markdown
Pattern: #12
```

Nombra un issue de este repositorio cuyo cambio ya está fusionado y que resolvió el mismo tipo de trabajo (una pantalla, un endpoint, un formulario). `go` busca el pull request que lo cerró en la rama base y le da al desarrollador su diff como plantilla. Solo se lee un `#N` de este repositorio; otro repositorio, varios números o una segunda línea se informan y se ignoran. Un patrón que no existe o cuyo cambio aún no está fusionado detiene la construcción antes de empezar, con la razón `inputs`; una consulta que falla (sin red) nunca bloquea y se lista como no verificada. El cambio se encuentra por el pull request que menciona `#N` (en su título o cuerpo, como los pull requests de Relevo) y se fusionó en la rama base cuando se cerró el issue; un cambio hecho a mano que nunca nombra el issue se informa como no fusionado.

La línea sola no cambia cómo se construyen las tareas. Lo que vuelve *replicada* a una construcción es la receta que la especificación escribe en `tasks.md` (su formato está en [Dónde corre `go`](execution.es.md#construcciones-replicadas)) y que un script verifica. Cada réplica necesita un mapa de renombres y las diferencias de su objetivo, así que el issue debe listar las diferencias de cada objetivo, o vuelve a quien escribe la spec (razón `missing`). El primer objetivo se construye normal y debe pasar el gate y los lentes de QA antes de que empiece cualquier réplica; cada réplica es luego un lanzamiento del desarrollador, con un modelo más barato cuando el desarrollador está en `auto` (un nombre por debajo del modelo planeado de `agents.ladder`, nunca bajo el piso del desarrollador; con un modelo escrito en `relevo.yml`, que es lo que hay por defecto, cada réplica usa ese modelo: ver [Dónde corre `go`](execution.es.md#construcciones-replicadas)), comprobada por el gate antes de la siguiente, y construida por el modelo planeado si falla dos veces. Las réplicas pasan por las mismas rutas protegidas, escaneos, QA y `limits.run_max_cost` que cualquier otro trabajo.

## Qué cambia en un proyecto sin GitHub

Con `tracker: files` el issue es el archivo `.relevo/issues/<n>.md`: su primer encabezado es el título y las secciones son las de arriba. Se le aplican las mismas comprobaciones. No hay hito, responsable ni repositorio que escribir, y `Depends-on: #N` solo puede nombrar otro issue del proyecto, que debe estar fusionado antes de que este empiece. Aprobar el issue guarda el hash de su texto, así que editarlo después retira la aprobación, igual que en GitHub.

## Qué más necesita `go` del issue

- **Una persona asignada.** Esa persona recibe el trabajo construido y lo revisa en un dispositivo.
- **La etiqueta ready**, aplicada por alguien con permiso de escritura en el repositorio, cuando la spec está terminada. Es la aprobación y no inicia nada: el build se pide con la etiqueta `go` o se inicia con `/relevo:go <n>`. Editar el título o la descripción después de `ready` retira la aprobación, y el issue hay que aprobarlo otra vez.

Si falta alguno de estos, no se construye nada y un comentario dice cuál.

**Un hito es opcional, y conviene tenerlo.** Dice a qué lote o corte pertenece el issue, y `/relevo:status` resume cada hito y avisa cuando el trabajo en cola excede lo que el equipo puede revisar antes de su fecha. `go` construye un issue que no tiene hito, y `/relevo:issue` ofrece los hitos abiertos y acepta `ninguno`.

## Lo que `go` nunca hace

Nunca inventa escenarios ni casos borde. Si faltan, el issue vuelve a quien escribe la spec con la lista de lo que falta.

Todo lo que en el issue sea ambiguo de un modo que cambie el comportamiento visible se trata como un defecto de la spec, no se adivina. Las ambigüedades pequeñas se resuelven con una suposición razonable que queda escrita en el `design.md` del cambio.

### 9. El modelo de este issue (opcional)

Cuando un rol de `agents` en `relevo.yml` es `auto`, el issue puede pedir un modelo con una línea cada uno, fuera de cualquier bloque de código:

```markdown
Model: haiku
QA-model: sonnet
```

`Model:` es para el desarrollador y `QA-model:` para todas las lentes de QA. El valor es un solo nombre de modelo de `agents.ladder`. Puede elegir cualquier modelo entre el piso (`floor`) y el techo (`ceiling`) del rol: un valor por encima del techo se baja hasta él y uno por debajo del piso se sube hasta él, y el plan lo dice (cada lente de QA con su propio rango); un nombre que no está en la escalera se ignora, y con `trust: public` las líneas se ignoran. Un rol que no es `auto` conserva el modelo escrito en `relevo.yml`. La comprobación del issue acepta las líneas y solo avisa de una que no se puede leer. Son parte del texto, así que editar una después de `ready` retira la aprobación. Mira [Elegir el modelo de cada issue](configuration.es.md#elegir-el-modelo-de-cada-issue-auto).
