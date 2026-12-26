<p align="center">
  <a href="https://gothgirl.pics/jack/status/20">
    <img src="./assets/nyx/social-preview.png" width="100%" alt="FxEmbed with a purple link preview card in a moonlit scene">
  </a>
</p>

<p align="center"><strong>Self-hosted link previews with purple Discord cards and Open Graph media for Fluxer.</strong></p>

<p align="center">
  <a href="#supported-platforms"><img src="https://img.shields.io/badge/routes-18%20platforms-6D28D9?style=flat-square" alt="Routes for 18 platforms"></a>
  <a href="#what-your-chat-app-gets"><img src="https://img.shields.io/badge/previews-Discord%20%26%20Fluxer-7C3AED?style=flat-square" alt="Discord and Fluxer previews"></a>
  <a href="./LICENSE.md"><img src="https://img.shields.io/badge/license-MIT-8B5CF6?style=flat-square" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://gothgirl.pics/jack/status/20">Live example</a> ·
  <a href="#share-a-link">Share a link</a> ·
  <a href="#supported-platforms">Platforms</a> ·
  <a href="#self-host">Self-host</a>
</p>

## Share a link

Replace the hostname with [gothgirl.pics](https://gothgirl.pics/jack/status/20) and keep the path. Paste the resulting URL into Discord or Fluxer.

**Original**

```text
https://x.com/jack/status/20
```

**Share**

```text
https://gothgirl.pics/jack/status/20
```

<p align="center">
  <img src="./assets/nyx/card-guide.png" width="100%" alt="Illustrated purple preview card with callouts for the linked handle, media gallery, and post time">
</p>

> [!IMPORTANT]
> Use a provider prefix when a path is ambiguous. For example, `/twitch/NAME` selects Twitch directly. A bare name keeps its X route when X confirms the profile or the lookup is inconclusive. An exact Twitch match can win when X reports no profile, and unambiguous Twitch clip names can resolve directly.

## What your chat app gets

- **Discord** renders the purple card with available author details, caption, gallery, engagement counts, and original post time.
- **Fluxer** reads Open Graph text and artwork plus direct video metadata when available. It uses Fluxer's own preview layout.
- **Browsers** open the original platform. The homepage and unmatched links that would redirect to upstream FxEmbed open this fork instead.

## Supported platforms

These examples show paths on the embed host. A preview depends on what the provider makes public. Private, expired, gated, and rate-limited posts may open at the source without a card.

### Posts and clips

| Platform | Automatic path or alias | Explicit path |
| --- | --- | --- |
| **X / Twitter** | `/NAME/status/ID` | `/NAME/status/ID` |
| **Bluesky** | `/profile/NAME.bsky.social/post/KEY`, a custom-domain handle, or a DID | `/bluesky/profile/ACTOR/post/KEY` |
| **Instagram** | `/p/CODE`, `/reel/CODE`, or `/NAME/reel/CODE` | `/instagram/p/CODE`, `/instagram/reel/CODE`, or profile `/instagram/NAME` |
| **TikTok** | `/@NAME/video/ID`, `/@NAME/photo/ID`, or `/v/ID.html` | `/tiktok/@NAME/video/ID` or `/tiktok/vm/CODE` or `/tiktok/vt/CODE` |
| **Threads** | `/@NAME/post/CODE` | `/threads/@NAME/post/CODE` or `/threads/t/CODE` |
| **Mastodon** | `/@NAME/ID`, `/web/@NAME/ID`, or `/web/statuses/ID` | `/mastodon/mastodon.social/@NAME/ID` |
| **Twitch** | `/videos/ID`, `/clip/SLUG`, or `/NAME/clip/SLUG` | `/twitch/NAME`, `/twitch/videos/ID`, or `/twitch/clip/SLUG` |

- **Short links.** Unprefixed `/share/CODE` keeps Instagram routing. Use `/facebook/share/CODE` or `/threads/share/CODE` for the other providers. A numeric `/reel/ID` selects Facebook. Use `/instagram/reel/CODE` to select Instagram explicitly. Unprefixed `/t/CODE` selects TikTok for recognizable TikTok codes and Threads otherwise. Use `/tiktok/t/CODE` or `/threads/t/CODE` to choose directly.
- **Bluesky.** Custom-domain handles and supported DIDs are looked up only on Bluesky's public AppView.
- **YouTube in X posts.** Native X video can play inline when the client supports it. A YouTube player inside an X post is represented in the shared Discord card by a thumbnail and original YouTube link. Open that link for YouTube playback.
- **Instagram.** `/stories/NAME/ID` can show public metadata where Instagram supplies it. Other stories open on Instagram, where sign-in may be required. `/share/reel/CODE` and `/instagram/share/reel/CODE` can preview when Instagram redirects to a public post.
- **TikTok.** A video that needs the upstream cookie-bearing proxy uses its public poster when available.
- **Mastodon.** The supported instance is `mastodon.social`. `/mastodon.social/@NAME/ID` and `/@NAME@mastodon.social/ID` also work.
- **Twitch.** Cards can show public titles, artwork, and available channel or clip details. Clips whose public metadata supplies no direct video get a poster and Watch link. Open Twitch to watch streams or full VODs.

### Public metadata

These routes can show a title, author, artwork, or stats. Playback and interactive players stay on the original platform.

| Platform | Example path |
| --- | --- |
| **Facebook** | `/PAGE/posts/ID`, `/watch?v=ID`, `/facebook/reel/ID`, `/events/ID`, or `/groups/NAME` |
| **Reddit** | `/r/SUBREDDIT/comments/ID/TITLE`. Public profile, post, and comment links can preview when Reddit publishes matching metadata. |
| **Tumblr** | `/BLOG/ID` or `/tumblr/BLOG/post/ID` |
| **Pinterest** | `/pin/ID` or `/pinterest/short/CODE` |
| **Pixiv** | `/artworks/ID` or `/i/ID` |
| **Fur Affinity** | `/view/ID` or `/furaffinity/view/ID` for general-rated submissions |
| **DeviantArt** | `/ARTIST/art/TITLE-ID`, `/deviation/ID`, or `/ARTIST/journal/TITLE-ID` |
| **Spotify** | `/track/ID`, `/album/ID`, `/playlist/ID`, `/embed/track/ID`, or `/spotify/user/NAME` |
| **Bilibili** | `/video/BV1234567890`, `/bangumi/play/epID`, `/bangumi/play/ssID`, or `/audio/auID` for public metadata. Unavailable series entries and articles open Bilibili. |
| **Newgrounds** | `/portal/view/ID`, `/art/view/ARTIST/TITLE`, or `/audio/listen/ID`. Previews require public, Everyone-rated metadata. |
| **Iwara** | `/iwara/video/ID` or `/iwara/image/ID`. Previews use public metadata from general-rated posts. |

## Usage stats

Open `/stats` for the last 24 UTC hours and seven UTC calendar days, with totals by service. The same link previews in Discord and Fluxer. The counters cover recognized GET requests that reach the origin and separate HTML previews, redirects, and failures. Repeated requests count separately. Stats, health checks, static assets, and unrelated paths are excluded. History starts when tracking begins.

Stats retain anonymous aggregate counts only. There are no stored URLs, visitor IDs, or request logs. The Worker build keeps a separate in-memory window per instance. The dedicated Node deployment stores its aggregate window in its private service state.

## Self-host

Use a supported, fully patched Node.js LTS release, such as Node 24. Clone the fork so the build can read Git release metadata.

```sh
git clone --branch gothgirl https://github.com/nyxbydesign/FxEmbed.git
cd FxEmbed
cp .env.example .env
cp wrangler.example.toml wrangler.toml
```

Set your public hostname in `.env`. `CUSTOM_EMBED_HOST` enables the fork routing and previews. Include that hostname in `STANDARD_DOMAIN_LIST` for the upstream X realm.

```dotenv
CUSTOM_EMBED_HOST=embeds.example.com
STANDARD_DOMAIN_LIST=embeds.example.com
```

```sh
npm ci
npm run build:atmosphere
npm run build-local
npm run start:node
```

The Node origin listens on `127.0.0.1:8787`. Set `PORT` to change the port. Point your TLS reverse proxy at the loopback origin and preserve the configured `Host` header. The preview lookups use public endpoints without signing in.

**Check the Fluxer response**

```sh
curl -H 'Host: embeds.example.com' \
  -H 'User-Agent: Mozilla/5.0 (compatible; Fluxerbot/1.0; +https://fluxer.com)' \
  http://127.0.0.1:8787/jack/status/20
```

Set the hostname before building and rebuild when it changes. For the Workers runtime or Docker, see the [upstream self-hosting guide](https://docs.fxembed.com/deployment).

## Upstream and license

Nyx is a fork of [FxEmbed](https://github.com/FxEmbed/FxEmbed) by dangered wolf and the upstream contributors. The fork uses the [MIT license](LICENSE.md).

[Upstream documentation](https://docs.fxembed.com) ·
[Upstream API reference](https://docs.fxembed.com/api/introduction) ·
[Upstream contributors and credits](https://github.com/FxEmbed/FxEmbed#additional-credits)
