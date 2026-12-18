import { decodeTrackingUrl } from './canonicalize';

export interface JunkCandidateInput {
  title: string;
  url: string | null;
  summary?: string;
  newsletter?: string;
  /**
   * Reading time as parsed from the email. When the key is present (even as null), TL;DR items
   * without a reading time or a "(Website)"-style tag are treated as sponsor copy.
   */
  readingTime?: string | null;
}

export const JUNK_RULES_VERSION = 2;

const JUNK_TITLES: RegExp[] = [
  /^advertise( with us)?\.?$/i,
  /^create your own role\.?$/i,
  /^track your referrals( here)?\.?$/i,
  /^manage (your )?(subscriptions?|preferences)\.?$/i,
  /^inc\.?'?s best bootstrapped businesses/i,
  /^(un)?subscribe( here| now| for free)?\.?$/i,
  /^sign ?up( here| now| for free)?\.?$/i,
  /^restack$/i,
  /^read in app$/i,
  /^(leave a )?comments?$/i,
  /^share( this( post)?)?$/i,
  /^like$/i,
  /^start (a |your )?(free )?trial\.?$/i,
  /^upgrade (to paid|your subscription)\.?$/i,
  /^view (this )?(email )?(online|in (your )?browser)$/i,
  /^(read|view) (it )?online$/i,
  /^forward (this|to a friend)/i,
  /^refer a friend/i,
  /^privacy( policy)?$/i,
  /^terms( of (service|use))?$/i,
  /^a message from deeplearning\.ai$/i,
  /^not boring by packy mccormick$/i,
  /^(it was )?(okay|great|good|bad|not (useful|great))\.?$/i,
  /^our team will send you the subscriber-only version/i,
  /^sign up for our free trial edition/i,
  /^executive summary$/i,
  /^related content$/i,
  /^6pages(\.com)?$/i,
  /^(become|be) a tldr sponsor/i,
  /^see how tldr sponsorship works/i,
  /^what makes tldr unique/i,
  /^become a founding member of tldr/i,
  /^➤?\s*(3 shifts|6pages)\b.*\bedition\b/i,
  /\(tldr community\)\s*$/i,
];

const CTA_TITLES: RegExp[] = [
  /(→|->|>>|➡|↗)\s*$/,
  /^(try|start|get|download|grab|book|schedule|register|save|claim|join|watch|explore|request|kick|see|learn|read|find|apply|access|sign|give|run|make|take|stream|catch|dive)\b.{0,60}\b(free|now|today|demo|guide|report|template|playbook|paper|recording|webinar|seat|spot|trial|bundle|benchmark|docs|more|it in action|how it works|the data|the news|the tires|closer look|up|started|credits)\b[.!]?$/i,
  /^(register now|save your (seat|spot)|learn more|read more|click here|get started|start building( now)?|see it in action)\b/i,
];

const JUNK_HOSTS: RegExp[] = [
  /^advertise\.tldr\.tech$/,
  /^hub\.sparklp\.co$/,
  /^(www\.)?referralhub\.page$/,
  /\.typeform\.com$/,
  /^community\.tldr\.tech$/,
];

const JUNK_URLS: RegExp[] = [
  /^https?:\/\/jobs\.ashbyhq\.com\/tldr/i,
  /^https?:\/\/(www\.)?tldr\.tech\/[^/]+\/(manage|referral|signup|subscribe|unsubscribe)/i,
  /^https?:\/\/(www\.)?tldr\.tech\/(signup|subscribe|unsubscribe|referral|sponsor|community)/i,
  /^https?:\/\/(www\.)?6pages\.com\/(join|signup|login|account|subscribe)/i,
  /^https?:\/\/(www\.)?linkedin\.com\/(sharearticle|sharing|share)/i,
  /^https?:\/\/(www\.)?(twitter|x)\.com\/(intent|share)/i,
  /^https?:\/\/(www\.)?facebook\.com\/shar/i,
  /^https?:\/\/[^/]*substack\.com\/(account|signup|subscribe|app-install|action\/disable_email)/i,
  /^https?:\/\/[^/]+\/action\/disable_email/i,
  /^https?:\/\/open\.substack\.com\/pub\/[^/]+\/p\/[^?]+\?[^#]*(action=restack|utm_campaign=email-restack|utm_campaign=email-half-magic)/i,
  /\/subscribe\?[^#]*(simple|next)=/i,
  /^mailto:/i,
];

const SECTION_HEADER_SUMMARY = /^\s*(\||→)?\s*(\p{Extended_Pictographic}|\|)/u;
const TLDR_TAG = /\([^()]*\b(repo|repository|website|thread|community|book|video|read|podcast|paper|pdf|tool|docs|demo|dataset|course|newsletter)\b[^()]*\)\s*$/i;
const JOB_TAG = /\([^()]*(fully remote|\$\d+k|hrs\/week|minute form)[^()]*\)\s*$/i;
const FRAGMENT_WORDS = /^(here|this|that|link|post|essay|last essay|our last essay|tweeted|announced|wrote|said|reported|says|thread|this thread|video|podcast|source)$/i;

function isTldr(input: JunkCandidateInput, decodedUrl: string): boolean {
  if (input.newsletter && /tl;?dr/i.test(input.newsletter)) return true;
  return /tldrnewsletter\.com|tldr\.tech/i.test(input.url ?? '') || /tldrnewsletter\.com/i.test(decodedUrl);
}

/**
 * Footer, sponsor, referral and navigation links that newsletters emit alongside real stories.
 */
export function isJunkCandidate(c: JunkCandidateInput): boolean {
  const title = (c.title ?? '').replace(/\s+/g, ' ').trim();
  const rawUrl = (c.url ?? '').trim();
  const decodedUrl = rawUrl ? decodeTrackingUrl(rawUrl) : '';
  const summary = (c.summary ?? '').trim();

  if (!title) return true;
  if (JUNK_TITLES.some(p => p.test(title))) return true;
  const wordCount = title.split(' ').length;
  if (!c.readingTime && wordCount <= 8 && CTA_TITLES.some(p => p.test(title))) return true;
  if (FRAGMENT_WORDS.test(title)) return true;
  if (/^dose #\d+$/i.test(title)) return true;
  if (!c.readingTime && /^[a-z]/.test(title) && wordCount <= 3 && !TLDR_TAG.test(title)) return true;
  if (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(-\d{1,2})?(,? \d{4})?$/i.test(title)) return true;

  if (decodedUrl) {
    let host = '';
    try {
      host = new URL(decodedUrl).hostname.toLowerCase();
    } catch {
      host = '';
    }
    if (host && JUNK_HOSTS.some(p => p.test(host))) return true;
    if (JUNK_URLS.some(p => p.test(decodedUrl))) return true;
  }

  if (isTldr(c, decodedUrl)) {
    if (JOB_TAG.test(title)) return true;
    if (summary && SECTION_HEADER_SUMMARY.test(summary)) return true;
    if ('readingTime' in c && !c.readingTime && !TLDR_TAG.test(title)) return true;
  }

  return false;
}
