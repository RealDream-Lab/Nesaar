for (const button of document.querySelectorAll('[data-copy-target]')) {
  button.addEventListener('click', async () => {
    const field = document.getElementById(button.dataset.copyTarget);
    const status = document.getElementById(button.dataset.copyStatus);
    if (!(field instanceof HTMLTextAreaElement) || !(status instanceof HTMLElement)) return;

    button.disabled = true;
    status.textContent = '';
    status.removeAttribute('data-error');

    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(field.value);
        } catch {
          field.focus();
          field.select();
          if (!document.execCommand('copy')) throw new Error('Clipboard access failed');
        }
      } else {
        field.focus();
        field.select();
        if (!document.execCommand('copy')) throw new Error('Clipboard access failed');
      }
      status.textContent = 'کد لایسنس کپی شد.';
      button.querySelector('span').textContent = 'کپی شد';
      window.setTimeout(() => {
        button.querySelector('span').textContent = 'کپی کد';
      }, 1800);
    } catch {
      status.textContent = 'کپی کد انجام نشد؛ کد را انتخاب و دستی کپی کنید.';
      status.dataset.error = 'true';
    } finally {
      button.disabled = false;
    }
  });
}

for (const row of document.querySelectorAll('[data-ledger-row]')) {
  const toggle = () => {
    const details = document.getElementById(row.getAttribute('aria-controls'));
    if (!details) return;
    const expanded = row.getAttribute('aria-expanded') === 'true';
    row.setAttribute('aria-expanded', String(!expanded));
    details.hidden = expanded;
  };

  row.addEventListener('click', toggle);
  row.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggle();
  });
}

for (const button of document.querySelectorAll('[data-verify-source]')) {
  button.addEventListener('click', () => {
    const source = document.getElementById(button.dataset.verifySource);
    const target = document.getElementById(button.dataset.verifyTarget);
    const status = document.getElementById(button.dataset.statusTarget);
    if (!(source instanceof HTMLTextAreaElement) || !(target instanceof HTMLTextAreaElement) || !(status instanceof HTMLElement)) return;

    target.value = source.value;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    status.textContent = 'کد در بخش راستی‌آزمایی قرار گرفت؛ برای بررسی، دکمهٔ «بررسی کد» را بزنید.';
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.focus({ preventScroll: true });
  });
}
