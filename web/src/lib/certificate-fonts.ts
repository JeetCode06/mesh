import { certificateFontUrl, type CertificateFontInfo } from "@/lib/api/certificates";

/**
 * Loads certificate fonts into the page from the API, the same files the
 * PDFs are made with, so the designer's preview matches the result.
 */

const BUILT_IN_STACKS: Record<string, string> = {
  helvetica: "Helvetica, Arial, sans-serif",
  times: '"Times New Roman", Times, serif',
};

/** The CSS font-family for a certificate font key. */
export function certificateFontFamily(key: string | undefined): string {
  const k = key ?? "helvetica";
  return BUILT_IN_STACKS[k] ?? `"Mesh ${k}", Helvetica, Arial, sans-serif`;
}

/** A CSS `font` shorthand for drawing or measuring certificate text. */
export function certificateFont(key: string | undefined, bold: boolean, sizePx: number): string {
  return `${bold ? "bold " : ""}${sizePx}px ${certificateFontFamily(key)}`;
}

const loading = new Map<string, Promise<void>>();

/** Makes a font (and its bold, if wanted) available to the page. Safe to call often. */
export function loadCertificateFont(font: CertificateFontInfo, bold = false): Promise<void> {
  if (!font.files || typeof document === "undefined") return Promise.resolve();
  const files = font.files;
  const weights: Array<"400" | "700"> = bold && font.bold ? ["400", "700"] : ["400"];
  return Promise.all(
    weights.map((weight) => {
      const id = `${font.key}-${weight}`;
      let pending = loading.get(id);
      if (!pending) {
        const face = new FontFace(`Mesh ${font.key}`, `url(${certificateFontUrl(weight === "700" ? files.bold : files.regular)})`, { weight });
        pending = face.load().then(
          (loaded) => {
            document.fonts.add(loaded);
          },
          () => {
            loading.delete(id); // try again next time
          },
        );
        loading.set(id, pending);
      }
      return pending;
    }),
  ).then(() => undefined);
}
