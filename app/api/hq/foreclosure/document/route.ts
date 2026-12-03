import { getDocumentProxy, extractText } from "unpdf";
import { prisma } from "@/lib/prisma";
import { owner, failure, response } from "@/lib/foreclosure/http";
import { contractDates } from "@/lib/foreclosure/contract-parser";
import { executePlugin } from "@/lib/foreclosure/plugins";
import { hash, PipelineError } from "@/lib/foreclosure/policy";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    const actor = await owner(request);
    if (Number(request.headers.get("content-length")) > 3000000) throw new PipelineError("Maximum document upload is 3 MB", 413);
    const form = await request.formData(), file = form.get("file"), pipelineId = String(form.get("pipelineId") || ""), documentRef = String(form.get("documentRef") || "");
    if (!(file instanceof File) || file.size > 2900000 || !file.size) throw new PipelineError("Select a text or searchable PDF document under 3 MB", 400);
    if (!await prisma.pipelineContract.findFirst({ where: { pipelineId, documentRef } })) throw new PipelineError("Record the contract reference on this opportunity first", 400);
    let content = "";
    if (/\.pdf$/i.test(file.name)) {
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()), { maxImageSize: 1000000 });
      if (pdf.numPages > 80) throw new PipelineError("Maximum 80 pages", 400);
      content = (await extractText(pdf, { mergePages: true })).text;
    } else if (/\.txt$/i.test(file.name)) content = await file.text();
    else throw new PipelineError("Use a searchable PDF or plain text file", 400);
    if (content.trim().length < 30) throw new PipelineError("No usable text found; scanned documents need OCR before upload", 400);
    if (content.length > 150000) throw new PipelineError("Document text exceeds 150,000 characters", 400);
    const result = await executePlugin("E", { pipeline_id: pipelineId, document_ref: documentRef, document_text: content, response: { contract: "tc-extract.v1", idempotency_key: `document:${pipelineId}:${hash([documentRef, content])}`, dates: contractDates(content), parties: { buyer: null, seller: null, lender: null, title_company: null }, checklist_draft: [], client_email_drafts: [], needs_human_review: true } }, `owner-document:${actor}`);
    return response({ result, message: "Absolute dates were proposed for review. Relative deadlines and signatures were not inferred." });
  } catch (e) { return failure(e); }
}
