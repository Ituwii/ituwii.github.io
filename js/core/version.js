// Sürüm kontrolü: açık kalmış eski sayfalar yeni yayını fark etsin.
// BUILD ve version.json yayın sırasında (GitHub Actions) commit kimliğiyle doldurulur.
// Yerelde ikisi de '__BUILD__' kalır, uyarı çıkmaz.
export const BUILD = '__BUILD__';

let shown = false;

/** Sunucudaki sürümü kontrol eder; yeniyse onNew(build) çağrılır. */
export function watchVersion(onNew = showUpdateBanner) {
  const check = async () => {
    if (shown) return;
    try {
      const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.build && j.build !== BUILD) { shown = true; onNew(j.build); }
    } catch (e) { /* çevrimdışı: yok say */ }
  };
  setTimeout(check, 4000);
  setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
}

/** Önbellekteki tüm betik ve stilleri tazeleyip sayfayı yeniden yükler. */
export async function hardReload() {
  try {
    const urls = performance.getEntriesByType('resource').map((e) => e.name)
      .filter((u) => u.startsWith(location.origin) && /\.(js|css|json)(\?|$)/.test(u));
    await Promise.all([location.href, ...urls].map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
  } catch (e) { /* yok say */ }
  location.reload();
}

/** Ekranın üstünde "Yeni sürüm var" şeridi */
export function showUpdateBanner(text = 'Yeni sürüm yayınlandı.') {
  if (document.getElementById('updBanner')) return;
  const d = document.createElement('div');
  d.id = 'updBanner';
  d.className = 'upd-banner';
  d.innerHTML = `<span>🔄 ${typeof text === 'string' && text.length > 12 ? text : 'Yeni sürüm yayınlandı.'}</span><button type="button" class="btn primary">Yenile</button>`;
  d.querySelector('button').addEventListener('click', () => { d.querySelector('button').textContent = 'Yenileniyor…'; hardReload(); });
  document.body.appendChild(d);
}
