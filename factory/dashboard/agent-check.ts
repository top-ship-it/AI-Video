// Worker thread: runs a few short CLI commands (version, login status) for an AI coding agent and returns their output.
// Starting these programs blocks for 1–3 s on Windows (even with Bun.spawn), so it must not run on the server's main thread.
declare var self: Worker;
type Job = { cmds: string[][]; cwd: string; env?: Record<string, string | undefined> };
self.onmessage = (e: MessageEvent<Job>) => {
  const { cmds, cwd, env } = e.data;
  const out = cmds.map((c) => {
    try {
      const r = Bun.spawnSync(c, { cwd, stdout: 'pipe', stderr: 'pipe', env: env ?? process.env });
      return { code: r.exitCode ?? -1, out: r.stdout.toString(), err: r.stderr.toString() };
    } catch (err) { return { code: -1, out: '', err: String((err as Error)?.message ?? err) }; }
  });
  postMessage(out);
};
