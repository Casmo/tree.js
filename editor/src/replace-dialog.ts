// The replace-work prompt for a deep link (`?start=`) arriving over edited work, as a modal <dialog>.
// "Keep my work" is focused first and Escape keeps the work too: nothing is lost by accident.

/** Asks "Replace your current work with <label>?"; resolves true for Replace, false for Keep my work (or Escape). */
export function confirmReplaceDialog(label: string): Promise<boolean> {
  const dialog = document.createElement('dialog');
  dialog.id = 'replace-work';
  dialog.setAttribute('aria-labelledby', 'replace-work-title');
  const title = document.createElement('h2');
  title.id = 'replace-work-title';
  title.textContent = `Replace your current work with ${label}?`;
  const form = document.createElement('form');
  form.method = 'dialog';
  const replace = document.createElement('button');
  replace.value = 'replace';
  replace.textContent = 'Replace';
  const keep = document.createElement('button');
  keep.value = 'keep';
  keep.textContent = 'Keep my work';
  form.append(replace, keep);
  dialog.append(title, form);
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'replace');
      dialog.remove();
    });
    dialog.showModal();
    keep.focus();
  });
}
