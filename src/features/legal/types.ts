/**
 * The shape every legal document takes, so the privacy policy and the terms render
 * through one layout and cannot drift apart in structure.
 *
 * Content is typed configuration rather than MDX or a CMS row: there is no editor
 * workflow for legal copy yet, and a version-controlled file gives every wording
 * change a reviewer and a commit, which is what legal text wants anyway.
 */

/** A paragraph is a plain string; a bulleted list is an object, so the two never blur. */
export type LegalBlock = string | { readonly items: readonly string[] };

export interface LegalSection {
  /** Fragment id — part of the public URL once linked to, so treat it as stable. */
  readonly id: string;
  readonly title: string;
  readonly body: readonly LegalBlock[];
}

export interface LegalDocument {
  /** Also the route: the document is served at `/<slug>`. */
  readonly slug: 'privacy' | 'terms';
  readonly title: string;
  readonly summary: string;
  /** ISO date (YYYY-MM-DD). Rendered through `formatDate`, never `toLocale*`. */
  readonly lastUpdated: string;
  /**
   * True while the copy is placeholder text. The page then carries a visible notice,
   * so sample wording cannot reach production looking like an agreed policy.
   */
  readonly draft: boolean;
  readonly sections: readonly LegalSection[];
}
