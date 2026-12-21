import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// jsdom does not implement scrolling.
if (typeof window !== 'undefined') window.scrollTo = (() => undefined) as typeof window.scrollTo;
