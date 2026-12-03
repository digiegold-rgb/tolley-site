import { prisma } from "@/lib/prisma";
import { isFreshPropertyFeed } from "@/lib/property-public";

export function searchParcels(address: string) {
  return prisma.parcel.findMany({
    where: { address: { equals: address, mode: "insensitive" } },
    select: { id: true, address: true, city: true, state: true, parcelnumb: true },
    orderBy: { id: "asc" }, take: 50,
  });
}

export async function dossier(id: string) {
  const parcel = await prisma.parcel.findUnique({
    where: { id },
    select: { id: true, parcelnumb: true, regridId: true, listingId: true, owner: true, address: true,
      city: true, state: true, taxamt: true, parval: true, regridFetchedAt: true },
  });
  if (!parcel) return null;
  const imports = parcel.listingId ? await prisma.narrprImport.findMany({
    where: { matchedListingId: parcel.listingId, status: "merged" },
    select: { id: true, mortgageData: true, createdAt: true }, orderBy: { createdAt: "desc" },
  }) : [];
  const mortgages = imports.flatMap(record => {
    if (!Array.isArray(record.mortgageData)) return [];
    return record.mortgageData.flatMap(item => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const amount = typeof item.amount === "number" && Number.isFinite(item.amount) && item.amount > 0 ? item.amount : null;
      const lender = typeof item.lender === "string" ? item.lender : null;
      const date = typeof item.date === "string" ? item.date : null;
      if (!amount && !lender && !date) return [];
      return [{ amount, lender, date, importId: record.id, importedAt: record.createdAt }];
    });
  });
  const [linkedJobs, notices] = await Promise.all([
    parcel.listingId ? prisma.dossierJob.findMany({
      where: { listingId: parcel.listingId, result: { isNot: null } },
      select: { id: true, createdAt: true, completedAt: true },
      orderBy: { createdAt: "desc" }, take: 8,
    }) : [],
    prisma.foreclosureNotice.findMany({
      where: { pipeline: { lead: { parcelId: parcel.id }, mergedIntoId: null } },
      select: { id:true, source:true, sourceUrl:true, createdAt:true, status:true, saleDate:true },
      orderBy:{createdAt:"desc"}, take:20,
    }),
  ]);
  return { parcel, mortgages, linkedJobs, notices };
}

export async function feedHealth() {
  const row = await prisma.publicPropertyFeed.findUnique({ where: { id: "heartland" } });
  return row ? { ...row, current: row.available && isFreshPropertyFeed(row.checkedAt) } : null;
}
