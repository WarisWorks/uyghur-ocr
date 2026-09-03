/**
 * Shared shapes for OCR results.
 *
 * The engine normalises Tesseract's output into these so that later stages —
 * the bounding-box editor, post-correction, and the export layer — do not have
 * to care whether a given result came from Tesseract or from a vision model.
 *
 * @typedef {object} OcrBox
 * @property {number} x0
 * @property {number} y0
 * @property {number} x1
 * @property {number} y1
 *
 * @typedef {object} OcrWord
 * @property {string} text
 * @property {number} confidence  0-100
 * @property {OcrBox} bbox
 *
 * @typedef {object} OcrLine
 * @property {string} text
 * @property {number} confidence  0-100
 * @property {OcrBox} bbox
 * @property {OcrWord[]} words
 *
 * @typedef {object} OcrResult
 * @property {string} text
 * @property {number} confidence         0-100, mean over recognised words
 * @property {OcrLine[]} lines
 * @property {string} language           the traineddata code used
 * @property {string} source             which engine produced this ('tesseract' | provider id)
 * @property {number} durationMs
 * @property {{width: number, height: number}} imageSize  size of the image the boxes refer to
 * @property {string[]} [preprocessSteps] what preprocessing was applied, for display
 */

export {};
