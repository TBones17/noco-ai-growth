import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

type ProspeoPerson = {
  person_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  current_job_title?: string | null;
  seniority?: string | null;
  headline?: string | null;
  linkedin_url?: string | null;
};

type SearchResult = {
  person?: ProspeoPerson | null;

  company?: {
    name?: string | null;
    website?: string | null;
    domain?: string | null;
  } | null;
};

type WebsiteEmailCandidate = {
  email: string;
  pageUrl: string;
  score: number;
};

const MAX_PAGES = 6;
const FETCH_TIMEOUT_MS = 8000;

// Only enrich Prospeo contacts that meet this threshold.
const MIN_DECISION_MAKER_SCORE = 50;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { businessId } = body;

    if (!businessId) {
      return NextResponse.json(
        {
          success: false,
          error: "businessId is required.",
        },
        { status: 400 }
      );
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    const prospeoApiKey =
      process.env.PROSPEO_API_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error(
        "Supabase environment variables are missing."
      );
    }

    const supabase = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // --------------------------------------------------
    // LOAD BUSINESS
    // --------------------------------------------------

    const {
      data: business,
      error: businessError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,
        website,
        contact_email,
        contact_name,
        contact_title,
        contact_linkedin,
        outreach_status,
        outreach_email,
        do_not_contact,
        email_discovery_status,
        email_discovery_checked_at
      `)
      .eq("id", businessId)
      .single();

    if (businessError || !business) {
      throw new Error(
        businessError?.message ||
          "Business not found."
      );
    }

    if (business.do_not_contact) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect is marked Do Not Contact.",
        },
        { status: 400 }
      );
    }

    // --------------------------------------------------
    // RETURN SAVED CONTACT WITHOUT SPENDING CREDITS
    // --------------------------------------------------

    if (business.contact_email) {
      return NextResponse.json({
        success: true,
        found: true,
        cached: true,
        source: "saved",

        contact: {
          email: business.contact_email,
          name: business.contact_name,
          title: business.contact_title,
          linkedin: business.contact_linkedin,
        },

        message:
          "This prospect already has a saved contact email.",
      });
    }

    if (!business.website) {
      await markDiscoveryResult(
        supabase,
        businessId,
        "not_found"
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        message:
          "This prospect does not have a website.",
      });
    }

    const websiteUrl =
      normalizeWebsiteUrl(
        business.website
      );

    if (!websiteUrl) {
      await markDiscoveryResult(
        supabase,
        businessId,
        "not_found"
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        message:
          "The prospect website is not a valid URL.",
      });
    }

    const domain =
      new URL(
        websiteUrl
      ).hostname
        .replace(/^www\./i, "")
        .toLowerCase();

    // --------------------------------------------------
    // STEP 1 — FREE WEBSITE DISCOVERY
    // --------------------------------------------------

    console.log(
      "WEBSITE EMAIL DISCOVERY:",
      business.name,
      websiteUrl
    );

    const websiteResult =
      await discoverFromWebsite(
        websiteUrl,
        domain
      );

    if (websiteResult) {
      console.log(
        "WEBSITE EMAIL FOUND:",
        websiteResult.email,
        websiteResult.pageUrl
      );

      const now =
        new Date().toISOString();

      const newOutreachStatus =
        business.outreach_email
          ? "queued"
          : business.outreach_status ||
            "not_ready";

      const {
        data: updated,
        error: updateError,
      } = await supabase
        .from("businesses")
        .update({
          contact_email:
            websiteResult.email,

          outreach_status:
            newOutreachStatus,

          email_discovery_status:
            "found",

          email_discovery_checked_at:
            now,

          updated_at:
            now,
        })
        .eq("id", businessId)
        .select(`
          id,
          name,
          contact_email,
          contact_name,
          contact_title,
          contact_linkedin,
          outreach_status,
          email_discovery_status,
          email_discovery_checked_at
        `)
        .single();

      if (updateError) {
        throw new Error(
          `Website email found but could not be saved: ${updateError.message}`
        );
      }

      return NextResponse.json({
        success: true,
        found: true,
        cached: false,
        source: "website",

        contact: {
          email:
            websiteResult.email,
          name: null,
          title: null,
          linkedin: null,
        },

        websiteSource:
          websiteResult.pageUrl,

        prospect: updated,

        message:
          `Public business email found on ${business.name}'s website.`,
      });
    }

    // --------------------------------------------------
    // STEP 2 — PROSPEO FALLBACK
    // --------------------------------------------------

    if (!prospeoApiKey) {
      await markDiscoveryResult(
        supabase,
        businessId,
        "not_found"
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "website",

        message:
          `No public email was found on ${business.name}'s website. Prospeo is not configured.`,
      });
    }

    console.log(
      "WEBSITE SEARCH FAILED — TRYING PROSPEO:",
      business.name
    );

    const searchResponse =
      await fetch(
        "https://api.prospeo.io/search-person",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",

            "X-KEY":
              prospeoApiKey,
          },

          body: JSON.stringify({
            page: 1,

            filters: {
              company: {
                websites: {
                  include: [
                    domain,
                  ],
                },
              },
            },
          }),
        }
      );

    const searchText =
      await searchResponse.text();

    let searchData: any;

    try {
      searchData =
        JSON.parse(
          searchText
        );
    } catch {
      throw new Error(
        "Prospeo returned invalid JSON during person search."
      );
    }

    if (
      searchData?.error === true &&
      searchData?.error_code ===
        "NO_RESULTS"
    ) {
      await markDiscoveryResult(
        supabase,
        businessId,
        "not_found"
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        message:
          `No public website email or Prospeo contact was found for ${business.name}.`,
      });
    }

    if (
      !searchResponse.ok ||
      searchData?.error === true
    ) {
      throw new Error(
        searchData?.filter_error ||
          searchData?.error_code ||
          "Prospeo person search failed."
      );
    }

    const results:
      SearchResult[] =
      searchData?.results || [];

    if (results.length === 0) {
      await markDiscoveryResult(
        supabase,
        businessId,
        "not_found"
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        message:
          `No contacts were found for ${business.name}.`,
      });
    }

    // --------------------------------------------------
    // SCORE + FILTER TO REAL DECISION-MAKERS
    // --------------------------------------------------

    const ranked =
      results
        .filter(
          (result) =>
            Boolean(
              result.person?.person_id
            )
        )
        .map((result) => ({
          result,
          score:
            scoreContact(
              result.person
            ),
        }))
        .filter(
          (candidate) =>
            candidate.score >=
            MIN_DECISION_MAKER_SCORE
        )
        .sort(
          (a, b) =>
            b.score - a.score
        );

    console.log(
      "PROSPEO QUALIFIED DECISION-MAKERS:",
      ranked.length
    );

    if (ranked.length === 0) {
      await markDiscoveryResult(
        supabase,
        businessId,
        "not_found"
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "prospeo",

        message:
          `Prospeo found people associated with ${business.name}, but none matched our decision-maker criteria. No Prospeo enrichment credits were used on technicians or low-priority contacts.`,
      });
    }

    const candidates =
      ranked.slice(0, 5);

    // --------------------------------------------------
    // ONLY ENRICH QUALIFIED CONTACTS
    // --------------------------------------------------

    for (const candidate of candidates) {
      const person =
        candidate.result.person;

      if (!person?.person_id) {
        continue;
      }

      console.log(
        "PROSPEO QUALIFIED CONTACT:",
        person.full_name ||
          `${person.first_name || ""} ${person.last_name || ""}`.trim(),
        person.current_job_title ||
          "",
        "score:",
        candidate.score
      );

      const enrichResponse =
        await fetch(
          "https://api.prospeo.io/enrich-person",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",

              "X-KEY":
                prospeoApiKey,
            },

            body: JSON.stringify({
              only_verified_email:
                true,

              data: {
                person_id:
                  person.person_id,
              },
            }),
          }
        );

      const enrichText =
        await enrichResponse.text();

      let enrichData: any;

      try {
        enrichData =
          JSON.parse(
            enrichText
          );
      } catch {
        console.error(
          "INVALID PROSPEO ENRICH RESPONSE:",
          enrichText
        );

        continue;
      }

      if (
        enrichData?.error === true
      ) {
        console.log(
          "NO VERIFIED EMAIL FOR QUALIFIED CONTACT:",
          person.full_name ||
            person.person_id
        );

        continue;
      }

      const enrichedPerson =
        enrichData?.person;

      const emailObject =
        enrichedPerson?.email;

      const discoveredEmail =
        emailObject?.email;

      const emailStatus =
        emailObject?.status;

      const revealed =
        emailObject?.revealed;

      if (
        !discoveredEmail ||
        revealed !== true ||
        emailStatus !==
          "VERIFIED"
      ) {
        continue;
      }

      const contactName =
        enrichedPerson?.full_name ||
        person.full_name ||
        buildFullName(
          enrichedPerson?.first_name ||
            person.first_name,

          enrichedPerson?.last_name ||
            person.last_name
        );

      const contactTitle =
        enrichedPerson?.current_job_title ||
        person.current_job_title ||
        null;

      const contactLinkedin =
        enrichedPerson?.linkedin_url ||
        person.linkedin_url ||
        null;

      const now =
        new Date().toISOString();

      const newOutreachStatus =
        business.outreach_email
          ? "queued"
          : business.outreach_status ||
            "not_ready";

      const {
        data: updated,
        error: updateError,
      } = await supabase
        .from("businesses")
        .update({
          contact_email:
            discoveredEmail,

          contact_name:
            contactName,

          contact_title:
            contactTitle,

          contact_linkedin:
            contactLinkedin,

          outreach_status:
            newOutreachStatus,

          email_discovery_status:
            "found",

          email_discovery_checked_at:
            now,

          updated_at:
            now,
        })
        .eq("id", businessId)
        .select(`
          id,
          name,
          contact_email,
          contact_name,
          contact_title,
          contact_linkedin,
          outreach_status,
          email_discovery_status,
          email_discovery_checked_at
        `)
        .single();

      if (updateError) {
        throw new Error(
          `Prospeo contact found but could not be saved: ${updateError.message}`
        );
      }

      return NextResponse.json({
        success: true,
        found: true,
        cached: false,
        source: "prospeo",

        contact: {
          email:
            discoveredEmail,

          name:
            contactName,

          title:
            contactTitle,

          linkedin:
            contactLinkedin,

          emailStatus,

          rankingScore:
            candidate.score,
        },

        prospect: updated,

        message:
          `Verified decision-maker found for ${business.name}.`,
      });
    }

    // --------------------------------------------------
    // QUALIFIED PEOPLE EXISTED, BUT NONE HAD VERIFIED EMAIL
    // --------------------------------------------------

    await markDiscoveryResult(
      supabase,
      businessId,
      "not_found"
    );

    return NextResponse.json({
      success: true,
      found: false,
      source: "prospeo",

      message:
        `Prospeo found qualified decision-makers for ${business.name}, but none had a verified email available.`,
    });
  } catch (error) {
    console.error(
      "DISCOVER EMAIL ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        error:
          error instanceof Error
            ? error.message
            : "Unable to discover contact email.",
      },
      {
        status: 500,
      }
    );
  }
}

