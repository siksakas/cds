# IGDB proxy

Lets the site search video games on IGDB. IGDB needs a Twitch login and won't answer
a browser directly, so `searchGames()` in `api.js` asks this Cloudflare Worker instead.

## Set up (once)

1. Make a Twitch app at https://dev.twitch.tv/console/apps (OAuth redirect: `https://siksakas.github.io/cds/`,
   unused but required, and it must be https;
   category: Website Integration, client type: Confidential). Copy its Client ID and make a Client Secret.
2. From this folder, sign in to Cloudflare and add the two secrets:

   ```
   npx wrangler login
   npx wrangler secret put TWITCH_CLIENT_ID
   npx wrangler secret put TWITCH_CLIENT_SECRET
   ```

3. Deploy, then put the URL it prints into `GAMES_PROXY` at the top of the games section in `api.js`:

   ```
   npx wrangler deploy
   ```

Try it: `https://cds-igdb.<your-subdomain>.workers.dev/?q=zelda`

## Running it locally

Put the two secrets in `worker/.dev.vars` (git ignores it) as `TWITCH_CLIENT_ID=...` lines, then `npx wrangler dev`.

If the site moves to another address, add it to `ALLOWED_ORIGINS` in `wrangler.toml` and deploy again.
