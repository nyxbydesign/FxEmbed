const INSTAGRAM = 'https://www.instagram.com';
const MASTODON = 'https://mastodon.social';

function mastodonStatus(path) {
  const account = /^\/(?:mastodon\/)?(?:mastodon\.social\/)?(?:@([^/]+)|users\/([^/]+)\/statuses)\/([0-9]{1,22})$/.exec(path);
  if (!account) return null;
  const [, short, user, id] = account;
  const handle = short || user;
  const [name, remote, extra] = handle.split('@');
  if (!/^[A-Za-z0-9_]{1,32}$/.test(name) || extra !== undefined) return null;
  // A federated domain is part of the local account name, never a request host.
  if (remote !== undefined) {
    const labels = remote.split('.');
    if (remote.length > 253 || labels.length < 2 ||
        !labels.every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) return null;
  }
  return {
    provider: 'mastodon', label: 'Mastodon', id,
    post: MASTODON + '/@' + handle + '/' + id,
    api: '/atmosphere/2/mastodon/mastodon.social/status/' + id
  };
}

function instagramTarget(path) {
  // Unprefixed X handles may themselves be named "stories" or "share".
  if (/^\/(?:stories|share)\/(?:status(?:es)?|article)\/[0-9]+$/.test(path)) return null;
  const local = path.replace(/^\/instagram\//, '/');
  const post = INSTAGRAM + local + '/';
  const base = { provider: 'instagram', label: 'Instagram', post };
  if (local === '/stories' || /^\/stories\/[A-Za-z0-9_][A-Za-z0-9_.]{0,29}(?:\/[0-9]{1,24})?$/.test(local)) {
    return { ...base, kind: 'story', redirectOnly: true };
  }
  if (local === '/share') return { ...base, kind: 'share', redirectOnly: true };
  if (/^\/share\/(?:(?:reels?|p|tv|story|stories|highlights)\/)?[A-Za-z0-9_-]{1,128}$/.test(local)) {
    return { ...base, kind: 'share', share: true };
  }
  return null;
}

export function extraPlatformTarget(pathname) {
  if (typeof pathname !== 'string' || pathname.length > 350 || !pathname.startsWith('/')) return null;
  const path = pathname.replace(/%40/gi, '@').replace(/\/$/, '');
  if (/[^A-Za-z0-9_.@/-]/.test(path) || path.includes('//') || path.includes('..')) return null;
  return mastodonStatus(path) || instagramTarget(path);
}