// ==================================================
// WEBSITE DISCOVERY
// ==================================================

async function discoverFromWebsite(
  websiteUrl: string,
  companyDomain: string
): Promise<WebsiteEmailCandidate | null> {
  try {
    const homepage =
      await fetchHtml(
        websiteUrl
      );

    if (!homepage) {
      return null;
    }

    const pages:
      Array<{
        url: string;
        html: string;
      }> = [
        {
          url: websiteUrl,
          html: homepage,
        },
      ];

    const candidateLinks =
      extractUsefulLinks(
        homepage,
        websiteUrl
      );

    for (
      const link of candidateLinks.slice(
        0,
        MAX_PAGES - 1
      )
    ) {
      const html =
        await fetchHtml(
          link
        );

      if (html) {
        pages.push({
          url: link,
          html,
        });
      }
    }

    const candidates:
      WebsiteEmailCandidate[] =
      [];

    for (const page of pages) {
      const emails =
        extractEmails(
          page.html
        );

      for (const email of emails) {
        const score =
          scoreWebsiteEmail(
            email,
            companyDomain,
            page.url
          );

        if (score > 0) {
          candidates.push({
            email,
            pageUrl:
              page.url,
            score,
          });
        }
      }
    }

    if (
      candidates.length === 0
    ) {
      return null;
    }

    const unique =
      new Map<
        string,
        WebsiteEmailCandidate
      >();

    for (
      const candidate of candidates
    ) {
      const existing =
        unique.get(
          candidate.email
        );

      if (
        !existing ||
        candidate.score >
          existing.score
      ) {
        unique.set(
          candidate.email,
          candidate
        );
      }
    }

    return (
      [...unique.values()].sort(
        (a, b) =>
          b.score - a.score
      )[0] || null
    );
  } catch (error) {
    console.error(
      "WEBSITE DISCOVERY FAILED:",
      error
    );

    return null;
  }
}

