// ---------- Which console a game's case is for ----------

// The consoles a case can be for, in the order we'd pick them when a game is on several.
// `match` is how IGDB writes the platform; `colour` is the case's plastic; `spine` (optional)
// is a shorter name for the top of the spine, where a long one won't fit.
const GAME_PLATFORMS = [
    { name: "Switch 2", match: ["Switch 2", "NS2"], colour: "#d1001f" },
    { name: "Switch", match: ["Switch"], colour: "#e60012" },
    { name: "PS5", match: ["PS5"], colour: "#1f5fd6" },
    { name: "PS4", match: ["PS4"], colour: "#003791" },
    { name: "Xbox Series X|S", spine: "Xbox", match: ["Series X|S", "Series X"], colour: "#107c10" },
    { name: "Xbox One", spine: "Xbox", match: ["XONE"], colour: "#107c10" },
    { name: "PS3", match: ["PS3"], colour: "#16161a" },
    { name: "Xbox 360", match: ["X360"], colour: "#5da832" },
    { name: "Wii U", match: ["WiiU"], colour: "#2c9ad6" },
    { name: "Wii", match: ["Wii"], colour: "#f4f4f4" },
    { name: "PS2", match: ["PS2"], colour: "#16161a" },
    { name: "GameCube", spine: "GCN", match: ["NGC"], colour: "#16161a" },
    { name: "Xbox", match: ["XBOX"], colour: "#16161a" },
    { name: "PS1", match: ["PS1"], colour: "#16161a" },
    { name: "PC", match: ["PC"], colour: "#16161a" },
];
const OTHER_PLATFORM = { name: "", colour: "#16161a" };

// The platform a game's case is for (one of GAME_PLATFORMS), or OTHER_PLATFORM
function gamePlatform(game) {
    const theirs = game.platforms || [];
    for (const platform of GAME_PLATFORMS) {
        if (platform.match.some(function (m) { return theirs.includes(m); })) return platform;
    }
    return Object.assign({}, OTHER_PLATFORM, { name: theirs[0] || "" });
}

// "Nintendo EPD · 2017 · Switch"
function gameLine(game) {
    return [game.studio, game.year, gamePlatform(game).name].filter(Boolean).join(" · ");
}
