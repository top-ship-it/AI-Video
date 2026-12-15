// Worker thread: runs a few short CLI commands (version, login status) for an AI coding agent and returns their output.
// Starting these programs blocks for 1–3 s on Windows (even with Bun.spawn), so it must not run on the server's main thread.
declare var self: Worker;
type Job = { cmds: string[][]; cwd: string; env?: Record<string, string | undefined>; timeoutMs?: number };
self.onmessage = (e: MessageEvent<Job>) => {
  const { cmds, cwd, env, timeoutMs } = e.data;
  const out = cmds.map((c) => {
    try {
      // a program that hangs is stopped before the worker's own time limit (a stopped worker would leave it running)
      const r = Bun.spawnSync(c, { cwd, stdout: 'pipe', stderr: 'pipe', env: env ?? process.env, timeout: timeoutMs ?? 23_000, stdin: 'ignore' });
      if ((r as any).exitedDueToTimeout) return { code: -1, out: r.stdout?.toString() ?? '', err: 'timed out' };
      return { code: r.exitCode ?? -1, out: r.stdout.toString(), err: r.stderr.toString() };
    } catch (err) { return { code: -1, out: '', err: String((err as Error)?.message ?? err) }; }
  });
  postMessage(out);
};