async function fetchHtml(
  targetUrl: string
): Promise<string | null> {
  try {
    const url =
      new URL(
        targetUrl
      );

    if (
      url.protocol !==
        "https:" &&
      url.protocol !==
        "http:"
    ) {
      return null;
    }

    if (
      !(await isPublicHostname(
        url.hostname
      ))
    ) {
      return null;
    }

    const controller =
      new AbortController();

    const timeout =
      setTimeout(
        () =>
          controller.abort(),
        FETCH_TIMEOUT_MS
      );

    try {
      const response =
        await fetch(
          url.toString(),
          {
            redirect:
              "follow",

            signal:
              controller.signal,

            headers: {
              "User-Agent":
                "Mozilla/5.0 (compatible; NOCOAIGrowth/1.0)",

              Accept:
                "text/html,application/xhtml+xml",
            },
          }
        );

      if (!response.ok) {
        return null;
      }

      const contentType =
        response.headers.get(
          "content-type"
        ) || "";

      if (
        !contentType.includes(
          "text/html"
        )
      ) {
        return null;
      }

      const text =
        await response.text();

      return text.slice(
        0,
        1_500_000
      );
    } finally {
      clearTimeout(
        timeout
      );
    }
  } catch {
    return null;
  }
}

function extractUsefulLinks(
  html: string,
  baseUrl: string
) {
  const usefulWords = [
    "contact",
    "about",
    "team",
    "staff",
    "people",
    "leadership",
    "company",
    "our-team",
    "meet-the-team",
  ];

  const links:
    string[] = [];

  const regex =
    /href\s*=\s*["']([^"'#]+)["']/gi;

  let match:
    RegExpExecArray | null;

  while (
    (match =
      regex.exec(html))
  ) {
    try {
      const url =
        new URL(
          match[1],
          baseUrl
        );

      const base =
        new URL(
          baseUrl
        );

      if (
        normalizeHostname(
          url.hostname
        ) !==
        normalizeHostname(
          base.hostname
        )
      ) {
        continue;
      }

      const text =
        `${url.pathname} ${url.search}`.toLowerCase();

      if (
        usefulWords.some(
          (word) =>
            text.includes(
              word
            )
        )
      ) {
        url.hash = "";

        links.push(
          url.toString()
        );
      }
    } catch {
      // Ignore malformed links.
    }
  }

  return [
    ...new Set(links),
  ];
}

