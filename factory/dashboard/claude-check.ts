// Worker thread: runs `claude --version` and `claude auth status --json`.
// Starting claude.exe blocks for 1–3 s on Windows (even with Bun.spawn), so it must not run on the server's main thread.
declare var self: Worker;
self.onmessage = (e: MessageEvent<{ bin: string; cwd: string }>) => {
  const { bin, cwd } = e.data;
  const run = (args: string[]) => { try { return Bun.spawnSync([bin, ...args], { cwd, stdout: 'pipe', stderr: 'pipe' }).stdout.toString(); } catch { return ''; } };
  postMessage({ version: run(['--version']), auth: run(['auth', 'status', '--json']) });
};
