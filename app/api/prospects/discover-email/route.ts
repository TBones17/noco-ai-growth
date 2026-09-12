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

type FacebookEmailCandidate = {
  email: string;
  pageUrl: string;
  score: number;
};

type ContactQuality = {
  grade: "A" | "B" | "C" | "D" | "F";
  reason: string;
};

const MAX_PAGES = 6;
const FETCH_TIMEOUT_MS = 8000;

const MIN_DECISION_MAKER_SCORE = 50;

// ==================================================
// MAIN ROUTE
// ==================================================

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
        {
          status: 400,
        }
      );
    }

    // --------------------------------------------------
    // ENVIRONMENT
    // --------------------------------------------------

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
        contact_quality,
        contact_quality_reason,
        contact_source,
        contact_verified,

        outreach_status,
        outreach_email,

        do_not_contact,

        email_discovery_status,
        email_discovery_checked_at
      `)
      .eq("id", businessId)
      .maybeSingle();

    if (businessError) {
      throw new Error(
        `Unable to load business: ${businessError.message}`
      );
    }

    if (!business) {
      return NextResponse.json(
        {
          success: false,
          error: "Business not found.",
        },
        {
          status: 404,
        }
      );
    }

    if (business.do_not_contact) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect is marked Do Not Contact.",
        },
        {
          status: 400,
        }
      );
    }

    // --------------------------------------------------
    // EXISTING SAVED CONTACT
    // --------------------------------------------------

    if (business.contact_email) {
      let quality:
        ContactQuality;

      // Existing contacts created before scoring was added
      // get classified without spending another credit.
      if (business.contact_quality) {
        quality = {
          grade:
            business.contact_quality as
              | "A"
              | "B"
              | "C"
              | "D"
              | "F",

          reason:
            business.contact_quality_reason ||
            "Existing saved contact.",
        };
      } else {
        quality =
          classifySavedEmail(
            business.contact_email,
            business.contact_name,
            business.contact_title,
            Boolean(
              business.contact_verified
            )
          );

        const now =
          new Date().toISOString();

        await supabase
          .from("businesses")
          .update({
            contact_quality:
              quality.grade,

            contact_quality_reason:
              quality.reason,

            contact_source:
              business.contact_source ||
              "saved",

            contact_verified:
              Boolean(
                business.contact_verified
              ),

            updated_at:
              now,
          })
          .eq(
            "id",
            businessId
          );
      }

      return NextResponse.json({
        success: true,
        found: true,
        cached: true,
        source:
          business.contact_source ||
          "saved",

        contact: {
          email:
            business.contact_email,

          name:
            business.contact_name,

          title:
            business.contact_title,

          linkedin:
            business.contact_linkedin,

          quality:
            quality.grade,

          qualityReason:
            quality.reason,

          verified:
            Boolean(
              business.contact_verified
            ),
        },

        message:
          "This prospect already has a saved contact.",
      });
    }

    // --------------------------------------------------
    // WEBSITE REQUIRED
    // --------------------------------------------------

    if (!business.website) {
      await saveFailedDiscovery(
        supabase,
        businessId,
        "No website is available for contact discovery."
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        contact: {
          quality: "F",
          verified: false,
        },

        message:
          "This prospect does not have a website.",
      });
    }

    const websiteUrl =
      normalizeWebsiteUrl(
        business.website
      );

    if (!websiteUrl) {
      await saveFailedDiscovery(
        supabase,
        businessId,
        "The saved website could not be converted to a valid URL."
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        contact: {
          quality: "F",
          verified: false,
        },

        message:
          "The prospect website is not a valid URL.",
      });
    }

    const domain =
      normalizeHostname(
        new URL(
          websiteUrl
        ).hostname
      );

    // ==================================================
    // STEP 1 — FREE WEBSITE DISCOVERY
    // ==================================================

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

      const quality =
        classifyWebsiteEmail(
          websiteResult.email,
          domain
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

          contact_name:
            null,

          contact_title:
            null,

          contact_linkedin:
            null,

          contact_quality:
            quality.grade,

          contact_quality_reason:
            quality.reason,

          contact_source:
            "website",

          // We found it publicly, but did not perform
          // mailbox verification.
          contact_verified:
            false,

          outreach_status:
            newOutreachStatus,

          email_discovery_status:
            "found",

          email_discovery_checked_at:
            now,

          updated_at:
            now,
        })
        .eq(
          "id",
          businessId
        )
        .select(`
          id,
          name,

          contact_email,
          contact_name,
          contact_title,
          contact_linkedin,
          contact_quality,
          contact_quality_reason,
          contact_source,
          contact_verified,

          outreach_status,
          email_discovery_status,
          email_discovery_checked_at
        `)
        .maybeSingle();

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

          quality:
            quality.grade,

          qualityReason:
            quality.reason,

          verified:
            false,
        },

        websiteSource:
          websiteResult.pageUrl,

        prospect:
          updated,

        message:
          `Public business email found on ${business.name}'s website.`,
      });
    }

    // ==================================================
    // STEP 2 — FREE FACEBOOK DISCOVERY
    // ==================================================

    console.log(
      "FACEBOOK EMAIL DISCOVERY:",
      business.name
    );

    const facebookResult =
      await discoverFromFacebook(
        websiteUrl,
        domain
      );

    if (facebookResult) {
      console.log(
        "FACEBOOK EMAIL FOUND:",
        facebookResult.email,
        facebookResult.pageUrl
      );

      const quality =
        classifyPublicEmail(
          facebookResult.email,
          domain,
          "Facebook"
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
            facebookResult.email,
          contact_name: null,
          contact_title: null,
          contact_linkedin: null,
          contact_quality:
            quality.grade,
          contact_quality_reason:
            quality.reason,
          contact_source:
            "facebook",
          contact_verified: false,
          outreach_status:
            newOutreachStatus,
          email_discovery_status:
            "found",
          email_discovery_checked_at:
            now,
          updated_at: now,
        })
        .eq("id", businessId)
        .select(`
          id,
          name,
          contact_email,
          contact_name,
          contact_title,
          contact_linkedin,
          contact_quality,
          contact_quality_reason,
          contact_source,
          contact_verified,
          outreach_status,
          email_discovery_status,
          email_discovery_checked_at
        `)
        .maybeSingle();

      if (updateError) {
        throw new Error(
          `Facebook email found but could not be saved: ${updateError.message}`
        );
      }

      return NextResponse.json({
        success: true,
        found: true,
        cached: false,
        source: "facebook",
        contact: {
          email:
            facebookResult.email,
          name: null,
          title: null,
          linkedin: null,
          quality:
            quality.grade,
          qualityReason:
            quality.reason,
          verified: false,
        },
        facebookSource:
          facebookResult.pageUrl,
        prospect: updated,
        message:
          `Public business email found from ${business.name}'s Facebook presence.`,
      });
    }

    // ==================================================
    // STEP 3 — PROSPEO FALLBACK
    // ==================================================

    if (!prospeoApiKey) {
      await saveFailedDiscovery(
        supabase,
        businessId,
        "No public website or Facebook email was found and Prospeo is not configured."
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        contact: {
          quality: "F",
          verified: false,
        },

        message:
          `No public email was found on ${business.name}'s website and Prospeo is not configured.`,
      });
    }

    console.log(
      "FREE CONTACT SEARCH FAILED — TRYING PROSPEO:",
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

          body:
            JSON.stringify({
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
      await saveFailedDiscovery(
        supabase,
        businessId,
        "No website, Facebook, or Prospeo contacts were found."
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        contact: {
          quality: "F",
          verified: false,
        },

        message:
          `No public website, Facebook, or Prospeo contact was found for ${business.name}.`,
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
      await saveFailedDiscovery(
        supabase,
        businessId,
        "Prospeo returned no contacts."
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "none",

        contact: {
          quality: "F",
          verified: false,
        },

        message:
          `No contacts were found for ${business.name}.`,
      });
    }

    // --------------------------------------------------
    // QUALIFY DECISION-MAKERS BEFORE ENRICHMENT
    // --------------------------------------------------

    const ranked =
      results
        .filter(
          (result) =>
            Boolean(
              result.person
                ?.person_id
            )
        )
        .map(
          (result) => ({
            result,

            score:
              scoreContact(
                result.person
              ),
          })
        )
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

    if (
      ranked.length === 0
    ) {
      await saveFailedDiscovery(
        supabase,
        businessId,
        "Prospeo returned people, but none met the decision-maker threshold."
      );

      return NextResponse.json({
        success: true,
        found: false,
        source: "prospeo",

        contact: {
          quality: "F",
          verified: false,
        },

        message:
          `Prospeo found people associated with ${business.name}, but none matched the decision-maker criteria.`,
      });
    }

    // Only test the top few qualified people.
    const candidates =
      ranked.slice(0, 5);

    // --------------------------------------------------
    // ENRICH QUALIFIED CONTACTS
    // --------------------------------------------------

    for (
      const candidate of candidates
    ) {
      const person =
        candidate.result.person;

      if (!person?.person_id) {
        continue;
      }

      console.log(
        "PROSPEO QUALIFIED CONTACT:",
        person.full_name ||
          buildFullName(
            person.first_name,
            person.last_name
          ) ||
          person.person_id,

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

            body:
              JSON.stringify({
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
          "NO VERIFIED EMAIL FOR:",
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
        enrichedPerson
          ?.current_job_title ||
        person.current_job_title ||
        null;

      const contactLinkedin =
        enrichedPerson
          ?.linkedin_url ||
        person.linkedin_url ||
        null;

      const quality =
        classifyVerifiedPerson(
          contactTitle,
          candidate.score
        );

      console.log(
        "VERIFIED PROSPEO CONTACT:",
        contactName,
        contactTitle,
        discoveredEmail,
        "quality:",
        quality.grade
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
            discoveredEmail,

          contact_name:
            contactName,

          contact_title:
            contactTitle,

          contact_linkedin:
            contactLinkedin,

          contact_quality:
            quality.grade,

          contact_quality_reason:
            quality.reason,

          contact_source:
            "prospeo",

          contact_verified:
            true,

          outreach_status:
            newOutreachStatus,

          email_discovery_status:
            "found",

          email_discovery_checked_at:
            now,

          updated_at:
            now,
        })
        .eq(
          "id",
          businessId
        )
        .select(`
          id,
          name,

          contact_email,
          contact_name,
          contact_title,
          contact_linkedin,
          contact_quality,
          contact_quality_reason,
          contact_source,
          contact_verified,

          outreach_status,
          email_discovery_status,
          email_discovery_checked_at
        `)
        .maybeSingle();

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

          verified:
            true,

          quality:
            quality.grade,

          qualityReason:
            quality.reason,

          rankingScore:
            candidate.score,
        },

        prospect:
          updated,

        message:
          `Verified ${quality.grade}-quality contact found for ${business.name}.`,
      });
    }

    // ==================================================
    // NOTHING FOUND
    // ==================================================

    await saveFailedDiscovery(
      supabase,
      businessId,
      "Qualified decision-makers were identified, but no verified email was available."
    );

    return NextResponse.json({
      success: true,
      found: false,
      source: "prospeo",

      contact: {
        quality: "F",
        verified: false,
      },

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
// CONTACT QUALITY
// ==================================================

function classifyVerifiedPerson(
  title?: string | null,
  decisionMakerScore = 0
): ContactQuality {
  const text =
    (
      title ||
      ""
    ).toLowerCase();

  if (
    text.includes("owner") ||
    text.includes("founder") ||
    text.includes("president") ||
    text.includes(
      "chief executive"
    ) ||
    /\bceo\b/.test(text) ||
    text.includes(
      "managing member"
    ) ||
    text.includes(
      "managing partner"
    )
  ) {
    return {
      grade: "A",

      reason:
        "Verified email for a senior owner/executive decision-maker.",
    };
  }

  if (
    text.includes(
      "general manager"
    ) ||
    text.includes(
      "operations manager"
    ) ||
    text.includes(
      "office manager"
    ) ||
    text.includes(
      "marketing manager"
    ) ||
    text.includes(
      "marketing director"
    ) ||
    text.includes(
      "director of marketing"
    ) ||
    decisionMakerScore >=
      MIN_DECISION_MAKER_SCORE
  ) {
    return {
      grade: "B",

      reason:
        "Verified email for a qualified manager or business decision-maker.",
    };
  }

  return {
    grade: "C",

    reason:
      "Verified named business contact, but senior decision-making authority is unclear.",
  };
}

function classifyWebsiteEmail(
  email: string,
  companyDomain: string
): ContactQuality {
  const [
    localPart,
    emailDomain,
  ] = email
    .toLowerCase()
    .split("@");

  const sameDomain =
    normalizeHostname(
      emailDomain || ""
    ) ===
    normalizeHostname(
      companyDomain
    );

  if (
    !sameDomain
  ) {
    return {
      grade: "D",

      reason:
        "Public business email was found, but it uses a third-party email domain and was not independently verified.",
    };
  }

  if (
    localPart &&
    GENERIC_LOCAL_PARTS.has(
      localPart
    )
  ) {
    return {
      grade: "D",

      reason:
        "Public company inbox found on the business website; useful for outreach but not tied to a named decision-maker.",
    };
  }

  return {
    grade: "C",

    reason:
      "Named or non-generic company-domain email found publicly on the business website, but mailbox ownership was not independently verified.",
  };
}

function classifyPublicEmail(
  email: string,
  companyDomain: string,
  sourceLabel: string
): ContactQuality {
  const [localPart, emailDomain] =
    email.toLowerCase().split("@");

  const sameDomain =
    normalizeHostname(emailDomain || "") ===
    normalizeHostname(companyDomain);

  if (
    sameDomain &&
    localPart &&
    !GENERIC_LOCAL_PARTS.has(localPart)
  ) {
    return {
      grade: "C",
      reason:
        `Named or non-generic company-domain email found publicly on ${sourceLabel}, but mailbox ownership was not independently verified.`,
    };
  }

  return {
    grade: "D",
    reason:
      `Public business email found on ${sourceLabel}; useful for outreach but not independently verified or tied to a confirmed decision-maker.`,
  };
}

function classifySavedEmail(
  email: string,
  contactName?: string | null,
  contactTitle?: string | null,
  verified = false
): ContactQuality {
  if (
    verified &&
    contactTitle
  ) {
    return classifyVerifiedPerson(
      contactTitle,
      50
    );
  }

  const localPart =
    email
      .split("@")[0]
      ?.toLowerCase();

  if (
    localPart &&
    GENERIC_LOCAL_PARTS.has(
      localPart
    )
  ) {
    return {
      grade: "D",

      reason:
        "Saved generic business inbox; not tied to a known decision-maker.",
    };
  }

  if (contactName) {
    return {
      grade: verified
        ? "B"
        : "C",

      reason: verified
        ? "Saved verified named business contact."
        : "Saved named business contact that has not been independently verified.",
    };
  }

  return {
    grade: "C",

    reason:
      "Saved non-generic business email; decision-maker identity is not confirmed.",
  };
}

// ==================================================
// WEBSITE DISCOVERY
// ==================================================

async function discoverFromWebsite(
  websiteUrl: string,
  companyDomain: string
): Promise<
  WebsiteEmailCandidate | null
> {
  try {
    const homepage =
      await fetchHtml(
        websiteUrl
      );

    if (!homepage) {
      return null;
    }

    const pages: Array<{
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
      const link of
        candidateLinks.slice(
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

    for (
      const page of pages
    ) {
      const emails =
        extractEmails(
          page.html
        );

      for (
        const email of emails
      ) {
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
      )[0] ||
      null
    );
  } catch (error) {
    console.error(
      "WEBSITE DISCOVERY FAILED:",
      error
    );

    return null;
  }
}

async function discoverFromFacebook(
  websiteUrl: string,
  companyDomain: string
): Promise<FacebookEmailCandidate | null> {
  try {
    const homepage =
      await fetchHtml(websiteUrl);

    if (!homepage) return null;

    const facebookUrls =
      extractFacebookLinks(
        homepage,
        websiteUrl
      ).slice(0, 3);

    if (facebookUrls.length === 0) {
      return null;
    }

    const candidates:
      FacebookEmailCandidate[] = [];

    for (const facebookUrl of facebookUrls) {
      const html =
        await fetchHtml(facebookUrl);

      if (!html) continue;

      const emails =
        extractEmails(html);

      for (const email of emails) {
        const score =
          scorePublicSocialEmail(
            email,
            companyDomain
          );

        if (score > 0) {
          candidates.push({
            email,
            pageUrl:
              facebookUrl,
            score,
          });
        }
      }
    }

    return (
      candidates.sort(
        (a, b) =>
          b.score - a.score
      )[0] || null
    );
  } catch (error) {
    console.error(
      "FACEBOOK DISCOVERY FAILED:",
      error
    );
    return null;
  }
}

function extractFacebookLinks(
  html: string,
  baseUrl: string
) {
  const links: string[] = [];
  const regex =
    /href\s*=\s*["']([^"'#]+)["']/gi;

  let match:
    RegExpExecArray | null;

  while (
    (match = regex.exec(html))
  ) {
    try {
      const url =
        new URL(
          decodeBasicEntities(
            match[1]
          ),
          baseUrl
        );

      const host =
        normalizeHostname(
          url.hostname
        );

      if (
        host === "facebook.com" ||
        host.endsWith(
          ".facebook.com"
        )
      ) {
        // Ignore generic Facebook navigation/share links.
        const path =
          url.pathname.toLowerCase();

        if (
          path.startsWith("/sharer") ||
          path.startsWith("/share") ||
          path === "/" ||
          path.startsWith("/plugins")
        ) {
          continue;
        }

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

function scorePublicSocialEmail(
  email: string,
  companyDomain: string
) {
  const [localPart, emailDomain] =
    email.toLowerCase().split("@");

  if (
    !localPart ||
    !emailDomain
  ) {
    return -100;
  }

  // Avoid accidentally collecting Facebook/Meta operational addresses.
  if (
    emailDomain.includes(
      "facebook.com"
    ) ||
    emailDomain.includes(
      "meta.com"
    )
  ) {
    return -100;
  }

  let score = 10;

  if (
    normalizeHostname(
      emailDomain
    ) ===
    normalizeHostname(
      companyDomain
    )
  ) {
    score += 100;
  }

  if (
    !GENERIC_LOCAL_PARTS.has(
      localPart
    )
  ) {
    score += 30;
  } else {
    score += 10;
  }

  return score;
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
        `${
          url.pathname
        } ${
          url.search
        }`.toLowerCase();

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
    ...new Set(
      links
    ),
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
    normalizeHostname(
      companyDomain
    );

  const normalizedEmailDomain =
    normalizeHostname(
      emailDomain
    );

  if (
    normalizedEmailDomain ===
    normalizedCompanyDomain
  ) {
    score += 100;
  } else {
    score -= 40;
  }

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
    "customer.service",
    "dispatch",
    "booking",
  ]);

// ==================================================
// PROSPEO DECISION-MAKER SCORING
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
// FAILED DISCOVERY
// ==================================================

async function saveFailedDiscovery(
  supabase: any,
  businessId: string,
  reason: string
) {
  const now =
    new Date().toISOString();

  const { error } =
    await supabase
      .from("businesses")
      .update({
        contact_quality:
          "F",

        contact_quality_reason:
          reason,

        contact_source:
          "none",

        contact_verified:
          false,

        email_discovery_status:
          "not_found",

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
      "FAILED DISCOVERY STATUS UPDATE ERROR:",
      error
    );
  }
}

// ==================================================
// URL + SECURITY HELPERS
// ==================================================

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