function extractEmails(
  html: string
) {
  const decoded =
    decodeBasicEntities(
      html
    );

  const emails =
    decoded.match(
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
    ) || [];

  return [
    ...new Set(
      emails
        .map(
          (email) =>
            email
              .toLowerCase()
              .trim()
        )
        .filter(
          isPlausibleEmail
        )
    ),
  ];
}

function scoreWebsiteEmail(
  email: string,
  companyDomain: string,
  pageUrl: string
) {
  const [
    localPart,
    emailDomain,
  ] = email.split("@");

  if (
    !localPart ||
    !emailDomain
  ) {
    return -100;
  }

  let score = 0;

  const normalizedCompanyDomain =
    companyDomain
      .replace(
        /^www\./,
        ""
      )
      .toLowerCase();

  const normalizedEmailDomain =
    emailDomain
      .replace(
        /^www\./,
        ""
      )
      .toLowerCase();

  // Strongly favor first-party company-domain addresses.
  if (
    normalizedEmailDomain ===
    normalizedCompanyDomain
  ) {
    score += 100;
  } else {
    score -= 40;
  }

  // Named addresses are often useful.
  if (
    /^[a-z]+([._-][a-z]+)?$/.test(
      localPart
    ) &&
    !GENERIC_LOCAL_PARTS.has(
      localPart
    )
  ) {
    score += 35;
  }

  if (
    localPart.includes(
      "owner"
    )
  ) {
    score += 50;
  }

  if (
    localPart.includes(
      "president"
    )
  ) {
    score += 45;
  }

  if (
    localPart.includes(
      "sales"
    )
  ) {
    score += 25;
  }

  if (
    localPart.includes(
      "office"
    )
  ) {
    score += 22;
  }

  if (
    localPart.includes(
      "info"
    )
  ) {
    score += 18;
  }

  if (
    localPart.includes(
      "contact"
    )
  ) {
    score += 18;
  }

  if (
    localPart.includes(
      "service"
    )
  ) {
    score += 12;
  }

  if (
    localPart.includes(
      "support"
    )
  ) {
    score += 5;
  }

  const pagePath =
    pageUrl.toLowerCase();

  if (
    pagePath.includes(
      "contact"
    )
  ) {
    score += 15;
  }

  if (
    pagePath.includes(
      "about"
    ) ||
    pagePath.includes(
      "team"
    ) ||
    pagePath.includes(
      "staff"
    )
  ) {
    score += 10;
  }

  return score;
}

