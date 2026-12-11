// Checks the AI-engine adapters (factory/dashboard/agents.ts) without running any AI:
// finding a CLI behind an npm .cmd shim, reading login status, the run commands, and reading each CLI's output.
// Run: bun factory/tests/agents.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS, AGENT_IDS, LIMIT_RE, adapterNote, agentCommands, flushFeed, loginSpec, parseLine, readAgentStatus, runSpec, type AgentId } from '../dashboard/agents';

let pass = 0, fail = 0;
const ok = (cond: unknown, name: string) => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}`); } };
const feed = (id: AgentId, lines: unknown[]) => { const f: any = { tools: 0 }; const ev = lines.flatMap((l) => parseLine(id, typeof l === 'string' ? l : JSON.stringify(l), f)); ev.push(...flushFeed(id, f)); return { ev, f }; };

// definitions
ok(AGENT_IDS.length === 5 && AGENT_IDS.every((id) => AGENTS[id].npm && AGENTS[id].bin && AGENTS[id].keyEnv.length), 'every AI has a package, a program and a key name');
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

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
