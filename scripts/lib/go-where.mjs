// Where `/relevo:go` runs, whether the cloud can build, and what to do about `--here` and `--local`. Implements the requirements "Go does
// not build in a remote session" and "Go builds in a remote session when the person types --here" of the web-sessions specification:
// a session of Claude Code on the web builds nothing unless the person typed --here; it may then only offer the build request.

import { isRemote } from './gh-web.mjs';
import { cloudBuilds, credentialMode } from './execution-mode.mjs';

const GEMINI_SECRET = 'GEMINI_API_KEY';

/**
 * Whether the cloud can answer a `go` label: the go workflow is on the default branch, a model credential exists and
 * RELEVO_CLOUD_GO is not `off`. `secrets` is null when the names could not be read (they need admin access): the credential
 * is then unknown, not missing, and the go workflow itself says so on the issue if it is missing.
 * Returns { builds, reason: null | 'no_workflow' | 'no_credential' | 'paused', credential: 'present' | 'missing' | 'unknown' }.
 */
export function cloudState({ workflowPresent, secrets = null, variable = null, agentBuild = 'claude' }) {
  const credential = !Array.isArray(secrets)
    ? 'unknown'
    : (agentBuild === 'antigravity' ? secrets.includes(GEMINI_SECRET) : credentialMode(secrets).usable) ? 'present' : 'missing';
  if (!workflowPresent) return { builds: false, reason: 'no_workflow', credential };
  if (!cloudBuilds({ workflowPresent, variable })) return { builds: false, reason: 'paused', credential };
  if (credential === 'missing') return { builds: false, reason: 'no_credential', credential };
  return { builds: true, reason: null, credential };
}

const lang = (language) => (String(language ?? 'en').startsWith('es') ? 'es' : 'en');

const WHY = {
  en: 'This session has no hard limits of turns or cost, a build here would use the model and the context of this conversation, and tools of the project may be missing.',
  es: 'Esta sesión no tiene límites duros de turnos ni de coste, un build aquí usaría el modelo y el contexto de esta conversación, y pueden faltar herramientas del proyecto.',
};

const CLOUD_REASON = {
  no_workflow: { en: 'the go workflow is not installed (/relevo:init installs it)', es: 'el workflow go no está instalado (/relevo:init lo instala)' },
  no_credential: { en: 'the repository has no secret ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN', es: 'el repositorio no tiene el secreto ANTHROPIC_API_KEY ni CLAUDE_CODE_OAUTH_TOKEN' },
  paused: { en: 'RELEVO_CLOUD_GO is off', es: 'RELEVO_CLOUD_GO está en off' },
};

/** The ways out of a session on the web: the option, the label (only when the cloud can build) and a session on the person's own machine. */
function waysOut({ cloud, language, issue = null }) {
  const l = lang(language);
  const n = issue ?? '<n>';
  const here = l === 'es' ? `\`/relevo:go ${n} --here\` para construir en esta sesión` : `\`/relevo:go ${n} --here\` to build in this session`;
  const label = l === 'es' ? 'la etiqueta `go` para que lo construya la nube' : 'the `go` label so that the cloud builds it';
  const machine = l === 'es' ? 'una sesión en tu propia máquina' : 'a session on your own machine';
  const list = cloud.builds ? [here, label, machine] : [here, machine];
  const joined = `${list.slice(0, -1).join(', ')} ${l === 'es' ? 'o' : 'or'} ${list.at(-1)}`;
  const down = cloud.builds ? '' : ` ${l === 'es' ? `La nube no puede construirlo ahora: ${CLOUD_REASON[cloud.reason]?.es ?? ''}.` : `The cloud cannot build it now: ${CLOUD_REASON[cloud.reason]?.en ?? ''}.`}`;
  return `${l === 'es' ? 'Opciones' : 'Ways out'}: ${joined}.${down}`;
}

/**
 * What the skill does in this session. `here` and `local` are the options of the command; `recovery` is that of a failed build
 * or of an issue that does not exist ({ kind, line }), else null: its line is shown, and the ways out only when it is to resume.
 *   mode 'machine'      not a web session: build as usual (`note: 'here_not_needed'` and its line when `here` was typed)
 *   mode 'build_here'   a web session and `--here` without `--local`: build in this session
 *   mode 'refuse_local' a web session and `--local`, with or without `--here`: nothing is built
 *   mode 'offer'        a web session and neither: nothing is built, the `go` label is offered
 * `message` is what the person reads in the last two (and the note line in the first); it is null otherwise.
 */
export function decideMode({ remote, here = false, local = false, cloud, language = 'en', issue = null, recovery = null }) {
  const l = lang(language);
  if (!remote) {
    const message = here ? (l === 'es' ? '--here no hacía falta aquí: la sesión construye como lo hace sin la opción.' : '--here was not needed here: the session builds as it does without the option.') : null;
    return { mode: 'machine', note: here ? 'here_not_needed' : null, message };
  }
  const ways = !recovery || recovery.kind === 'resume' ? waysOut({ cloud, language, issue }) : null;
  if (local) {
    const lead = l === 'es' ? '`--local` no funciona en la web: arranca un proceso aparte con límites duros que esta sesión no puede lanzar.' : '`--local` does not work on the web: it starts a separate process with hard limits that this session cannot run.';
    return { mode: 'refuse_local', note: null, message: [lead, recovery?.line, ways].filter(Boolean).join(recovery ? '\n' : ' ') };
  }
  if (here) return { mode: 'build_here', note: null, message: null };
  return { mode: 'offer', note: null, message: [recovery?.line, ways && `${WHY[l]} ${ways}`].filter(Boolean).join('\n') };
}

/** Where the skill runs: a remote session (Claude Code on the web) or a machine, what the cloud can do, and what to do about the options. */
export function whereGoRuns({ env = process.env, here = false, local = false, language = 'en', issue = null, recovery = null, ...facts }) {
  const remote = isRemote(env);
  const cloud = cloudState(facts);
  return { remote, cloud, recovery, ...decideMode({ remote, here, local, cloud, language, issue, recovery }) };
}

/**
 * Read the facts with a `gh` client (`(args) -> stdout`, throws on failure): the workflow file on the default branch, the names
 * of the secrets and the variable that pauses the cloud. Nothing is changed.
 */
export function readCloudFacts({ gh, repo }) {
  const api = (path) => JSON.parse(gh(['api', path]));
  let workflowPresent = false;
  try {
    api(`repos/${repo}/contents/.github/workflows/relevo-go.yml`);
    workflowPresent = true;
  } catch {
    workflowPresent = false;
  }
  let secrets = null;
  try {
    secrets = (api(`repos/${repo}/actions/secrets`).secrets ?? []).map((s) => s.name);
  } catch {
    secrets = null;
  }
  let variable = null;
  try {
    variable = api(`repos/${repo}/actions/variables/RELEVO_CLOUD_GO`).value ?? null;
  } catch {
    variable = null;
  }
  return { workflowPresent, secrets, variable };
}
