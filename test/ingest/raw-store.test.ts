import { DynamoRawStore, MemoryRawStore, type RawStore } from "../../src/ingest/raw-store";
import type { RawTournament } from "../../src/ingest/raw";

const t = (id: number, name = "T"): RawTournament => ({
  id, name, slug: `tournament/${id}`, startAt: 1000, venueName: null, venueAddress: null,
  city: null, addrState: "IA", isOnline: false, events: [],
});

/** Minimal DynamoDB DocumentClient fake: conditional Put, Query by pk, Scan. */
function fakeDynamo() {
  const items = new Map<string, any>();
  return {
    items,
    async send(cmd: any) {
      const name = cmd.constructor.name;
      const i = cmd.input;
      if (name === "PutCommand") {
        const key = `${i.Item.pk}|${i.Item.sk}`;
        if (i.ConditionExpression === "attribute_not_exists(pk)" && items.has(key)) {
          throw Object.assign(new Error("conditional"), { name: "ConditionalCheckFailedException" });
        }
        items.set(key, i.Item);
        return {};
      }
      if (name === "QueryCommand") {
        const pk = i.ExpressionAttributeValues[":pk"];
        const hits = [...items.values()].filter((x) => x.pk === pk).sort((a, b) => (a.sk < b.sk ? 1 : -1));
        return { Items: hits.slice(0, i.Limit ?? hits.length) };
      }
      if (name === "ScanCommand") return { Items: [...items.values()] };
      throw new Error("unsupported " + name);
    },
  };
}

const stores: Array<[string, () => { store: RawStore; count: () => number }]> = [
  ["memory", () => { const s = new MemoryRawStore(); return { store: s, count: () => s.versionCount }; }],
  ["dynamodb", () => { const d = fakeDynamo(); return { store: new DynamoRawStore(d as never, "Raw"), count: () => d.items.size }; }],
];

describe.each(stores)("RawStore (%s)", (_n, make) => {
  it("stores a version and returns the newest per tournament", async () => {
    const { store } = make();
    expect(await store.put(t(1, "old"), 100)).toBe("stored");
    expect(await store.put(t(1, "new"), 200)).toBe("stored");
    await store.put(t(2), 150);
    const latest = await store.latest();
    expect(latest.map((x) => [x.id, x.name]).sort()).toEqual([[1, "new"], [2, "T"]]);
  });

  it("never overwrites: identical content is a duplicate, changes add a version", async () => {
    const { store, count } = make();
    await store.put(t(1), 100);
    expect(await store.put(t(1), 200)).toBe("duplicate");
    expect(count()).toBe(1);
    await store.put(t(1, "changed"), 300);
    expect(count()).toBe(2);
  });

  it("round-trips DQ and bye flags", async () => {
    const { store } = make();
    const x = t(5);
    x.events = [{ id: 1, name: "S", numEntrants: 2, standings: [], sets: [{ id: "a", round: 1, winnerEntrantId: 1, displayScore: "DQ", isDq: true, isBye: false, slots: [] }] }];
    await store.put(x, 1);
    expect((await store.latest())[0].events[0].sets[0].isDq).toBe(true);
  });
});
