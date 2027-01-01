import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { requireMember } from "@/lib/auth";
import { demoValuation } from "@/lib/demoCars";
import { FEED_VIEWS, type FeedView } from "@/lib/feedViews";
import { feedListingFilter } from "@/lib/leadFilters";
import { TERMINAL_STAGES } from "@/lib/stages";
import { loadBuyBoxConfig } from "@/lib/buyBoxStore";
import { getOpportunityAssessment, type OpportunityAssessment, type Recommendation } from "@/lib/opportunity";
import { ASSIGNEE, withAssignedTo } from "@/lib/leadAssignee";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 15;
// Score/margin ranking assesses at most this many of the newest matching rows.
// The response says so (candidateSetCapped/assessedCount) so the UI never
// implies the ranking is exhaustive.
const CANDIDATE_CAP = 500;
const SORTS = ["score", "newest", "margin", "distance", "age"] as const;
type FeedSort = (typeof SORTS)[number];

const RECOMMENDATIONS: Recommendation[] = ["BUY", "INVESTIGATE", "WATCH", "PASS"];

function parsePage(value: string | null) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseSort(value: string | null): FeedSort {
  return (SORTS as readonly string[]).includes(value ?? "") ? (value as FeedSort) : "score";
}

function parseView(value: string | null): FeedView {
  return (FEED_VIEWS as readonly string[]).includes(value ?? "") ? (value as FeedView) : "active";
}

function parseRecommendation(value: string | null): Recommendation | null {
  return (RECOMMENDATIONS as readonly string[]).includes(value ?? "") ? (value as Recommendation) : null;
}

type AssessedLead = Record<string, unknown> & {
  assessment: OpportunityAssessment;
  createdAt: string;
  distanceMiles: number | null;
};

export async function GET(request: Request) {
  const member = await requireMember();
  if ("response" in member) return member.response;
  const { db } = member;

  try {
    const params = new URL(request.url).searchParams;
    const page = parsePage(params.get("page"));
    const sort = parseSort(params.get("sort"));
    const recommendationFilter = parseRecommendation(params.get("recommendation"));
    const q = (params.get("q") ?? "").trim().slice(0, 60);
    const view = parseView(params.get("view"));

    const listingFilter = feedListingFilter(member);
    const openOpportunity: Prisma.LeadWhereInput[] = [
      listingFilter,
      { passedAt: null },
      { stage: { notIn: TERMINAL_STAGES } },
    ];
    const viewFilters: Record<FeedView, Prisma.LeadWhereInput[]> = {
      active: openOpportunity,
      mine: [...openOpportunity, { assignedToId: member.id }],
      watching: [...openOpportunity, { watchedAt: { not: null } }],
      passed: [listingFilter, { passedAt: { not: null } }],
    };
    // SQLite LIKE is case-insensitive for ASCII, so `contains` works as search.
    const searchFilter: Prisma.LeadWhereInput[] = q
      ? [
          {
            OR: [
              { make: { contains: q } },
              { model: { contains: q } },
              { trim: { contains: q } },
              { listingTitle: { contains: q } },
              { vin: { contains: q } },
            ],
          },
        ]
      : [];
    const where: Prisma.LeadWhereInput = { AND: [...viewFilters[view], ...searchFilter] };

    // The candidate set must be pre-ordered by the field the user is sorting
    // on — capping a newest-first set and then sorting by age/distance in
    // memory would silently hide truly old/distant listings once matching
    // rows exceed the cap. Score/margin have no DB column, so those rank
    // within the newest CANDIDATE_CAP rows (disclosed via candidateSetCapped).
    const candidateOrder: Prisma.LeadOrderByWithRelationInput[] =
      view === "passed"
        ? [{ passedAt: "desc" }]
        : sort === "age"
        ? [{ createdAt: "asc" }]
        : sort === "distance"
        ? [{ distanceMiles: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }]
        : [{ createdAt: "desc" }];

    const [matchingTotal, candidates, buyBox] = await Promise.all([
      db.lead.count({ where }),
      db.lead.findMany({
        where,
        orderBy: candidateOrder,
        take: CANDIDATE_CAP,
        include: ASSIGNEE,
      }),
      loadBuyBoxConfig(member),
    ]);

    const assessed: AssessedLead[] = candidates.map((lead) => {
      const serialized = {
        ...withAssignedTo(lead),
        market: demoValuation(lead.vin)?.estimate ?? null,
        createdAt: lead.createdAt.toISOString(),
        updatedAt: lead.updatedAt.toISOString(),
        watchedAt: lead.watchedAt ? lead.watchedAt.toISOString() : null,
        passedAt: lead.passedAt ? lead.passedAt.toISOString() : null,
        nextActionAt: lead.nextActionAt ? lead.nextActionAt.toISOString() : null,
        nextActionCompletedAt: lead.nextActionCompletedAt
          ? lead.nextActionCompletedAt.toISOString()
          : null,
      };
      return { ...serialized, assessment: getOpportunityAssessment(serialized, buyBox.config) };
    });

    const filtered = recommendationFilter
      ? assessed.filter((lead) => lead.assessment.recommendation === recommendationFilter)
      : assessed;

    const ranked = [...filtered].sort((a, b) => {
      if (sort === "score") {
        return (
          b.assessment.finalOpportunityScore - a.assessment.finalOpportunityScore ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt)
        );
      }
      if (sort === "margin") {
        const aGross = a.assessment.baseProjectedGross ?? Number.NEGATIVE_INFINITY;
        const bGross = b.assessment.baseProjectedGross ?? Number.NEGATIVE_INFINITY;
        return bGross - aGross || Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      if (sort === "distance") {
        return (a.distanceMiles ?? Number.POSITIVE_INFINITY) - (b.distanceMiles ?? Number.POSITIVE_INFINITY);
      }
      if (sort === "age") {
        return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt); // newest
    });

    const total = ranked.length;
    const pageLeads = ranked.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    return NextResponse.json({
      leads: pageLeads,
      total,
      matchingTotal,
      page,
      pageSize: PAGE_SIZE,
      view,
      sort,
      candidateSetCapped: matchingTotal > CANDIDATE_CAP,
      assessedCount: candidates.length,
      buyBoxPersisted: buyBox.persisted,
    });
  } catch (error) {
    console.error("Error fetching opportunity feed:", error);
    return NextResponse.json({ error: "Failed to fetch feed" }, { status: 500 });
  }
}
