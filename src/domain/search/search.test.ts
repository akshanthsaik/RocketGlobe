import { describe, expect, it } from "vitest";
import { normalizeSearchText } from "./normalize";
import { buildSearchIndex, searchIndex, type SearchDocument } from "./search";

const doc = (
  key: string,
  title: string,
  terms: string[] = [],
  rank?: number,
): SearchDocument => ({ key, kind: "test", title, terms, rank });

const keys = (docs: SearchDocument[], query: string, limit = 20) =>
  searchIndex(buildSearchIndex(docs), query, limit).map((hit) => hit.doc.key);

describe("normalizeSearchText", () => {
  it("lowercases, strips accents and turns punctuation into single spaces", () => {
    expect(normalizeSearchText("  Baïkonour  LC-39A / Pad,  Ω ")).toBe(
      "baikonour lc 39a pad ω",
    );
  });
});

describe("searchIndex", () => {
  it("ranks exact > prefix > word start > substring > term word start > term substring", () => {
    const docs = [
      doc("term-sub", "Zeta", ["xatlasx"]),
      doc("term-word", "Eta", ["big atlas"]),
      doc("substring", "Hyperatlas"),
      doc("word-start", "Big Atlas"),
      doc("prefix", "Atlas V"),
      doc("exact", "Atlas"),
      doc("none", "Delta"),
    ];
    expect(keys(docs, "atlas")).toEqual([
      "exact",
      "prefix",
      "word-start",
      "substring",
      "term-word",
      "term-sub",
    ]);
  });

  it("requires every token to match, in the title or a term", () => {
    const docs = [
      doc("both-title", "Falcon 9 Block 5"),
      doc("split", "Starlink Group 4", ["Falcon 9"]),
      doc("one", "Falcon Heavy"),
    ];
    expect(keys(docs, "falcon 9")).toEqual(["both-title", "split"]);
  });

  it("puts a whole-title match ahead of longer titles", () => {
    const docs = [doc("long", "Falcon 9 Block 5"), doc("exact", "Falcon 9")];
    expect(keys(docs, "Falcon 9")).toEqual(["exact", "long"]);
  });

  it("ignores case and diacritics on both sides", () => {
    const docs = [
      doc("kourou", "Kourou"),
      doc("baikonur", "Baïkonour Cosmodrome"),
    ];
    expect(keys(docs, "kourou")).toEqual(["kourou"]);
    expect(keys(docs, "KOUROU")).toEqual(["kourou"]);
    expect(keys(docs, "baikonour")).toEqual(["baikonur"]);
    expect(keys(docs, "Baïk")).toEqual(["baikonur"]);
  });

  it("finds documents through their terms", () => {
    const docs = [
      doc("pad", "Launch Complex 39A", ["LC-39A", "USA"]),
      doc("other", "Space Launch Complex 40", ["SLC-40"]),
    ];
    expect(keys(docs, "39a")).toEqual(["pad"]);
    expect(keys(docs, "lc-39a")).toEqual(["pad"]);
    expect(keys(docs, "usa")).toEqual(["pad"]);
  });

  it("respects the limit", () => {
    const docs = ["Ariane 5", "Ariane 6", "Ariane 4", "Ariane 1"].map((t) =>
      doc(t, t),
    );
    expect(keys(docs, "ariane", 2)).toEqual(["Ariane 1", "Ariane 4"]);
    expect(keys(docs, "ariane", 0)).toEqual([]);
  });

  it("breaks score ties by rank, then by title", () => {
    const docs = [
      doc("b", "Starlink B"),
      doc("a", "Starlink A"),
      doc("ranked", "Starlink Z", [], 1),
    ];
    expect(keys(docs, "starlink")).toEqual(["ranked", "a", "b"]);
  });

  it("reports the score", () => {
    const [hit] = searchIndex(buildSearchIndex([doc("x", "Atlas")]), "at", 5);
    expect(hit.score).toBeGreaterThan(0);
  });

  it("returns nothing for an empty or punctuation-only query", () => {
    const docs = [doc("x", "Atlas")];
    expect(keys(docs, "")).toEqual([]);
    expect(keys(docs, "   ")).toEqual([]);
    expect(keys(docs, "--")).toEqual([]);
  });

  it("searches 10,000 documents quickly", () => {
    const docs = Array.from({ length: 10_000 }, (_, i) =>
      doc(
        `launch-${i}`,
        `Falcon 9 Block 5 | Starlink Group ${i % 300}-${i}`,
        ["SpaceX", `LC-${i % 50}A`, "Cape Canaveral SFS, Florida, USA"],
        i % 2,
      ),
    );
    const index = buildSearchIndex(docs);

    const start = performance.now();
    const hits = searchIndex(index, "starlink 12 canav", 50);
    const elapsed = performance.now() - start;

    expect(hits).toHaveLength(50);
    expect(elapsed).toBeLessThan(200);
  });
});
