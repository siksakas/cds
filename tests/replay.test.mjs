// Run with node --test tests/replay.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { buildReplay } from "../replay.js";

function group(y = 0) {
    return {
        visible: true,
        position: { x: 0, y, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } },
    };
}

function example(reduced = false) {
    const frame = { group: group(), rows: [group(), group(-27)] };
    frame.group.children = frame.rows;
    const rack = group();
    const album = {
        group: group(), record: {}, restX: 1, restY: 0, restZ: -1, box: { max: { y: 12 } },
        drop: 22, dropAt: 1000, slideX: 3,
    };
    const book = {
        group: group(), thing: { kind: "book" }, row: 1, left: 0,
        restX: 2, restY: -27, restZ: -2, box: { max: { y: -10 } },
    };
    book.parts = [book];
    const timeline = buildReplay(frame, [{ rack, row: 0, left: 1, parts: [album] }], [book], {
        drop: 22, stagger: 160, dropDecay: 0.88, slideEase: 0.14, rowSpace: 24, reduced,
    });
    return { timeline, frame, rack, album, book };
}

test("shelves enter first, then racks, then their contents, with reversible timing", () => {
    const { timeline, frame, rack, album, book } = example();
    timeline.show(0);
    assert.equal(frame.rows[1].visible, true);
    assert.equal(frame.rows[0].visible, false);
    assert.equal(rack.visible, false);
    timeline.show(650);
    assert.equal(rack.visible, true);
    assert.equal(album.group.visible, false);
    timeline.show(930);
    const y = album.group.position.y;
    assert.ok(y > album.restY && y < 22);
    assert.equal(book.group.visible, false);
    timeline.show(1150);
    assert.ok(book.group.visible && book.group.position.y > book.restY);
    assert.ok(book.group.position.y - book.restY <= 7);
    timeline.show(930);
    assert.equal(album.group.position.y, y);
    assert.equal(book.group.visible, false);
});

test("finishing early restores all positions even if an earlier purchase was falling", () => {
    const { timeline, frame, rack, album, book } = example();
    timeline.show(0);
    timeline.show(timeline.duration);
    for (const object of [...frame.rows, rack, album.group, book.group]) assert.ok(object.visible);
    for (const item of [album, book]) {
        const { x, y, z } = item.group.position;
        assert.deepEqual([x, y, z], [item.restX, item.restY, item.restZ]);
    }
    assert.deepEqual([album.drop, album.dropAt, album.slideX], [0, 0, 0]);
    assert.equal(rack.position.z, 0);
});

test("reduced motion reveals items in order without moving them", () => {
    const { timeline, album, book } = example(true);
    timeline.show(930);
    assert.equal(album.group.visible, true);
    assert.equal(album.group.position.y, album.restY);
    assert.equal(book.group.visible, false);
});
