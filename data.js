// The collection, used by the dig page
const cds = [
    {
        title: "4:00A.M.",
        artist: "Taeko Onuki",
        year: 1978,
        cover: "imgs/4AM.jpg"
    },
    {
        title: "A Letter",
        artist: "BUMJIN",
        year: 2021,
        cover: "imgs/letter.jpeg"
    },
    {
        title: "Dive",
        artist: "ziproom",
        year: 2024,
        cover: "imgs/dive.jpeg"
    },
    {
        title: "Wishful Thinking",
        artist: "grentperez",
        year: 2022,
        cover: "imgs/wishful.jpeg"
    },
    {
        title: "Why I Love You",
        artist: "grentperez",
        year: 2025,
        cover: "imgs/love.png"
    },
];

// Returns a shuffled copy of the collection repeated `copies` times,
// so a bin or shelf looks full without an obvious repeating pattern
function filledCollection(copies) {
    const all = [];
    for (let i = 0; i < copies; i++) {
        all.push(...cds);
    }
    for (let i = all.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [all[i], all[j]] = [all[j], all[i]];
    }
    return all;
}
