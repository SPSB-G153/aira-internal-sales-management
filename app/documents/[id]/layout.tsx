import type { ReactNode } from "react";
import { getDocument } from "@/lib/data/documents";
import { regenerateDocumentToday } from "@/lib/actions/documents";

export default async function DocumentLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const document = await getDocument(id);
  const isGeneratedLetter = !["booking_form", "pre_booking_form", "spa_signing_checklist"].includes(document.document_type);
  const regenerate = regenerateDocumentToday.bind(null, id, document.sale_id);

  return <>
    {isGeneratedLetter && <form action={regenerate} className="no-print regenerate-letter-date"><button className="button secondary">Regenerate with today&apos;s date</button></form>}
    {children}
  </>;
}
