import { detailsForUnit, squareFeetToSquareMetres, storeyForUnit } from "./unit-details";

type ScoredPage = { text: string };

type UnitMatcher = (text: string) => string;

export function appendixPageScore(page: ScoredPage) {
  const text = page.text.replace(/[^a-z0-9]+/gi, " ").toUpperCase();
  return [
    /PROPERTY DETAILS/,
    /PARCEL NO/,
    /STOREY NO/,
    /CAR PARKING BAY/,
    /PURCHASER S PARTICULARS/,
    /TIN NO/,
    /CORRESPONDENCE ADDRESS/,
  ].reduce((score, pattern) => score + (pattern.test(text) ? 1 : 0), 0);
}

export function applyApprovedUnitDetails(
  sourceText: string,
  fields: Record<string, string>,
  approvedUnitFromText: UnitMatcher,
) {
  const unit = approvedUnitFromText(`${fields.unit_number || ""}\n${sourceText}`);
  if (!unit) return;
  fields.unit_number = unit;
  const approved = detailsForUnit(unit);
  if (!approved) return;
  fields.storey_number = storeyForUnit(unit);
  fields.unit_type = approved.unitType.toUpperCase();
  fields.floor_area = String(approved.floorAreaSquareFeet);
  fields.floor_area_sqm = String(squareFeetToSquareMetres(approved.floorAreaSquareFeet));
  fields.car_parking_bay = approved.parkingBay || "";
}
