import os from 'os';
import { createWorker } from 'tesseract.js';

let workerPromise = null;
// Tesseract downloads the English language model on first use and caches it locally.
const getWorker = () => (workerPromise ||= createWorker('eng', 1, { cachePath: os.tmpdir(), logger: () => {} }));

/** OCR runs locally on the server; the prescription image is not sent to an external service. */
export async function ocrImage(buffer) {
  const worker = await getWorker();
  const { data } = await worker.recognize(buffer);
  return data.text || '';
}
