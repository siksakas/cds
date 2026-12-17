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

// The IGDB query: games matching the search, with a cover, main games and remakes only.
// It asks for 50, so popular games can be sorted to the front (see below) and the best 24 kept.
function igdbQuery(term) {
    const safe = term.replace(/["\\]/g, "").slice(0, 100);
    return 'search "' + safe + '";'
        + " fields name, first_release_date, cover.image_id, genres.name, platforms.abbreviation,"
        + " involved_companies.developer, involved_companies.company.name, total_rating_count;"
        // Main games, remakes, remasters and expanded games, but not special editions of them
        + " where cover != null & game_type = (0, 8, 9, 10) & version_parent = null;"
        + " limit 50;";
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

// The site on your own computer, on any port (Live Server's 5500, python's 5173...)
const LOCAL_SITE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function corsHeaders(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(function (o) { return o.trim(); });
    const ok = allowed.includes(origin) || LOCAL_SITE.test(origin);
    return {
        "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "",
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

            // IGDB's own order puts fan games and odd ports near the top. Games lots of people
            // have rated are the ones you'd look for, so they go first (sort keeps IGDB's
            // order among equals, so unrated games stay in search order at the end).
            const found = await response.json();
            found.sort(function (a, b) {
                return (b.total_rating_count || 0) - (a.total_rating_count || 0);
            });
            const games = found.slice(0, 24).map(shapeGame);
            ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(games), {
                headers: { "Cache-Control": "max-age=86400" },
            })));
            return reply(games, 200, cors);
        } catch (error) {
            return reply({ error: error.message }, 502, cors);
        }
    },
};
