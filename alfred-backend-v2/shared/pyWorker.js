// A long-running Python worker spoken to over stdin/stdout (one JSON object per line).
// Why not execFile per request? Loading a model takes seconds; keeping the process alive
// makes every request after the first fast, and requests are processed one at a time.
const { spawn } = require('child_process');
const readline = require('readline');

class PyWorker {
  constructor({ script, python = process.env.PYTHON || 'python3', args = [], timeoutMs = 120000, env = {} }) {
    Object.assign(this, { script, python, args, timeoutMs, env });
    this.proc = null;
    this.pending = new Map();
    this.nextId = 1;
    this.chain = Promise.resolve();
  }

  _start() {
    const proc = spawn(this.python, [this.script, ...this.args], {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8', ...this.env }
    });
    this.proc = proc;

    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      msg.ok ? p.resolve(msg) : p.reject(new Error(msg.error || 'worker error'));
    });

    const fail = (err) => {
      if (this.proc === proc) this.proc = null;
      for (const [id, p] of this.pending) {
        if (p.proc === proc) { clearTimeout(p.timer); p.reject(err); this.pending.delete(id); }
      }
    };
    proc.on('error', fail);
    proc.stdin.on('error', fail);
    proc.on('exit', (code) => fail(new Error(`worker exited (code ${code})`)));
  }

  _send(payload) {
    if (!this.proc) this._start();
    const id = this.nextId++;
    const proc = this.proc;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('worker timeout'));
        if (this.proc === proc) this.proc = null;
        proc.kill();
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer, proc });
      if (!proc.stdin.writable) {
        clearTimeout(timer);
        this.pending.delete(id);
        return reject(new Error('worker is not running'));
      }
      proc.stdin.write(JSON.stringify({ id, ...payload }) + '\n');
    });
  }

  /** Calls are serialised: the next one starts when the previous one settles. */
  call(payload) {
    const run = this.chain.then(() => this._send(payload));
    this.chain = run.catch(() => {});
    return run;
  }

  close() {
    if (this.proc) { this.proc.stdin.end(); this.proc.kill(); this.proc = null; }
  }
}

module.exports = { PyWorker };
