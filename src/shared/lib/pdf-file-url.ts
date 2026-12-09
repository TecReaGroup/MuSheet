// Kept apart from ./pdfjs: importing a URL must not pull pdf.js (over 1 MB) into the startup bundle.

export function pdfFileUrl(sha256: string) {
  return `/file/pdf/${sha256}.pdf`;
}

export function thumbnailUrl(sha256: string) {
  return `/file/thumbnail/${sha256}.jpg`;
}
