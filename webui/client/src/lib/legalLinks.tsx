import { Link } from "react-router-dom";

/**
 * The legal footer.
 *
 * One strip with the terms, the privacy policy, and the About page, drawn at
 * the end of every page and on the landing, so neither the signed-in WebUI nor
 * the marketing page ever hides them.
 */

export const TERMS_URL = "https://docs.akira.potatogamer.uk/legal/terms-of-service";
export const PRIVACY_URL = "https://docs.akira.potatogamer.uk/legal/privacy-policy";

export function LegalFooter() {
  return (
    <footer className="legal-footer">
      <a href={TERMS_URL} target="_blank" rel="noreferrer">
        Terms of Service
      </a>
      <span aria-hidden="true">·</span>
      <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
        Privacy Policy
      </a>
      <span aria-hidden="true">·</span>
      <Link to="/about">About</Link>
    </footer>
  );
}
