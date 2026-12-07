import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { foleyAudio } from './audio/foley';
import { TitleScene } from './scene/TitleScene';
import { SignpostUI } from './ui/SignpostUI';

async function bootstrap(): Promise<void> {
  const stageHost = document.getElementById('stage-host');
  const uiRoot = document.getElementById('ui-root');

  if (!stageHost || !uiRoot) {
    throw new Error('Missing #stage-host or #ui-root mount elements');
  }

  // Unlock Web Audio foley cleanly on first user pointer or keyboard interaction
  const unlockOnce = (): void => {
    foleyAudio.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });

  // Mount Diegetic Wooden Signpost UI
  new SignpostUI(uiRoot);

  // Mount PixiJS Style A Hillside Farm Title Scene
  const scene = new TitleScene(stageHost);
  await scene.init();

  // Register PWA auto-updating service worker
  registerSW({ immediate: true });
}

void bootstrap();
