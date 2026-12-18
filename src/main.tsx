import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

const rootEl = document.getElementById('root')!;
const root = createRoot(rootEl);

async function bootstrap() {
  try {
    const { default: AppRouter } = await import('./AppRouter.tsx');
    root.render(
      <StrictMode>
        <AppRouter />
      </StrictMode>
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Firebase configuration is unavailable.';
    const isDevRuntime =
      typeof import.meta !== 'undefined' &&
      typeof import.meta.env === 'object' &&
      import.meta.env.DEV === true &&
      import.meta.env.PROD !== true;

    if (isDevRuntime) {
      const { default: DevLocalFallbackApp } = await import(
        './components/DevLocalFallbackApp.tsx'
      );
      root.render(
        <StrictMode>
          <DevLocalFallbackApp configError={message} />
        </StrictMode>
      );
      return;
    }

    root.render(
      <StrictMode>
        <div className="min-h-screen bg-neutral-bg text-neutral-text flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-neutral-card border border-sage-tint rounded-2xl p-6 space-y-2 shadow-sm">
            <h1 className="text-lg font-semibold text-navy-deep">
              Application Configuration Error
            </h1>
            <p className="text-sm text-neutral-muted">{message}</p>
          </div>
        </div>
      </StrictMode>
    );
  }
}

void bootstrap();
