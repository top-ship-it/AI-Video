// Checks the AI-engine adapters (factory/dashboard/agents.ts) without running any AI:
// finding a CLI behind an npm .cmd shim, reading login status, the run commands, and reading each CLI's output.
// Run: bun factory/tests/agents.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS, AGENT_IDS, LIMIT_RE, adapterNote, agentCommands, flushFeed, geminiAccountEnv, geminiAccountError, geminiCheckArgv, geminiProjectError, loginSpec, parseLine, readAgentStatus, readGeminiCheck, runSpec, type AgentId } from '../dashboard/agents';

let pass = 0, fail = 0;
const ok = (cond: unknown, name: string) => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}`); } };
const feed = (id: AgentId, lines: unknown[]) => { const f: any = { tools: 0 }; const ev = lines.flatMap((l) => parseLine(id, typeof l === 'string' ? l : JSON.stringify(l), f)); ev.push(...flushFeed(id, f)); return { ev, f }; };

// definitions
ok(AGENT_IDS.length === 6 && AGENT_IDS.every((id) => (AGENTS[id].npm || AGENTS[id].installCmd) && AGENTS[id].bin && AGENTS[id].keyEnv.length), 'every AI has an installer, a program and a key name');
ok(adapterNote('claude') === '' && /SKILL\.md/.test(adapterNote('codex')) && /\.env\.local/.test(adapterNote('gemini')), 'only non-Claude agents get the adapter note');

// status
ok(readAgentStatus('codex', [{ code: 0, out: 'codex-cli 0.177.1', err: '' }, { code: 0, out: '', err: 'Logged in using ChatGPT' }]).loggedIn === true, 'codex: ChatGPT login');
ok(readAgentStatus('codex', [{ code: 0, out: 'codex-cli 0.177.1', err: '' }, { code: 1, out: '', err: 'Not logged in' }]).loggedIn === false, 'codex: not logged in');
ok(readAgentStatus('codex', [{ code: 0, out: 'codex-cli 0.177.1', err: '' }, { code: 0, out: '', err: '' }]).version === '0.177.1', 'codex: version');
ok(readAgentStatus('opencode', [{ code: 0, out: '2.5.1', err: '' }, { code: 0, out: '[{"id":"openrouter","name":"OpenRouter","connections":1}]', err: '' }]).loggedIn === true, 'opencode: provider signed in');
ok(readAgentStatus('opencode', [{ code: 0, out: '2.5.1', err: '' }, { code: 0, out: '[]', err: '' }]).loggedIn === false, 'opencode: none signed in');
ok(typeof readAgentStatus('gemini', [{ code: 0, out: '0.73.0', err: '' }]).loggedIn === 'boolean', 'gemini: login from the credentials file');
ok(agentCommands('codex', ['codex']).some((c) => c.join(' ') === 'codex login status'), 'codex: status command');

// run commands
const env: Record<string, string | undefined> = {};
const cx = runSpec('codex', { bin: ['codex'], prompt: 'P', model: 'm1', key: { name: 'OPENAI_API_KEY', value: 'k' }, root: '.', env, access: 'sandbox' });
ok(cx.argv.join(' ').includes('exec --json --skip-git-repo-check --sandbox workspace-write') && cx.argv.at(-1) === '-' && cx.stdin === 'P', 'codex: exec, sandbox, prompt on stdin');
ok(cx.argv.includes('sandbox_workspace_write.network_access=true') && cx.argv.includes('m1') && env.CODEX_API_KEY === 'k', 'codex: network on, model, API key for the run');
ok(runSpec('codex', { bin: ['codex'], prompt: 'P', key: null, root: '.', env: {}, access: 'full' }).argv.includes('--dangerously-bypass-approvals-and-sandbox'), 'codex: full access');
const genv: Record<string, string | undefined> = {};
const gm = runSpec('gemini', { bin: ['gemini'], prompt: 'P', key: null, root: '.', env: genv });
ok(gm.argv.join(' ').includes('--output-format stream-json --approval-mode yolo') && genv.GOOGLE_GENAI_USE_GCA === 'true' && genv.GEMINI_CLI_TRUST_WORKSPACE === 'true', 'gemini: headless with the Google login');
ok(runSpec('opencode', { bin: ['opencode'], prompt: 'P', model: 'openrouter/x', key: null, root: '.', env: {} }).argv.join(' ') === 'opencode run --format json --auto -m openrouter/x', 'opencode: run command');
const cp = runSpec('copilot', { bin: ['copilot'], prompt: 'P', key: null, root: '.', env: {} });
ok(cp.argv.includes('--allow-all') && cp.argv.includes('--no-ask-user') && cp.argv.includes('read(.env.local)'), 'copilot: allow all, no questions, .env.local denied');

// sign-in
const dev = loginSpec('codex', ['codex'], '.');
const shown = '\x1b[0mFollow these steps to sign in with ChatGPT using device code authorization:\n\n1. Open this link in your browser and sign in to your account\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\n\n2. Enter this one-time code (expires in 15 minutes)\n   \x1b[94mABCD-12345\x1b[0m\n'.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const found = dev.find!(shown);
ok(dev.mode === 'device' && found.url === 'https://auth.openai.com/codex/device' && found.code === 'ABCD-12345', 'codex: device link and code read from the output');
const gh = loginSpec('copilot', ['copilot'], '.').find!('! First copy your one-time code: 1A2B-3C4D\n- Press Enter to open https://github.com/login/device in your browser...');
ok(gh.url === 'https://github.com/login/device' && gh.code === '1A2B-3C4D', 'copilot: GitHub device link and code');

// output → feed
const c1 = feed('codex', [
  { type: 'thread.started', thread_id: 't' },
  { type: 'item.started', item: { id: '1', type: 'command_execution', command: 'node factory/run.mjs plan', status: 'in_progress' } },
  { type: 'item.completed', item: { id: '1', type: 'command_execution', command: 'node factory/run.mjs plan', aggregated_output: 'boom', exit_code: 1, status: 'failed' } },
  { type: 'item.completed', item: { id: '2', type: 'file_change', changes: [{ path: 'factory/reels/x/script.md', kind: 'add' }], status: 'completed' } },
  { type: 'item.completed', item: { id: '3', type: 'agent_message', text: 'All done.\nReport written.' } },
  { type: 'turn.completed', usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 10 } },
]);
ok(c1.ev.some((e) => e.kind === 'tool' && e.text === '$ node factory/run.mjs plan') && c1.ev.some((e) => e.kind === 'warn' && /exit 1/.test(e.text)), 'codex: commands and failures');
ok(c1.ev.some((e) => e.text.includes('script.md (new)')) && c1.f.summary === 'Report written.' && c1.f.tokens.input === 100 && c1.f.tools === 2 && c1.f.turns === 1, 'codex: edits, summary, tokens');
const c2 = feed('codex', [{ type: 'turn.failed', error: { message: 'You’ve hit your usage limit. Try again at 3:20 PM.' } }]);
ok(c2.f.error && LIMIT_RE.test(c2.f.error), 'codex: usage limit is recognised');

const g1 = feed('gemini', [
  { type: 'init', session_id: 's', model: 'gemini-pro' },
  { type: 'message', role: 'assistant', content: 'Look', delta: true },
  { type: 'message', role: 'assistant', content: 'ing now.', delta: true },
  { type: 'tool_use', tool_name: 'run_shell_command', tool_id: 'a', parameters: { command: 'node factory/run.mjs plan' } },
  { type: 'tool_result', tool_id: 'a', status: 'error', error: { type: 'x', message: 'denied' } },
  { type: 'message', role: 'assistant', content: 'Finished the report.', delta: true },
  { type: 'result', status: 'success', stats: { input_tokens: 5, output_tokens: 2, duration_ms: 1000 } },
]);
ok(g1.ev.some((e) => e.kind === 'text' && e.text === 'Looking now.') && g1.ev.some((e) => e.text === '$ node factory/run.mjs plan') && g1.ev.some((e) => e.kind === 'warn' && e.text === 'denied'), 'gemini: streamed text joined, tools, tool errors');
ok(g1.f.summary === 'Finished the report.' && g1.f.tokens.input === 5 && g1.f.durationMs === 1000 && !g1.f.error, 'gemini: summary, tokens, no error');
ok(feed('gemini', [{ type: 'result', status: 'error', error: { message: 'You have exhausted your daily quota on this model.' } }]).f.error?.includes('quota'), 'gemini: quota error');

const o1 = feed('opencode', [
  { type: 'text', part: { text: 'Hello ' } }, { type: 'text', part: { text: 'there', time: { end: 1 } } },
  { type: 'tool_use', part: { tool: 'bash', state: { status: 'completed', input: { command: 'node factory/run.mjs plan' } } } },
  { type: 'step_finish', part: { cost: 0.0123, tokens: { input: 7, output: 3, cache: { read: 1, write: 0 } } } },
  { type: 'error', error: { type: 'APIError', message: 'rate limit exceeded' } },
]);
ok(o1.ev[0]?.text === 'Hello there' && o1.ev.some((e) => e.text === '$ node factory/run.mjs plan') && o1.f.costUsd === 0.0123 && o1.f.tokens.input === 7, 'opencode: text, tools, cost, tokens');
ok(o1.f.error === 'rate limit exceeded' && LIMIT_RE.test(o1.f.error), 'opencode: errors');

const p1 = feed('copilot', [
  { type: 'assistant.message_delta', data: { messageId: 'm', deltaContent: 'he' } },
  { type: 'tool.execution_start', data: { toolCallId: 't', toolName: 'powershell', arguments: { command: 'node factory/run.mjs plan' } } },
  { type: 'tool.execution_complete', data: { toolCallId: 't', success: false, error: { message: 'nope', code: 'failure' } } },
  { type: 'assistant.message', data: { messageId: 'm', content: 'Done. Report written.', toolRequests: [] } },
  { type: 'result', exitCode: 0, usage: { sessionDurationMs: 34 } },
  'some plain text line',
]);
ok(p1.ev.some((e) => e.text === '$ node factory/run.mjs plan') && p1.ev.some((e) => e.kind === 'warn' && e.text === 'nope') && p1.f.summary === 'Done. Report written.' && !p1.f.error, 'copilot: tools, failures, final message');
ok(p1.ev.some((e) => e.kind === 'log' && e.text === 'some plain text line'), 'non-JSON output shows as a log line');
ok(feed('claude', [{ type: 'result', subtype: 'success', result: 'ok\nfine', num_turns: 3, usage: { input_tokens: 1, output_tokens: 2 } }]).f.summary === 'fine', 'claude: unchanged result handling');

// the program behind an npm .cmd shim (Windows)
if (process.platform === 'win32') {
  const { resolveBin } = await import('../dashboard/agents');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-shim-'));
  const js = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
  fs.mkdirSync(path.dirname(js), { recursive: true }); fs.writeFileSync(js, '');
  const shim = path.join(dir, 'codex.cmd');
  fs.writeFileSync(shim, '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n)\r\n"%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');
  const old = process.env.PATH; process.env.PATH = `${dir};${old}`;
  const r = resolveBin('codex');
  process.env.PATH = old; fs.rmSync(dir, { recursive: true, force: true });
  ok(r?.[0] === 'node' && r?.[1] === js, 'a .cmd shim resolves to node + the CLI script');
}

// Gemini: is the signed-in Google account allowed? (texts as Gemini CLI 0.73 prints them, code_assist/setup.js)
{
  const pr = geminiAccountError('Error: This account requires setting the GOOGLE_CLOUD_PROJECT or GOOGLE_CLOUD_PROJECT_ID env var. See https://geminicli.com/docs/get-started/authentication/#set-gcp\n    at throwIneligibleOrProjectIdError (setup.js:221)');
  ok(pr?.ok === false && pr.problem === 'project-needed' && /work or school/.test(pr.message!) && /gmail/.test(pr.fix!), 'gemini: Workspace account without a Cloud project, in plain words');
  ok(geminiAccountError('Invalid Google Cloud Project ID: "123456789012". The GOOGLE_CLOUD_PROJECT ...')?.problem === 'project-number', 'gemini: project number instead of ID');
  const ie = geminiAccountError('IneligibleTierError: Your current account is not eligible for Gemini Code Assist for individuals because it is a Google Workspace account.\n\nIf you are using a Google Cloud or Enterprise account, ensure the GOOGLE_CLOUD_PROJECT ...');
  ok(ie?.problem === 'not-eligible' && /Workspace account/.test(ie.message!) && /gmail/.test(ie.fix!), 'gemini: ineligible account, with Google\'s own reason');
  const ended = readGeminiCheck({ code: 1, out: '', err: 'An unexpected critical error occurred: IneligibleTierError: This client is no longer supported for Gemini Code Assist for individuals. To continue using Gemini, please migrate to the Antigravity suite of products: https://antigravity.google\nIf you are using a Google Cloud or Enterprise account, ensure the GOOGLE_CLOUD_PROJECT or GOOGLE_CLOUD_PROJECT_ID environment variable is set' });
  ok(ended.problem === 'personal-login-ended' && /not a ban/.test(ended.message!) && /Antigravity CLI/.test(ended.fix!), 'gemini: personal sign-in ended by Google (real 15 Dec 2026 answer) is explained, not "try another account"');
  ok(geminiAccountError('Please set an Auth method in your settings.json or specify one of the following')?.problem === 'no-auth', 'gemini: no auth method');
  ok(geminiAccountError('invalid_grant: Token has been expired or revoked.')?.problem === 'expired', 'gemini: expired sign-in');
  ok(geminiAccountError('Gemini for Google Cloud API has not been used in project my-proj-1 before')?.problem === 'project-api', 'gemini: project without the Gemini API');
  ok(geminiAccountError('RESOURCE_EXHAUSTED: quota')?.ok === true, 'gemini: a used-up limit still means the account works');
  ok(geminiAccountError('everything fine') === null, 'gemini: no problem in ordinary text');
  ok(readGeminiCheck({ code: 0, out: '{"session_id":"x","response":"OK","stats":{}}', err: '' }).ok === true, 'gemini check: a JSON answer is ok');
  ok(readGeminiCheck({ code: 41, out: '', err: 'This account requires setting the GOOGLE_CLOUD_PROJECT env var.' }).problem === 'project-needed', 'gemini check: reads the error from stderr');
  ok(readGeminiCheck({ code: 1, out: '{"error":{"type":"Error","message":"Something odd"}}', err: '' }).message?.includes('Something odd'), 'gemini check: unknown error keeps its text');
  ok(readGeminiCheck({ code: -1, out: '', err: 'timed out' }).ok === null, 'gemini check: no answer in time is "not checked", not "not allowed"');
  ok(geminiProjectError('my-project-123') === null && geminiProjectError('') === null, 'gemini project: ID ok, empty ok');
  ok(/project ID/.test(geminiProjectError('123456789012')!) && !!geminiProjectError('My Project') && !!geminiProjectError(5), 'gemini project: number, spaces and non-text refused');
  const e1: Record<string, string | undefined> = { GOOGLE_CLOUD_PROJECT: 'old-project-1' };
  geminiAccountEnv(e1);
  ok(e1.GOOGLE_GENAI_USE_GCA === 'true' && e1.GOOGLE_CLOUD_PROJECT === undefined, 'gemini env: Google login, no stray project');
  const e2: Record<string, string | undefined> = {};
  runSpec('gemini', { bin: ['gemini'], prompt: 'P', key: null, root: '.', env: e2, project: 'my-project-123' });
  ok(e2.GOOGLE_CLOUD_PROJECT === 'my-project-123' && e2.GOOGLE_GENAI_USE_GCA === 'true', 'gemini run: the saved Cloud project is passed on');
  ok(geminiCheckArgv(['gemini']).join(' ') === 'gemini -p Reply with the single word OK. --output-format json', 'gemini check: one tiny prompt, JSON out');
}

// Antigravity CLI (agy): Google's replacement for Gemini CLI on personal accounts (examples from antigravity.google/docs/cli/headless)
{
  ok(AGENT_IDS.includes('antigravity') && AGENTS.antigravity.bin === 'agy' && /antigravity\.google\/cli\/install\.ps1/.test(AGENTS.antigravity.installCmd ?? ''), 'antigravity: listed, program agy, Google installer');
  ok(agentCommands('antigravity', ['agy']).some((c) => c.join(' ') === 'agy login --status'), 'antigravity: status command');
  ok(readAgentStatus('antigravity', [{ code: 0, out: 'agy 1.5.23', err: '' }, { code: 0, out: '', err: '' }]).loggedIn === true, 'antigravity: signed in (exit 0)');
  ok(readAgentStatus('antigravity', [{ code: 0, out: 'agy 1.5.23', err: '' }, { code: 1, out: '', err: '' }]).loggedIn === false, 'antigravity: not signed in (exit 1)');
  ok(readAgentStatus('antigravity', [{ code: 0, out: 'agy 1.5.23', err: '' }]).version === '1.5.23', 'antigravity: version');
  ok(readAgentStatus('antigravity', [{ code: 0, out: 'agy 1.5.31', err: '' }, { code: 0, out: 'Signed in as someone@example.com (Google OAuth).', err: '' }]).who === 'someone@example.com', 'antigravity: shows the signed-in account');
  ok(readAgentStatus('antigravity', [{ code: 0, out: 'agy 1.5.31', err: '' }, { code: 1, out: '', err: '' }]).who === undefined, 'antigravity: no account when signed out');
  const ls = loginSpec('antigravity', ['agy'], '.');
  ok(ls.mode === 'window' && ls.logout?.join(' ') === 'agy logout' && (process.platform !== 'win32' || ls.argv.join(' ').includes('login')), 'antigravity: sign-in window, sign-out command');
  const aenv: Record<string, string | undefined> = {};
  const sp = runSpec('antigravity', { bin: ['agy'], prompt: 'Make the reel', model: 'pro', key: null, root: '.', env: aenv });
  ok(sp.argv.join(' ') === 'agy --input-format stream-json --output-format stream-json --dangerously-skip-permissions --model pro --effort high', 'antigravity: headless stream-json run, auto-approve, model, effort');
  ok(JSON.parse(sp.stdin!.trim()).message.content === 'Make the reel' && aenv.GEMINI_API_KEY === undefined, 'antigravity: the prompt goes in on stdin; the account login, no key');
  const kenv: Record<string, string | undefined> = {};
  const kp = runSpec('antigravity', { bin: ['agy'], prompt: 'P', key: { name: 'GEMINI_API_KEY', value: 'k' }, root: '.', env: kenv });
  ok(kenv.GEMINI_API_KEY === 'k' && kp.argv.includes('{"modelProvider":"gemini"}'), 'antigravity: API key mode sets modelProvider for this run only');
  const a = feed('antigravity', [
    { event: 'init', conversation_id: 'c1', init: { cwd: 'D:/AI Video', tools: ['run_command'], permission_mode: 'always-proceed' } },
    { event: 'step_update', step_update: { conversation_id: 'c1', step_index: 2, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Making ' } },
    { event: 'step_update', step_update: { conversation_id: 'c1', step_index: 2, state: 'DONE', step_type: 'agent_response', text_delta: 'the reel.\n' } },
    { event: 'step_update', step_update: { conversation_id: 'c1', step_index: 4, state: 'DONE', step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'node factory/run.mjs plan' }, output: 'ok' } } },
    { event: 'step_update', step_update: { step_index: 5, state: 'DONE', step_type: 'tool', tool_info: { name: 'write_to_file', parameters: { TargetFile: 'factory/x.md' }, error: { type: 'denied', message: 'no access' } } } },
    { event: 'result', result: { conversation_id: 'c1', status: 'SUCCESS', response: 'Done: reel ready.\n', duration_seconds: 7.16, num_turns: 1, usage: { input_tokens: 10415, output_tokens: 657, thinking_tokens: 616, cache_read_tokens: 8113, total_tokens: 11072 } } },
  ]);
  ok(a.ev.some((e) => e.kind === 'info' && /always-proceed/.test(e.text)), 'antigravity feed: session start');
  ok(a.ev.some((e) => e.kind === 'text' && e.text === 'Making the reel.'), 'antigravity feed: streamed text joined');
  ok(a.ev.some((e) => e.kind === 'tool' && e.text === '$ node factory/run.mjs plan') && a.ev.some((e) => e.kind === 'tool' && /write_to_file factory/.test(e.text)), 'antigravity feed: commands and files');
  ok(a.ev.some((e) => e.kind === 'warn' && e.text === 'no access'), 'antigravity feed: a failed tool is a warning');
  ok(a.f.tools === 2 && a.f.turns === 1 && a.f.durationMs === 7160 && a.f.tokens?.input === 10415 && a.f.tokens?.reasoning === 616 && !a.f.error, 'antigravity feed: tools, turns, time, tokens');
  const bad = feed('antigravity', [{ event: 'result', result: { status: 'ERROR', error: 'quota exhausted' } }]);
  ok(bad.f.error === 'quota exhausted' && bad.ev.some((e) => e.kind === 'error'), 'antigravity feed: a failed run keeps its error');
  // Real agy 1.5.31 output on this PC (15 Dec 2026, Google AI Pro sign-in): a thinking step with no text, a shell command, read_file with Path
  const su = (s: any) => ({ event: 'step_update', step_update: { conversation_id: 'c', ...s } });
  const real = feed('antigravity', [
    { event: 'init', conversation_id: 'c', init: { cwd: 'D:\\x', tools: ['run_command', 'read_file'], permission_mode: 'always-proceed' } },
    su({ step_index: 0, state: 'DONE', step_type: 'user_input' }),
    su({ step_index: 1, state: 'DONE', step_type: 'agent_response', duration_seconds: 3.87, usage: { input_tokens: 19557, output_tokens: 160 } }),
    su({ step_index: 2, state: 'ACTIVE', step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'type note.txt' } } }),
    su({ step_index: 2, state: 'DONE', step_type: 'tool', tool_name: 'run_command', duration_seconds: 1.23, tool_info: { name: 'run_command', parameters: { CommandLine: 'type note.txt' }, output: 'Command exited with code 0.\n\nCommand output:\nhello\r\n' } }),
    su({ step_index: 4, state: 'DONE', step_type: 'tool', tool_name: 'read_file', tool_info: { name: 'read_file', parameters: { Path: 'factory/note.txt' }, output: '1 lines, 6 bytes' } }),
    su({ step_index: 5, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'hello' }),
    su({ step_index: 5, state: 'DONE', step_type: 'agent_response', text_delta: '\n', duration_seconds: 2.91 }),
    { event: 'result', result: { conversation_id: 'c', status: 'SUCCESS', response: 'hello\n', duration_seconds: 15.0702758, num_turns: 1, usage: { input_tokens: 24218, output_tokens: 353, thinking_tokens: 248, cache_read_tokens: 35036, total_tokens: 24571 } } },
  ]);
  ok(real.ev.filter((e) => e.kind === 'tool').map((e) => e.text).join(' | ') === '$ type note.txt | read_file factory/note.txt', 'antigravity real feed: command once, read_file shows its file (Path)');
  ok(real.ev.filter((e) => e.kind === 'text').map((e) => e.text).join('|') === 'hello' && real.f.summary === 'hello', 'antigravity real feed: answer text, no empty thinking lines');
  ok(real.f.tools === 2 && real.f.durationMs === 15070 && real.f.tokens?.input === 24218 && real.f.tokens?.cacheRead === 35036 && real.f.finished && !real.f.error, 'antigravity real feed: totals come from the result only (no double count)');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
