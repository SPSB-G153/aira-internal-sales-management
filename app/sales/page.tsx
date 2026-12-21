import Link from "next/link";
import { getSales } from "@/lib/data/sales";
import { saleDisplayStatus } from "@/lib/sale-state";
import { detailsForUnit } from "@/lib/unit-details";
import { purchaserNameWithoutSalutation } from "@/lib/purchaser-name";
import { agencyCompanyForSale } from "@/lib/agency-details";
import { solicitorForLetter } from "@/lib/unit-solicitor";

export const dynamic = "force-dynamic";

const money = (value: number) => new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", maximumFractionDigits: 0 }).format(value);
const approvedStatuses = [
  "POP",
  "Booking Draft",
  "Pending Payment",
  "Pending 2% Clearance",
  "SPA Signing Pending",
  "SPA Signed - 8% Pending",
  "Executed SPA / MOT Pending",
  "Foreign Consent Pending",
  "Inventory Payment Pending",
  "90% Balance Pending",
  "Clearance Letter Pending",
  "Developer Execution Pending",
  "MOT Registration Pending",
  "MOT Registered",
  "Vacant Possession Delivered",
  "HOVP Issued",
] as const;
const statusValue = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; sort?: string }> }) {
  const params = await searchParams;
  const results = await getSales(params.q);
  const lastEdited = (sale: (typeof results)[number]) =>
    Date.parse(sale.updated_at ?? sale.created_at);
  const unitDirection = params.sort === "unit_desc" ? -1 : params.sort === "unit_asc" ? 1 : 0;
  if (unitDirection) results.sort((a, b) => {
    const unitA = a.unit_number?.trim();
    const unitB = b.unit_number?.trim();
    if (!unitA && !unitB) return 0;
    if (!unitA) return 1;
    if (!unitB) return -1;
    return unitDirection * unitA.localeCompare(unitB, undefined, { numeric: true, sensitivity: "base" });
  });
  else results.sort((a, b) => lastEdited(b) - lastEdited(a) || Date.parse(b.created_at) - Date.parse(a.created_at));
  const sales = params.status
    ? results.filter((sale) => statusValue(saleDisplayStatus(sale).label) === params.status)
    : results;
  const filtered = Boolean(params.q || params.status);
  const nextUnitSort = params.sort === "unit_asc" ? "unit_desc" : "unit_asc";
  const unitSortQuery = new URLSearchParams();
  if (params.q) unitSortQuery.set("q", params.q);
  if (params.status) unitSortQuery.set("status", params.status);
  unitSortQuery.set("sort", nextUnitSort);

  return <div className="page">
    <div className="page-header sales-registry-header">
      <div><h1>Sales Registry</h1><p className="subtle">View and manage all sales records.</p></div>
      <Link className="button accent" href="/sales/new">＋ New sale</Link>
    </div>
    <form className="toolbar sales-search-toolbar">
      {params.sort && <input type="hidden" name="sort" value={params.sort} />}
      <label className="sales-search-field"><span>Find by unit, purchaser or POP reference</span><input name="q" aria-label="Search by unit number, purchaser, project or POP reference" placeholder="Enter a unit number, e.g. A-G-01" defaultValue={params.q} /></label>
      <label className="sales-status-field"><span>Status</span><select name="status" aria-label="Filter by status" defaultValue={params.status}><option value="">All statuses</option>{approvedStatuses.map((label)=><option key={label} value={statusValue(label)}>{label}</option>)}</select></label>
      <button className="button secondary">Search</button>{filtered && <Link className="button secondary" href="/sales">Clear</Link>}
    </form>
    <div className="results-summary"><strong>{sales.length} {sales.length === 1 ? "sale" : "sales"}</strong>{filtered && <span> matching the current filters</span>}</div>
    <div className="card sales-list sales-registry-list">{sales.length && <div className="sales-list-head"><span>Purchaser</span><Link className="sales-sort-link" href={`/sales?${unitSortQuery.toString()}`} aria-label={`Sort by unit number ${nextUnitSort==="unit_asc"?"ascending":"descending"}`}>Unit / SPA signed date <b aria-hidden="true">{params.sort==="unit_asc"?"↑":params.sort==="unit_desc"?"↓":"↕"}</b></Link><span>Purchase price</span><span>Status</span><span>Sales personnel</span><span /></div>}{sales.length ? sales.map((sale) => {
      const status = saleDisplayStatus(sale);
      const approvedUnit = detailsForUnit(sale.unit_number || "");
      const unitType = approvedUnit?.unitType || sale.unit_type;
      const parkingBay = approvedUnit?.parkingBay || sale.car_parking_bay;
      const purchaserNames=(sale.purchaser_type==="company"?[sale.customer_name]:[sale.customer_name,sale.customer_name_2,sale.customer_name_3])
        .map(purchaserNameWithoutSalutation)
        .filter(Boolean);
      const salesPersonnelNames=[sale.salesperson_name,sale.pop_assisting_member_2]
        .map((name)=>name?.trim()||"")
        .filter((name,index,names)=>Boolean(name)&&names.findIndex((candidate)=>candidate.toLowerCase()===name.toLowerCase())===index);
      const agencyCompany=agencyCompanyForSale(sale).trim();
      const unavailableAgency=/(?:^|\b)(?:not\s+applicable|no\s+agent|none|direct)(?:\b|$)/i.test(agencyCompany)||/^n\s*\/?\s*a\.?$/i.test(agencyCompany);
      const sourceLabel=(agencyCompany&&!unavailableAgency?agencyCompany:"Direct").toUpperCase();
      const solicitor=solicitorForLetter(sale.unit_number||"",sale.solicitor_name);
      const solicitorShort=/Zaid Ibrahim|\bZICO\b/i.test(solicitor)?"ZICO":/Jeff Leong|\bJLPW\b/i.test(solicitor)?"JLPW":"";
      return <Link href={`/sales/${sale.id}`} className="sale-row" key={sale.id}><div><strong>{purchaserNames.map((name,index)=><span key={`${sale.id}-${index}`}>{index>0?<br />:null}{name.toUpperCase()}</span>)}</strong><small>{unitType ? `Type ${unitType.toUpperCase()}` : "Type not recorded"} · {parkingBay ? `Parking ${parkingBay}` : "Parking not recorded"}</small></div><div><strong>{sale.unit_number || "Unit pending"}</strong><small>{sale.spa_signed_at || ""}</small></div><span className="money">{money(sale.purchase_price)}</span><span className={`badge ${status.className}`}>{status.label}</span><div className="sales-personnel-cell"><strong className="sales-personnel-name">{salesPersonnelNames.length?salesPersonnelNames.map((name)=><span key={name}>{name.toUpperCase()}</span>):"—"}</strong><small className="sales-source-label" title={sourceLabel}>{sourceLabel}</small>{solicitorShort&&<small className="sales-solicitor-label">{solicitorShort}</small>}</div><span>›</span></Link>;
    }) : <div className="empty"><h2>{filtered ? "No matching sales" : "No sales yet"}</h2><p className="subtle">{filtered ? "Try a different purchaser, unit, project, POP reference, or status." : "Create your first sale to generate its document set."}</p>{filtered ? <Link className="button secondary" href="/sales">Clear filters</Link> : <Link className="button" href="/sales/new">Create first sale</Link>}</div>}</div>
  </div>;
}
