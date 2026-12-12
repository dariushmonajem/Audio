// "Other tools" from the architecture diagram. Today: receipt OCR.
const path = require('path');
const { PyWorker } = require('../shared/pyWorker');

function createTools({ worker } = {}) {
  const ocr = worker || new PyWorker({ script: path.join(__dirname, 'ocr_worker.py'), timeoutMs: 60_000 });
  return {
    async readReceipt(imageBuffer) {
      const { text } = await ocr.call({ image_b64: imageBuffer.toString('base64') });
      return text;
    },
    close: () => ocr.close && ocr.close()
  };
}

module.exports = { createTools };
