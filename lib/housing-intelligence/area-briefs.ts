import rows from "./census-units-2025.json";

export function areaBriefs() {
  return rows.map(row => ({ ...row, previousAsOf: "2024-07-01", asOf: "2025-07-01",
    attribution: "U.S. Census Bureau, Population Estimates Program, Vintage 2025" }));
}
