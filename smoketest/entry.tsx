import { createRoot } from 'react-dom/client';
import App from '../src/App';

const rootEl = document.getElementById('root')!;
try {
  const root = createRoot(rootEl);
  root.render(<App />);
  console.log('SMOKE: render() called, no sync throw');
} catch (e: any) {
  console.log('SMOKE_RESULT=RENDER_THROW');
  console.log('SMOKE_MSG=' + (e && e.message));
  console.log((e && e.stack) || 'no-stack');
}
