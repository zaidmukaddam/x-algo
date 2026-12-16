import { expect, test } from "bun:test";
import { diffParams, parseParams, parseStages, parseSystems, parseUpdates } from "./parse";

const rs = `// synced
param!(
    FavoriteWeight,
    f64,
    "rust_fav",
    0.708
);
param!(ReportWeight, f64, "rust_report", -234.0);
param!(
    Roster,
    Vec<String>,
    "rust_roster",
    vec![
        "A:0.3".to_string(),
        "B:0".to_string()
    ]
);`;

test("params: one line, many lines, negatives and lists", () => {
  const p = parseParams(rs, "a.rs");
  expect(p.map((x) => [x.name, x.type, x.key, x.line])).toEqual([["FavoriteWeight", "f64", "rust_fav", 2], ["ReportWeight", "f64", "rust_report", 8], ["Roster", "Vec<String>", "rust_roster", 9]]);
  expect(p[0].value).toBe("0.708");
  expect(p[1].value).toBe("-234.0");
  expect(p[2].value).toContain('"B:0"');
});

test("param diffs: changed, added, removed", () => {
  const map = (s: string) => new Map(parseParams(s, "a.rs").map((p) => [p.name, p]));
  const d = diffParams(map(`param!(A, f64, "a", 1.0);param!(B, f64, "b", 2.0);`), map(`param!(A, f64, "a", 3.0);param!(C, f64, "c", 4.0);`), "a.rs");
  expect(d).toEqual({
    changed: [{ name: "A", file: "a.rs", from: "1.0", to: "3.0" }],
    added: [{ name: "C", file: "a.rs", value: "4.0" }],
    removed: [{ name: "B", file: "a.rs", value: "2.0" }],
  });
});

test("README: systems and updates", () => {
  const readme = `## Notable Updates

### October 26th, 2026

- **Filter removed.** We removed \`X\` from [For You](a.md).
- ***Second.*** More.

## Components

### Ranking

| Component | What it does |
| --- | --- |
| [\`phoenix/\`](phoenix/) ranking | Predicts actions. |
| [\`x.rs\`](home/x.rs) | Not a system. |

## Next`;
  expect(parseSystems(readme)).toEqual({ phoenix: { area: "Ranking", description: "Predicts actions." } });
  expect(parseUpdates(readme)).toEqual([
    { date: "2026-10-26", title: "Filter removed", body: "We removed X from For You." },
    { date: "2026-10-26", title: "Second", body: "More." },
  ]);
});

test("stages follow the vec's order, resolve variables, and skip constructor arguments", () => {
  const pipeline = `
        let thunder_source = Box::new(ThunderSource { x });
        let sources: Vec<Box<dyn Source>> = vec![
            thunder_source,
            Box::new(SidSource::new(
                strato_client,
            )),
        ];`;
  const source = {
    "home-mixer/candidate_pipeline/phoenix_candidate_pipeline.rs": pipeline,
    "home-mixer/sources/thunder_source.rs": "pub struct ThunderSource {}",
    "home-mixer/sources/sid_source.rs": "pub struct SidSource {}",
  };
  expect(parseStages(source, "").find((s) => s.id === "sources")!.components.map((c) => [c.name, c.path])).toEqual([
    ["ThunderSource", "home-mixer/sources/thunder_source.rs"],
    ["SidSource", "home-mixer/sources/sid_source.rs"],
  ]);
});
