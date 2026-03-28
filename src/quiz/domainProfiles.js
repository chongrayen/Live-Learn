export const COMMON_EXTRACTION_INSTRUCTIONS = `
Return JSON only with these keys:
- title: string
- source_url: string
- published_at: string or null
- notes: array of 3 short bullet strings
- hook: string
- why_it_matters: string
Do not return markdown.
`.trim();

function sourceTarget(config) {
  return config;
}

function domainProfile(config) {
  return {
    ...config,
    sourceFor(category) {
      return this.sources.find((source) => source.category === category) ?? null;
    },
  };
}

export const DOMAIN_REGISTRY = {
  ai_ml: domainProfile({
    key: "ai_ml",
    label: "AI/ML",
    sources: [
      sourceTarget({
        key: "papers",
        label: "Recent papers",
        category: "papers",
        startUrlTemplate:
          "https://arxiv.org/search/?query={topic_query}&searchtype=all&abstracts=show&order=-announced_date_first&size=10",
        goalTemplate: `Review the most relevant recent paper for the topic '{topic}'. Open the strongest match, extract the central idea, what changed recently, and one concept worth quizzing. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "news",
        label: "News and labs",
        category: "news",
        startUrlTemplate: "https://openai.com/news/",
        goalTemplate: `On this site, find the most relevant recent announcement, release, or research post related to '{topic}'. Open the best match and extract the most current practical development for a learner. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "docs",
        label: "Official docs",
        category: "docs",
        startUrlTemplate: "https://huggingface.co/docs",
        goalTemplate: `Find the documentation page or changelog most relevant to '{topic}'. Extract the operational detail or definition a practitioner should know right now. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "community",
        label: "Community discussion",
        category: "community",
        startUrlTemplate:
          "https://hn.algolia.com/?dateRange=all&page=0&prefix=true&query={topic_query}&sort=byDate&type=story",
        goalTemplate: `Review the most relevant current community discussion related to '{topic}'. Extract the practitioner's concern, confusion, or debate that would make a good quiz angle. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
    ],
  }),
  biotech: domainProfile({
    key: "biotech",
    label: "Biotech",
    sources: [
      sourceTarget({
        key: "papers",
        label: "Recent papers",
        category: "papers",
        startUrlTemplate: "https://pubmed.ncbi.nlm.nih.gov/?term={topic_query}&sort=date",
        goalTemplate: `Find a recent paper or review relevant to '{topic}' and extract the key mechanism or finding for a learner. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "news",
        label: "Industry news",
        category: "news",
        startUrlTemplate: "https://www.statnews.com/",
        goalTemplate: `Find the most relevant recent biotech or clinical news item on this site for '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "docs",
        label: "Reference sources",
        category: "docs",
        startUrlTemplate: "https://pubmed.ncbi.nlm.nih.gov/",
        goalTemplate: `Find an authoritative reference or review on this site that clarifies the fundamentals of '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "community",
        label: "Community discussion",
        category: "community",
        startUrlTemplate: "https://www.reddit.com/search/?q={topic_query}",
        goalTemplate: `Find a relevant community discussion about '{topic}' and extract the most common misunderstanding or debate. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
    ],
  }),
  finance: domainProfile({
    key: "finance",
    label: "Finance",
    sources: [
      sourceTarget({
        key: "papers",
        label: "Research",
        category: "papers",
        startUrlTemplate:
          "https://papers.ssrn.com/sol3/results.cfm?RequestTimeout=50000000&txtKey_Words={topic_query}",
        goalTemplate: `Find a relevant recent research paper or working paper for '{topic}' and extract the main thesis and why it matters now. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "news",
        label: "Market news",
        category: "news",
        startUrlTemplate: "https://www.ft.com/",
        goalTemplate: `Find the most relevant recent market or policy development on this site for '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "docs",
        label: "Filings and rules",
        category: "docs",
        startUrlTemplate: "https://www.sec.gov/search-filings",
        goalTemplate: `Find the most relevant filing, disclosure, or rule update for '{topic}' on this site. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "community",
        label: "Community discussion",
        category: "community",
        startUrlTemplate: "https://www.reddit.com/search/?q={topic_query}",
        goalTemplate: `Find a current community discussion about '{topic}' and extract the most common confusion or tradeoff people debate. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
    ],
  }),
  law_policy: domainProfile({
    key: "law_policy",
    label: "Law and policy",
    sources: [
      sourceTarget({
        key: "primary",
        label: "Primary sources",
        category: "papers",
        startUrlTemplate:
          "https://www.congress.gov/search?q=%7B%22source%22%3A%22legislation%22%2C%22search%22%3A%22{topic_query}%22%7D",
        goalTemplate: `Find the most relevant bill, ruling, filing, or executive action for '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "analysis",
        label: "Analysis",
        category: "news",
        startUrlTemplate: "https://www.brookings.edu/",
        goalTemplate: `Find the most relevant recent analysis or explainer for '{topic}' on this site. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "reference",
        label: "Reference material",
        category: "docs",
        startUrlTemplate: "https://www.whitehouse.gov/",
        goalTemplate: `Find an authoritative reference or policy page that helps explain '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "community",
        label: "Community discussion",
        category: "community",
        startUrlTemplate: "https://news.ycombinator.com/",
        goalTemplate: `Find a relevant public discussion about '{topic}' and extract the most common confusion or implication being debated. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
    ],
  }),
};

export function genericProfile() {
  return domainProfile({
    key: "generic",
    label: "Generic fast-moving field",
    sources: [
      sourceTarget({
        key: "research",
        label: "Research",
        category: "papers",
        startUrlTemplate: "https://www.google.com/search?q={topic_query}",
        goalTemplate: `Find a recent high-signal research or expert source for '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "news",
        label: "News",
        category: "news",
        startUrlTemplate: "https://news.google.com/search?q={topic_query}",
        goalTemplate: `Find the most relevant recent news development for '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "docs",
        label: "Reference material",
        category: "docs",
        startUrlTemplate: "https://www.google.com/search?q={topic_query}+official+documentation",
        goalTemplate: `Find an authoritative reference or documentation page for '{topic}'. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
      sourceTarget({
        key: "community",
        label: "Community discussion",
        category: "community",
        startUrlTemplate: "https://www.reddit.com/search/?q={topic_query}",
        goalTemplate: `Find a current community discussion for '{topic}' and extract the main confusion or debate. ${COMMON_EXTRACTION_INSTRUCTIONS}`,
      }),
    ],
  });
}

export function inferDomain(topic, explicitDomain) {
  if (explicitDomain && DOMAIN_REGISTRY[explicitDomain]) {
    return DOMAIN_REGISTRY[explicitDomain];
  }

  const lowered = String(topic).toLowerCase();
  if (["llm", "model", "transformer", "inference", "agent", "rag", "ai", "ml"].some((token) => lowered.includes(token))) {
    return DOMAIN_REGISTRY.ai_ml;
  }
  if (["biotech", "crispr", "genomics", "drug", "clinical"].some((token) => lowered.includes(token))) {
    return DOMAIN_REGISTRY.biotech;
  }
  if (["finance", "market", "equity", "macro", "rates", "credit"].some((token) => lowered.includes(token))) {
    return DOMAIN_REGISTRY.finance;
  }
  if (["law", "policy", "regulation", "court", "statute", "compliance"].some((token) => lowered.includes(token))) {
    return DOMAIN_REGISTRY.law_policy;
  }
  return genericProfile();
}
