const PURPLE = 0xa855f7;
const MAX_COMPONENT_BYTES = 3000;

const escapedHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

function visibleText(value) {
  return typeof value === 'string'
    ? value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').replace(/\r\n?/g, '\n').trim()
    : '';
}

function markdown(value) {
  return visibleText(value)
    .replace(/[\\*_\x60~|[\]>]/g, '\\$&')
    .replace(/@(?=everyone\b|here\b)/gi, '@\u200b')
    .replace(/<(?=[@#])/g, '<\u200b');
}

function displayText(post) {
  const normal = visibleText(post?.translation?.text || post?.text);
  if (!normal) return visibleText(post?.raw_text?.text);
  return normal;
}

function person(author, handleOf) {
  const handle = handleOf(author?.screen_name);
  const name = visibleText(author?.name) || handle || 'X';
  return handle ? name + ' (@' + handle + ')' : name;
}

function quoteParts(quote, handleOf) {
  if (!quote || quote.type === 'tombstone' || !quote.author) return { plain: '', rendered: '' };
  const author = person(quote.author, handleOf);
  const body = displayText(quote);
  return {
    plain: [author, ...(body ? body.split('\n') : [])].map(line => '> ' + line).join('\n'),
    rendered: ['**' + markdown(author) + '**', ...(body ? markdown(body).split('\n') : [])]
      .map(line => '> ' + line).join('\n')
  };
}

function counts(post) {
  const format = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  return [['replies', '💬'], ['reposts', '🔁'], ['likes', '❤️'], ['views', '👁️']]
    .filter(([key]) => Number.isSafeInteger(post[key]) && post[key] >= 0)
    .map(([key, emoji]) => emoji + ' ' + format.format(post[key]))
    .join(' · ');
}

function creationTime(post) {
  const value = post.created_timestamp;
  return Number.isSafeInteger(value) && value > 0 && value <= 253402300799 ? value : null;
}

function utcTime(seconds) {
  return new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

export function renderDiscordCard({
  name, handle, profile, avatar, caption, quote, entries, engagement, watch, timestamp, postUrl, fallbackLabel, twitch
}) {
  const author = {
    type: 10,
    content: markdown(name) + (twitch?.verified ? ' ✓' : '') +
      (handle && profile ? ' · [@' + handle + '](' + profile + ')' : '')
  };
  const children = [avatar ? {
    type: 9, components: [author], accessory: { type: 11, size: 4, media: { url: avatar } }
  } : author];
  if (twitch?.details) children.push({ type: 10, content: '-# ' + markdown(twitch.details) });
  if (caption) children.push({ type: 10, content: markdown(caption) });
  if (quote) children.push({ type: 10, content: quote });
  if (entries.length) children.push({ type: 12, items: entries.slice(0, 10).map(({ url }) => ({ media: { url } })) });
  if (postUrl || engagement || watch || timestamp) {
    children.push({ type: 14, divider: true });
    const buttons = [];
    if (watch) buttons.push(watch);
    if (postUrl) {
      const label = twitch ? ['Watch', engagement].filter(Boolean).join(' · ') : engagement || fallbackLabel;
      buttons.push({ type: 2, style: 5, label, url: postUrl });
    } else if (engagement) children.push({ type: 10, content: '-# ' + engagement });
    if (twitch?.links) buttons.push(...twitch.links);
    if (buttons.length) children.push({ type: 1, components: buttons });
    const time = timestamp ? '<t:' + timestamp + ':f>' : '';
    const footer = [twitch?.duration, time].filter(Boolean).join(' · ');
    if (footer) children.push({ type: 10, content: '-# ' + footer });
  }
  const payload = JSON.stringify({ component: { type: 17, accent_color: PURPLE, components: children } })
    .replace(/</g, '\\u003c');
  if (new TextEncoder().encode(payload).length <= MAX_COMPONENT_BYTES) {
    return '<script id="discord:component-embed" type="application/json">' + payload + '</script>';
  }
  // Keep the full Open Graph text when every component cannot fit Discord's byte limit.
  return '';
}

export { counts, creationTime, displayText, escapedHtml, quoteParts, utcTime, visibleText };
