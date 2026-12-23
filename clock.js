// The alarm clock's time. Each clock on a shelf is set to a city (thing.city, its name, and
// thing.zone, its time zone, like "Asia/Tokyo"), picked in the edit panel. They're saved in the
// layout, so whoever visits your shelf sees the time where you are. shelf3d.js draws the time on
// the clock's screen; pointing at it on someone's shelf says how far their time is from yours.

// The time zone this computer is set to
function localZone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

// Zones are named after one city each. These have an old name in some browsers...
const CITY_NAMES = {
    "Asia/Calcutta": "Kolkata", "Asia/Saigon": "Ho Chi Minh City", "Asia/Ho_Chi_Minh": "Ho Chi Minh City",
    "Asia/Katmandu": "Kathmandu", "Asia/Rangoon": "Yangon", "Europe/Kiev": "Kyiv",
    "Atlantic/Faeroe": "Faroe Islands", "America/Godthab": "Nuuk", "America/Sao_Paulo": "São Paulo",
};
// ...and these big cities share another city's zone, so they'd be missing
const MORE_CITIES = {
    "America/New_York": ["Atlanta", "Boston", "Miami", "Philadelphia", "Washington DC"],
    "America/Chicago": ["Austin", "Dallas", "Houston", "Minneapolis", "Nashville", "New Orleans"],
    "America/Los_Angeles": ["Las Vegas", "Portland", "San Diego", "San Francisco", "Seattle"],
    "America/Denver": ["Salt Lake City"],
    "America/Toronto": ["Montreal", "Ottawa"],
    "America/Edmonton": ["Calgary"],
    "America/Sao_Paulo": ["Rio de Janeiro"],
    "Europe/London": ["Edinburgh", "Glasgow", "Manchester"],
    "Europe/Berlin": ["Cologne", "Frankfurt", "Hamburg", "Munich"],
    "Europe/Madrid": ["Barcelona"],
    "Europe/Rome": ["Milan", "Naples"],
    "Europe/Paris": ["Lyon", "Marseille"],
    "Europe/Zurich": ["Geneva"],
    "Asia/Tokyo": ["Kyoto", "Osaka", "Sapporo"],
    "Asia/Seoul": ["Busan"],
    "Asia/Shanghai": ["Beijing", "Guangzhou", "Shenzhen"],
    "Asia/Kolkata": ["Bengaluru", "Chennai", "Delhi", "Mumbai"],
    "Asia/Bangkok": ["Chiang Mai", "Hanoi", "Phuket"],
    "Asia/Dubai": ["Abu Dhabi"],
    "Africa/Johannesburg": ["Cape Town"],
    "Australia/Sydney": ["Canberra"],
    "Pacific/Auckland": ["Wellington"],
};

// What to call a zone: its city
function zoneCity(zone) {
    return CITY_NAMES[zone] || zone.split("/").pop().replace(/_/g, " ");
}

// Every city you can choose, as { name, zone }, in alphabetical order
let allCities = null;
function cities() {
    if (allCities) return allCities;
    const zones = new Set(Intl.supportedValuesOf ? Intl.supportedValuesOf("timeZone") : Object.keys(MORE_CITIES));
    zones.add(localZone());
    allCities = Array.from(zones, function (zone) {
        return { name: zoneCity(zone), zone: zone };
    });
    for (const zone in MORE_CITIES) {
        for (const name of MORE_CITIES[zone]) allCities.push({ name: name, zone: zone });
    }
    allCities.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return allCities;
}

// Lower case without accents, so "sao" finds São Paulo
function plainText(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// The cities matching what's typed: ones that start with it first
function findCities(term) {
    const wanted = plainText(term.trim());
    if (!wanted) return [];
    const found = cities().filter(function (city) { return plainText(city.name).includes(wanted); });
    const starts = function (city) { return plainText(city.name).startsWith(wanted) ? 0 : 1; };
    return found.sort(function (a, b) { return starts(a) - starts(b); }).slice(0, 8);
}

// Is this a time zone the browser knows? (A shared shelf could say anything.)
const knownZones = {};
function isZone(zone) {
    if (typeof zone !== "string" || !zone) return false;
    if (!Object.hasOwn(knownZones, zone)) {
        try {
            new Intl.DateTimeFormat("en-US", { timeZone: zone });
            knownZones[zone] = true;
        } catch (e) {
            knownZones[zone] = false;
        }
    }
    return knownZones[zone];
}

// The zone a clock shows: its own, or this computer's if it has none (an old shared shelf)
function clockZone(thing) {
    return isZone(thing.zone) ? thing.zone : localZone();
}

function clockCity(thing) {
    if (!isZone(thing.zone)) return "";
    return typeof thing.city === "string" && thing.city.trim() ? thing.city.trim() : zoneCity(thing.zone);
}

// The time in a zone now, as { hour: "9", minute: "41", dayPeriod: "PM" }
function timeIn(zone) {
    const parts = {};
    const format = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", hourCycle: "h12" });
    for (const part of format.formatToParts(new Date())) parts[part.type] = part.value;
    return parts;
}

function timeText(zone) {
    const t = timeIn(zone);
    return t.hour + ":" + t.minute + " " + t.dayPeriod;
}

// How many minutes a zone is ahead of UTC at the moment (so summer time counts)
function minutesAhead(zone) {
    const now = new Date();
    now.setSeconds(0, 0);
    const p = {};
    const format = new Intl.DateTimeFormat("en-US", {
        timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
    });
    for (const part of format.formatToParts(now)) p[part.type] = Number(part.value);
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - now) / 60000);
}

// "Japan Standard Time (GMT+9)"
function zoneName(zone) {
    const name = function (style) {
        const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: style }).formatToParts(new Date());
        return parts.find(function (part) { return part.type === "timeZoneName"; }).value;
    };
    const long = name("long"), short = name("shortOffset");
    return long.startsWith("GMT") ? short : long + " (" + short + ")"; // some have no name, just GMT+3
}

// "9 hours ahead of you"
function zoneDifference(zone) {
    const gap = minutesAhead(zone) - minutesAhead(localZone());
    if (gap === 0) return "Same time as you";
    const hours = Math.floor(Math.abs(gap) / 60), minutes = Math.abs(gap) % 60;
    const parts = [];
    if (hours) parts.push(hours + (hours === 1 ? " hour" : " hours"));
    if (minutes) parts.push(minutes + " min");
    return parts.join(" ") + (gap > 0 ? " ahead of you" : " behind you");
}
