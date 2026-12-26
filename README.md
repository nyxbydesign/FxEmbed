# FxEmbed <img src="https://raw.githubusercontent.com/FxEmbed/FxEmbed/main/assets/logos/fxembed.svg" height="24">

The Nyx fork adds [custom Discord cards and automatic provider routing](#custom-discord-cards) for self-hosted instances. The badges and upstream project links below describe FxEmbed.

## Home of FxTwitter, FixupX, and FxBluesky

### Embed videos, polls, quotes, translations, & more on Discord, Telegram, and others!

[![Crowdin][crowdinbadge]][crowdin]
[![esbuild][buildbadge]][build]
[![Tests][testsbadge]][tests]
[![Status][statusbadge]][status]
[![License][licensebadge]][license]

<!-- Links & Badges -->

[build]: https://github.com/FxEmbed/FxEmbed/actions/workflows/build.yml
[buildbadge]: https://github.com/FxEmbed/FxEmbed/actions/workflows/build.yml/badge.svg
[tests]: https://github.com/FxEmbed/FxEmbed/actions/workflows/tests.yml
[testsbadge]: https://github.com/FxEmbed/FxEmbed/actions/workflows/tests.yml/badge.svg
[license]: https://github.com/FxEmbed/FxEmbed/blob/main/LICENSE.md
[licensebadge]: https://img.shields.io/github/license/FxEmbed/FxEmbed
[status]: https://status.fxtwitter.com
[statusbadge]: https://status.fxtwitter.com/api/badge/8/uptime/720?label=Uptime%2030d
[crowdinbadge]: https://badges.crowdin.net/fxtwitter/localized.svg
[crowdin]: https://crowdin.com/project/fxtwitter

### `twitter.com`: Add `fx` before your `twitter.com` link

### `x.com`: Add `fixup` before your `x.com` link

### `bsky.app`: Add `fx` before your `bsky.app` link

## [Documentation](https://docs.fxembed.com)

## [API Reference](https://docs.fxembed.com/api/introduction)

## [Self-Hosting Guide](https://docs.fxembed.com/deployment)

## Custom Discord cards

This fork can render X, Bluesky, Instagram, TikTok, Threads, Mastodon and Twitch links in one Discord card layout. Set `CUSTOM_EMBED_HOST` to your public hostname to opt in. On that host, Discord gets the post preview and normal browsers open the original platform. The stock routes and layout remain available on your other configured hosts.

### Run locally with Node

Use a supported, fully patched Node.js LTS release (Node 24 or newer).

```sh
cp .env.example .env
cp wrangler.example.toml wrangler.toml
npm ci
npm run build:atmosphere
npm run build-local
npm run start:node
```

Before building, set both `CUSTOM_EMBED_HOST` and `STANDARD_DOMAIN_LIST` in `.env` to your hostname, for example `embeds.example.com`. Rebuild after changing either setting. The Node origin binds to `127.0.0.1:8787` by default (`PORT` overrides the port). A TLS reverse proxy should preserve your configured Host header. The same custom host setting also works with the upstream Worker build.

You can usually replace the original hostname and keep the path. Explicit provider prefixes also work and can disambiguate a link.

| Platform | Inferred path on your embed host | Explicit path |
| --- | --- | --- |
| X / Twitter | `/NAME/status/ID` | `/NAME/status/ID` |
| Bluesky | `/profile/NAME.bsky.social/post/KEY` | `/bluesky/profile/NAME.bsky.social/post/KEY` |
| Instagram | `/p/CODE` or `/reel/CODE` | `/instagram/p/CODE` or `/instagram/reel/CODE` |
| TikTok | `/@NAME/video/ID` or `/@NAME/photo/ID` | `/tiktok/@NAME/video/ID` or `/tiktok/@NAME/photo/ID` |
| Threads | `/@NAME/post/CODE` | `/threads/@NAME/post/CODE` |
| Mastodon | `/@NAME/ID` | `/mastodon/@NAME/ID` for `mastodon.social` |
| Twitch | `/NAME`, `/videos/ID` or `/clip/SLUG` | `/twitch/NAME`, `/twitch/videos/ID` or `/twitch/clip/SLUG` |

For a bare username or slug, the resolver keeps an X profile whenever X confirms it or the lookup is inconclusive. A unique Twitch match can win when the stock X profile endpoint reports that the user was not found. Use `/twitch/NAME` or `/twitch/clip/SLUG` when you need an explicit destination.

The approved Mastodon instance is `mastodon.social`. Native `/@NAME@mastodon.social/ID`, `/users/NAME/statuses/ID`, and `/mastodon.social/@NAME/ID` paths also work. Instagram `/stories` and `/share` links point to Instagram, including their explicit `/instagram` forms. A share may get a preview when Instagram redirects it to a public post or Reel on the same service. Stories and sign-in-gated shares open on Instagram.

These custom previews use public metadata. Login-gated posts and rate-limited provider responses may be unavailable. Twitch cards use the public title, artwork, and available channel or clip details. Clips whose public metadata has no playable file get a poster and a Watch button. TikTok media that requires the upstream cookie-bearing video proxy uses the public poster when available. Sites that require arbitrary external instance URLs are outside these custom routes.

### More public links

For these services, use the original path on your embed host. Keep the provider prefix for paths that would otherwise be ambiguous.

| Service | Example path |
| --- | --- |
| Facebook | `/PAGE/posts/ID`, `/watch?v=ID`, or `/facebook/reel/ID` |
| Reddit | `/r/SUBREDDIT/comments/ID/TITLE` |
| Tumblr | `/BLOG/ID` or `/tumblr/BLOG/post/ID` |
| Pinterest | `/pin/ID` or `/pinterest/short/CODE` |
| Pixiv | `/artworks/ID` |
| Fur Affinity | `/view/ID` |
| DeviantArt | `/ARTIST/art/TITLE-ID` |
| Newgrounds | `/portal/view/ID`, `/art/view/ARTIST/TITLE`, or `/audio/listen/ID` |
| Spotify | `/track/ID`, `/album/ID`, or `/playlist/ID` |
| Bilibili | `/video/BV…` |
| Iwara | `/iwara/video/ID` |

These cards may include public titles, author names, stats, and artwork when the provider supplies them. The original provider opens for redirects, login-gated or unavailable metadata, and the Newgrounds and Iwara routes. The extra previews do not stream provider audio or video or embed provider player HTML.

The fork builds on FxEmbed by dangered wolf and the upstream contributors. The [MIT license](LICENSE.md) and upstream credits apply.

## Docker

FxEmbed is a Cloudflare Worker, so the Docker image runs the local Workers runtime through Wrangler rather than starting a plain Node.js server. The image uses `node:24-bookworm-slim` because Wrangler's `workerd` binary is glibc-linked and does not run reliably on Alpine/musl.

Before building, copy and edit the local configuration files if you need custom domains, branding, or credentials:

```bash
cp .env.example .env
cp wrangler.example.toml wrangler.toml
cp branding.example.json branding.json
```

Build and run with Docker Compose:

```bash
docker compose up -d --build
```

The worker listens on `http://localhost:8787`. Because FxEmbed routes by the `Host` header, test a specific realm like this:

```bash
curl -H "Host: fxtwitter.com" -H "User-Agent: Discordbot/2.0" "http://localhost:8787/user/status/123"
```

You can also open `http://localhost:8787/` without a `Host` header to see the local realm prefixes.

Environment variables from `.env` are bundled during the Docker build, so rebuild the image after changing domain lists or other build-time configuration:

```bash
docker compose up -d --build
```

Runtime secrets such as `CREDENTIAL_KEY` and `EXCEPTION_DISCORD_WEBHOOK` can be supplied through your shell or Compose `.env` file. Stop the service with:

```bash
docker compose down
```

**Licensed under the permissive MIT license. Feel free to send a pull request!**

## Star History

<a href="https://star-history.dera.page/#FxEmbed/FxEmbed&Timeline">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://star-history.dera.page/svg?repos=FxEmbed/FxEmbed&type=Timeline&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://star-history.dera.page/svg?repos=FxEmbed/FxEmbed&type=Timeline" />
    <img alt="Star History Chart" src="https://star-history.dera.page/svg?repos=FxEmbed/FxEmbed&type=Timeline" />
  </picture>
</a>

## Bugs or issues?

Feel free to [open an issue](https://github.com/FxEmbed/FxEmbed/issues)

## Additional Credits

[Mosaic](https://github.com/FxEmbed/mosaic) Multi-image combiner by [Antonio32A](https://github.com/Antonio32A) and improved by [Syfaro](https://github.com/Syfaro), [Deer Spangle](https://github.com/Deer-Spangle), and [dangered wolf](https://github.com/dangeredwolf)

[Everyone else who has contributed to the main project!](https://github.com/FxEmbed/FxEmbed/graphs/contributors)

## Disclaimer

Twitter, Tweet, and X are trademarks of X Corp. This project is not affiliated in any way with X Corp or Twitter.
