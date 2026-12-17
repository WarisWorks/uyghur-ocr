import { lazy, Suspense } from 'react';
import { usePathname, routeFor } from './routing/router';

// The OCR page carries the engine (tesseract.js), pdf.js and the lexicon, so
// it is its own chunk, loaded only when /ocr is opened.
const OcrPage = lazy(() => import('./pages/OcrPage'));

function App() {
  const route = routeFor(usePathname());

  return (
    <Suspense fallback={<div className="min-h-screen bg-black" />}>
      {/* Step 1 of the split: both routes still show the original page. */}
      <OcrPage route={route} />
    </Suspense>
  );
}

export default App;
