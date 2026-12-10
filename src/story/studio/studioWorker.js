// The one Worker of the studio (studioPrep.worker.js): the head's geometry baked, its dots
// unpacked, the particle targets worked out, all off the main thread. Made on first use.
// call() rejects where a Worker cannot be made or fails: the caller then does the same work
// itself, with the same functions, so the result is the same either way.
let worker;
let nextId = 0;

function get() {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./studioPrep.worker.js', import.meta.url), { type: 'module' });
    } catch {
      worker = null;
    }
  }
  return worker;
}

export function callStudioWorker(kind, payload, transfer = []) {
  const w = get();
  if (!w) return Promise.reject(new Error('no worker'));
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const done = () => {
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
    };
    const onMsg = (e) => {
      if (e.data?.id !== id) return;
      done();
      if (e.data.error) reject(new Error(e.data.error));
      else resolve(e.data);
    };
    const onErr = (e) => {
      done();
      if (worker === w) worker = null;
      w.terminate();
      reject(e);
    };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.postMessage({ id, kind, ...payload }, transfer);
  });
}
