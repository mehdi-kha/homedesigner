// Après un déploiement, le navigateur peut garder l'ancien code quelques minutes (GitHub Pages : cache 10 min)
// alors que scene.json est relu à chaque fois → erreurs « type inconnu ». Le déploiement (pages.yml) écrit
// build.txt et remplace BUILD ci-dessous par le même identifiant : s'ils diffèrent, la page se recharge à une
// nouvelle adresse (?build=…), que le navigateur n'a donc pas en cache.
const BUILD = '__BUILD__';

export async function ensureFresh() {
  if (BUILD.startsWith('__')) return false; // en local : rien à vérifier
  try {
    const res = await fetch('build.txt', { cache: 'no-store' });
    if (!res.ok) return false;
    const latest = (await res.text()).trim();
    if (!latest || latest === BUILD) return false;
    const u = new URL(location.href);
    if (u.searchParams.get('build') === latest) return false; // déjà rechargé une fois : ne pas boucler
    u.searchParams.set('build', latest);
    location.replace(u);
    return true;
  } catch {
    return false;
  }
}
