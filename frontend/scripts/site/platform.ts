/** The normal platform, with addresses that work for plain files in any folder. */
export * from '../../src/lib/platform';
export const serviceWorker = 'sw.js';
export const pdfWorkerUrl = (): string => new URL('pdf.worker.js', document.baseURI).href;