function isPlausibleEmail(
  email: string
) {
  const lower =
    email.toLowerCase();

  const blockedFragments = [
    "example.com",
    "email.com",
    "sentry.io",
    "wixpress.com",
    "wordpress.com",
    "cloudflare.com",
    "schema.org",
    "yourdomain.com",
    "domain.com",
    "noreply",
    "no-reply",
    "donotreply",
    "do-not-reply",
  ];

  if (
    blockedFragments.some(
      (fragment) =>
        lower.includes(
          fragment
        )
    )
  ) {
    return false;
  }

  return (
    lower.length <= 254
  );
}

const GENERIC_LOCAL_PARTS =
  new Set([
    "info",
    "contact",
    "sales",
    "office",
    "service",
    "support",
    "hello",
    "admin",
    "help",
    "customerservice",
  ]);

// ==================================================
// STRICT PROSPEO DECISION-MAKER SCORING
// ==================================================

function scoreContact(
  person?: ProspeoPerson | null
) {
  if (!person) {
    return 0;
  }

  const text =
    `${
      person.current_job_title ||
      ""
    } ${
      person.seniority ||
      ""
    } ${
      person.headline ||
      ""
    }`.toLowerCase();

  // Hard exclusions.
  if (
    text.includes(
      "technician"
    ) ||
    text.includes(
      "service tech"
    ) ||
    text.includes(
      "installer"
    ) ||
    text.includes(
      "apprentice"
    ) ||
    text.includes(
      "intern"
    ) ||
    text.includes(
      "journeyman"
    )
  ) {
    return -100;
  }

  let score = 0;

  if (
    text.includes(
      "owner"
    )
  ) {
    score += 100;
  }

  if (
    text.includes(
      "founder"
    )
  ) {
    score += 95;
  }

  if (
    text.includes(
      "president"
    )
  ) {
    score += 90;
  }

  if (
    text.includes(
      "chief executive"
    ) ||
    /\bceo\b/.test(text)
  ) {
    score += 90;
  }

  if (
    text.includes(
      "managing member"
    )
  ) {
    score += 88;
  }

  if (
    text.includes(
      "managing partner"
    )
  ) {
    score += 85;
  }

  if (
    text.includes(
      "general manager"
    )
  ) {
    score += 80;
  }

  if (
    text.includes(
      "operations manager"
    )
  ) {
    score += 65;
  }

  if (
    text.includes(
      "office manager"
    )
  ) {
    score += 55;
  }

  if (
    text.includes(
      "marketing director"
    ) ||
    text.includes(
      "director of marketing"
    )
  ) {
    score += 55;
  }

  if (
    text.includes(
      "marketing manager"
    )
  ) {
    score += 50;
  }

  // Generic roles don't automatically qualify.
  if (
    text.includes(
      "director"
    ) &&
    score === 0
  ) {
    score += 35;
  }

  if (
    text.includes(
      "manager"
    ) &&
    score === 0
  ) {
    score += 25;
  }

  return score;
}

