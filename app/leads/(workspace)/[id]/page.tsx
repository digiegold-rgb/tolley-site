import { customerLeads } from "@/lib/customer-leads";
import { requireLeadSubscriber } from "@/lib/lead-subscriber";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/admin-auth";
import { currentMandate, readInvestorReport } from "@/lib/leads/investor-research";
import LeadIntelligence from "@/components/leads/lead-intelligence";
import PropertyResearch from "@/components/leads/property-research";
import {researchFeatureEnabled} from "@/lib/leads/property-research-access";
import LeadDetail from "@/components/leads/LeadDetail";

export const revalidate = 0;

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/leads");
  }

  const subscriber = await requireLeadSubscriber();
  const lead = await customerLeads(subscriber.id).findUnique({
    where: { id },
    include: {
      listing: {
        include: {
          enrichment: true,
        },
      },
    },
  });

  if (!lead) redirect("/leads");

  // Research remains owner/MFA-only even when mounted inside the subscriber lead page.
  let intelligence = null;
  let hasInvestmentResearch = false;
  if (lead.ownerSubscriberId === subscriber.id && !session.mfaRequired && !session.impersonatedBy && isAdminEmail(session.user.email)) {
    try {
      const current = await currentMandate(subscriber.id, id);
      if (current.briefId) {
        const activity = await prisma.crmActivity.findUnique({ where: { id: current.briefId }, select: { metadata: true } });
        const profile = (activity?.metadata as {brief?:{profile?:{buyerType?:string}}}|null)?.brief?.profile;
        hasInvestmentResearch = profile?.buyerType === 'investor' || current.mandate.eligible;
        const research = hasInvestmentResearch ? await readInvestorReport(subscriber.id, id) : null;
        intelligence = <LeadIntelligence metadata={activity?.metadata} research={research} leadId={id} />;
      }
    } catch {
      intelligence = <p role="status" className="rounded-xl border border-amber-400/30 p-4 text-amber-100">Lead research is unavailable or suppressed. Contact details and follow-ups remain available.</p>;
    }
  }

  if (lead.ownerSubscriberId === subscriber.id && !session.mfaRequired && !session.impersonatedBy && isAdminEmail(session.user.email) && await researchFeatureEnabled().catch(()=>false)) intelligence = <>{intelligence}<PropertyResearch compact leadId={id}/></>;

  // Fetch dossier data for this lead's listing (if any)
  const dossierJob = lead.listingId
    ? await prisma.dossierJob.findFirst({
        where: { listingId: lead.listingId, status: "complete" },
        orderBy: { completedAt: "desc" },
        include: { result: true },
      })
    : null;

  // Serialize dates
  const serialized = {
    ...lead,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
    contactedAt: lead.contactedAt?.toISOString() ?? null,
    closedAt: lead.closedAt?.toISOString() ?? null,
    listing: lead.listing
      ? {
          ...lead.listing,
          createdAt: lead.listing.createdAt.toISOString(),
          updatedAt: lead.listing.updatedAt.toISOString(),
        }
      : null,
    dossier: dossierJob?.result
      ? {
          ...dossierJob.result,
          jobId: dossierJob.id,
          jobStatus: dossierJob.status,
          completedAt: dossierJob.completedAt?.toISOString() ?? null,
          createdAt: dossierJob.result.createdAt.toISOString(),
          updatedAt: dossierJob.result.updatedAt.toISOString(),
        }
      : null,
  };

  return (
    /* eslint-disable @typescript-eslint/no-explicit-any */
    <LeadDetail lead={serialized as any} intelligence={intelligence} hasInvestmentResearch={hasInvestmentResearch} />
  );
}
