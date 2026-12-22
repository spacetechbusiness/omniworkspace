// Encode CSV to rules off the main thread (a 3 MB CSV takes ~1.5 s); only rules come back.
import { encodeTable } from '@omni/multiomni';

self.onmessage = (e) => {
  const { id, csv } = e.data;
  try {
    const { table, stats } = encodeTable(csv);
    self.postMessage({ id, table, stats });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