// ==================================================
// HELPERS
// ==================================================

async function markDiscoveryResult(
  supabase: any,
  businessId: string,
  status:
    | "found"
    | "not_found"
) {
  const now =
    new Date().toISOString();

  const { error } =
    await supabase
      .from("businesses")
      .update({
        email_discovery_status:
          status,

        email_discovery_checked_at:
          now,

        updated_at:
          now,
      })
      .eq(
        "id",
        businessId
      );

  if (error) {
    console.error(
      "DISCOVERY STATUS UPDATE FAILED:",
      error
    );
  }
}

function normalizeWebsiteUrl(
  website: string
) {
  try {
    const value =
      website.trim();

    const normalized =
      /^https?:\/\//i.test(
        value
      )
        ? value
        : `https://${value}`;

    const url =
      new URL(
        normalized
      );

    if (
      url.protocol !==
        "https:" &&
      url.protocol !==
        "http:"
    ) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

function normalizeHostname(
  hostname: string
) {
  return hostname
    .replace(
      /^www\./i,
      ""
    )
    .toLowerCase();
}

function buildFullName(
  firstName?: string | null,
  lastName?: string | null
) {
  const name =
    `${
      firstName || ""
    } ${
      lastName || ""
    }`.trim();

  return name || null;
}

function decodeBasicEntities(
  value: string
) {
  return value
    .replace(
      /&#64;|&commat;/gi,
      "@"
    )
    .replace(
      /&#46;|&period;/gi,
      "."
    )
    .replace(
      /&amp;/gi,
      "&"
    );
}

async function isPublicHostname(
  hostname: string
) {
  const lower =
    hostname.toLowerCase();

  if (
    lower ===
      "localhost" ||
    lower.endsWith(
      ".localhost"
    ) ||
    lower.endsWith(
      ".local"
    )
  ) {
    return false;
  }

  try {
    const results =
      await lookup(
        hostname,
        {
          all: true,
        }
      );

    if (
      results.length === 0
    ) {
      return false;
    }

    return results.every(
      ({ address }) =>
        !isPrivateAddress(
          address
        )
    );
  } catch {
    return false;
  }
}

function isPrivateAddress(
  address: string
) {
  if (
    isIP(address) === 4
  ) {
    const parts =
      address
        .split(".")
        .map(Number);

    const [a, b] =
      parts;

    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 &&
        b === 254) ||
      (a === 172 &&
        b >= 16 &&
        b <= 31) ||
      (a === 192 &&
        b === 168)
    );
  }

  if (
    isIP(address) === 6
  ) {
    const lower =
      address.toLowerCase();

    return (
      lower === "::1" ||
      lower.startsWith(
        "fc"
      ) ||
      lower.startsWith(
        "fd"
      ) ||
      lower.startsWith(
        "fe80:"
      )
    );
  }

  return true;
}