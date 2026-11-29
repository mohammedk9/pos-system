import { t } from './i18n';

interface BIPEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** زر تثبيت PWA — يظهر فقط عندما يطلق المتصفح beforeinstallprompt */
export function setupInstall(): void {
  const bar = document.getElementById('install-bar')!;
  const btn = document.getElementById('install-btn')!;
  const later = document.getElementById('install-later')!;
  let deferred: BIPEvent | null = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BIPEvent;
    bar.classList.add('show');
  });

  btn.addEventListener('click', async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    bar.classList.remove('show');
  });

  later.addEventListener('click', () => bar.classList.remove('show'));

  window.addEventListener('appinstalled', () => {
    bar.classList.remove('show');
    deferred = null;
  });

  // ترجمة النصوص الثابتة في الصفحة
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const k = el.dataset.i18n!;
    el.textContent = t(k);
  });
}