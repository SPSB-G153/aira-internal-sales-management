/**
 * Hosted document-reader endpoint. Keeping this helper means the upload
 * components do not need to know whether they run locally or on Vercel.
 */
export function privateReaderUrl() {
  return "/api/document-reader";
}
