// Getting started (/getting-started/): the install command and first-tree example are prerendered
// (src/content-build.ts); this shows their Copy buttons where the Clipboard API is available.
import { startPage } from './page';

function wireCopyButtons(): void {
  if (!navigator.clipboard) return;
  const status = document.querySelector<HTMLElement>('.copy-status');
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-copy]')) {
    const source = document.getElementById(button.dataset.copy ?? '');
    if (!source) continue;
    const label = source.id === 'install-command' ? 'install command' : 'example';
    button.setAttribute('aria-label', `Copy the ${label}`);
    button.hidden = false;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(source.textContent ?? '');
        button.textContent = 'Copied';
        if (status) status.textContent = `Copied the ${label} to the clipboard.`;
      } catch {
        button.textContent = 'Copy failed';
        if (status) status.textContent = 'Could not copy: select the text and copy it yourself.';
      }
      setTimeout(() => (button.textContent = 'Copy'), 2000);
    });
  }
}

wireCopyButtons();
startPage('getting-started');
