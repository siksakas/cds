// A tiny Cloudflare Worker that lets the site search IGDB (https://api-docs.igdb.com).
//
// IGDB is free, but it needs a Twitch login and won't answer a browser directly,
// so the site asks this Worker instead: GET /?q=zelda  ->  a list of games (see shapeGame below).
//
// Secrets (set with `npx wrangler secret put ...`, never committed):
//   TWITCH_CLIENT_ID      from https://dev.twitch.tv/console/apps
//   TWITCH_CLIENT_SECRET  same place
// Setting (in wrangler.toml):
//   ALLOWED_ORIGINS       comma-separated sites allowed to use this Worker

const IGDB_GAMES = "https://api.igdb.com/v4/games";
const TWITCH_TOKEN = "https://id.twitch.tv/oauth2/token";

// Twitch tokens last about 60 days; keep one while this Worker instance is alive
let token = null;
let tokenExpires = 0;

async function getToken(env) {
    if (token && Date.now() < tokenExpires) return token;
    const url = TWITCH_TOKEN
        + "?client_id=" + encodeURIComponent(env.TWITCH_CLIENT_ID)
        + "&client_secret=" + encodeURIComponent(env.TWITCH_CLIENT_SECRET)
        + "&grant_type=client_credentials";
    const response = await fetch(url, { method: "POST" });
    if (!response.ok) throw new Error("Twitch login failed: " + response.status);
    const data = await response.json();
    token = data.access_token;
    tokenExpires = Date.now() + (data.expires_in - 3600) * 1000; // renew an hour early
    return token;
}

// The IGDB query: games matching the search, with a cover, main games and remakes only
function igdbQuery(term) {
    const safe = term.replace(/["\\]/g, "").slice(0, 100);
    return 'search "' + safe + '";'
        + " fields name, first_release_date, cover.image_id, genres.name, platforms.abbreviation,"
        + " involved_companies.developer, involved_companies.company.name;"
        + " where cover != null & game_type = (0, 8, 9, 10);" // main game, remake, remaster, expanded game
        + " limit 24;";
}

// One IGDB game -> { id, title, studio, year, genre, platforms, cover }
function shapeGame(game) {
    const companies = game.involved_companies || [];
    const developer = companies.find(function (c) { return c.developer; }) || companies[0];
    return {
        id: game.id,
        title: game.name,
        studio: developer && developer.company ? developer.company.name : "Unknown studio",
        year: game.first_release_date ? new Date(game.first_release_date * 1000).getUTCFullYear() : null,
        genre: game.genres && game.genres.length ? game.genres[0].name : null,
        platforms: (game.platforms || []).map(function (p) { return p.abbreviation; }).filter(Boolean),
        // cover_big_2x is 528x748: the shape of a game case
        cover: "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/" + game.cover.image_id + ".jpg",
    };
}

function corsHeaders(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(function (o) { return o.trim(); });
    return {
        "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Vary": "Origin",
    };
}

function reply(body, status, headers) {
    return new Response(JSON.stringify(body), {
        status: status,
        headers: Object.assign({ "Content-Type": "application/json" }, headers),
    });
}

export default {
    async fetch(request, env, ctx) {
        const cors = corsHeaders(request, env);
        if (request.method === "OPTIONS") return new Response(null, { headers: cors });
        if (request.method !== "GET") return reply({ error: "GET only" }, 405, cors);

        const term = (new URL(request.url).searchParams.get("q") || "").trim();
        if (!term) return reply({ error: "Add ?q=something to search" }, 400, cors);

        // Same search within a day? Answer from Cloudflare's cache, not IGDB (4 requests/second limit)
        const cache = caches.default;
        const cacheKey = new Request("https://igdb-cache/?q=" + encodeURIComponent(term.toLowerCase()));
        const cached = await cache.match(cacheKey);
        if (cached) return reply(await cached.json(), 200, cors);

        try {
            const response = await fetch(IGDB_GAMES, {
                method: "POST",
                headers: {
                    "Client-ID": env.TWITCH_CLIENT_ID,
                    "Authorization": "Bearer " + (await getToken(env)),
                    "Content-Type": "text/plain",
                },
                body: igdbQuery(term),
            });
            if (response.status === 401) token = null; // token was revoked: get a new one next time
            if (!response.ok) return reply({ error: "IGDB answered with " + response.status }, 502, cors);

            const games = (await response.json()).map(shapeGame);
            ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(games), {
                headers: { "Cache-Control": "max-age=86400" },
            })));
            return reply(games, 200, cors);
        } catch (error) {
            return reply({ error: error.message }, 502, cors);
        }
    },
};
