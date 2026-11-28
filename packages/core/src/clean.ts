/**
 * Rule-based text cleanup for speech: what a listener should hear for one sentence of web text.
 * Always runs on the client, whatever the optional AI cleanup does later. Pure and deterministic.
 * An empty result means there is nothing to say.
 */

const INVISIBLE = /[­​-‍⁠﻿]/g;
const SUPERSCRIPTS = /[¹²³⁰⁴-⁹]+/g;
const BRACKET_MARKER =
  /\[(?:\d{1,3}|[a-z]|(?:citation needed|edit|clarification needed|when\?|who\?|according to whom\?|dubious\s*[–-]\s*discuss)[^\]]*)\]/gi;
const AUTHOR = "[A-Z][\\p{L}'’-]+";
const CITATION = new RegExp(
  `\\s*\\(${AUTHOR}(?:,? (?:and|&) ${AUTHOR}|,? et al\\.?)?,? (?:19|20)\\d{2}[a-z]?(?:(?:;|,) ?(?:${AUTHOR}(?:,? (?:and|&) ${AUTHOR}|,? et al\\.?)?,? )?(?:19|20)\\d{2}[a-z]?)*(?:; ?${AUTHOR}(?:,? (?:and|&) ${AUTHOR}|,? et al\\.?)?,? (?:19|20)\\d{2}[a-z]?)*\\)`,
  "gu",
);
const URL = /\b(?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]}'”’]/gi;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;

export function cleanSentence(text: string): string {
  const spoken = text
    .replace(INVISIBLE, "")
    .replace(/-\s*\n\s*/g, "") // "exam-\nple" -> "example"
    .replace(/[  -   　]/g, " ")
    .replace(URL, "a link")
    .replace(EMAIL, "an email address")
    .replace(BRACKET_MARKER, "")
    .replace(SUPERSCRIPTS, "")
    .replace(CITATION, "")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/[*_~]{1,3}([^*_~\n]+)[*_~]{1,3}/g, "$1")
    .replace(/[→⇒➜➔]/g, " to ")
    .replace(/[✓✔✅✗✘❌]/g, "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/‍/g, "")
    .replace(/\s*&\s*/g, " and ")
    .replace(/([!?])\1+/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
  // Nothing worth saying: no letter or digit left.
  return /[\p{L}\p{N}]/u.test(spoken) ? spoken : "";
}
