export const TEST_MATERIAL_RESEARCH = {
  topic: "Test Material",
  overview: "Test Material is a local fixture used to validate the full Live Learn pipeline without making a live TinyFish request. It simulates a university-level response with notes, sources, next topics, and renderable Mermaid visuals.",
  notes: [
    {
      title: "Purpose of the fixture",
      points: [
        "This fixture lets you test Telegram message flow, Supabase storage, topic history, and visual rendering without using TinyFish credits.",
        "It is useful when you want deterministic output while developing UI and persistence features.",
        "It mirrors the structure expected from the real TinyFish integration."
      ]
    },
    {
      title: "System components under test",
      points: [
        "The bot parser extracts the topic and learning context from the Telegram message.",
        "The formatter turns structured notes into text-first study material for chat delivery.",
        "The visual renderer converts Mermaid diagrams into JPEG and PDF study assets."
      ]
    },
    {
      title: "Expected developer checks",
      points: [
        "Verify that a text note response appears in chat.",
        "Verify that visual files are delivered separately as image and PDF attachments.",
        "Verify that the saved record appears under /topics and persists in Supabase."
      ]
    }
  ],
  visuals: [
    {
      title: "Live Learn Test Flow",
      mermaid: [
        "flowchart LR",
        "  A[Telegram message] --> B[Topic parsing]",
        "  B --> C[Research result]",
        "  C --> D[Text notes in chat]",
        "  C --> E[Mermaid visual rendering]",
        "  E --> F[JPEG output]",
        "  E --> G[PDF output]",
        "  C --> H[Supabase storage]"
      ].join("\n"),
      explanation: "This flowchart represents the main backend path exercised by the local test fixture."
    },
    {
      title: "Testing Mindmap",
      mermaid: [
        "mindmap",
        "  root((Test Material))",
        "    Telegram",
        "      Command parsing",
        "      Message delivery",
        "    Research",
        "      Fixture data",
        "      Stable output",
        "    Storage",
        "      Supabase row",
        "      Topic history",
        "    Visuals",
        "      JPEG",
        "      PDF"
      ].join("\n"),
      explanation: "This mindmap gives you a visual smoke test for the Mermaid rendering path."
    }
  ],
  sources: [
    {
      title: "Local fixture",
      url: "https://example.local/testmaterial"
    }
  ],
  next_topics: [
    "Quiz backend integration",
    "Visual asset uploads",
    "Topic history UX"
  ]
};

export function buildTestMaterialResearch(learningContext = { requestedStyle: "standard", availableMinutes: null }) {
  const style = learningContext.requestedStyle || "standard";
  const minuteLabel = learningContext.availableMinutes
    ? `${learningContext.availableMinutes} minute`
    : "flexible-time";

  if (style === "quick") {
    return {
      topic: "Test Material",
      overview: `This is a short ${minuteLabel} recap fixture for validating quick-study behavior. It keeps only the highest-yield ideas so you can verify that fast lesson prompts produce a compressed response.`,
      notes: [
        {
          title: "Quick takeaway",
          points: [
            "The parser should detect short time windows like 5mins and switch to a quick recap mode.",
            "The response should stay compact, easy to skim, and focused on the essentials."
          ]
        },
        {
          title: "What to verify",
          points: [
            "Check that the intro says this is a quick lesson.",
            "Check that the note count and bullet count are shorter than the deep lesson version."
          ]
        }
      ],
      visuals: [
        {
          title: "Quick Test Flow",
          mermaid: [
            "flowchart LR",
            "  A[Short time hint] --> B[Quick mode]",
            "  B --> C[Compact notes]",
            "  C --> D[Fast recap output]"
          ].join("\n"),
          explanation: "A minimal visual to test the short recap path."
        }
      ],
      sources: [
        {
          title: "Local quick fixture",
          url: "https://example.local/testmaterial/quick"
        }
      ],
      next_topics: [
        "Standard lesson pacing",
        "Deep lesson pacing"
      ]
    };
  }

  if (style === "detailed") {
    return {
      topic: "Test Material",
      overview: "This is an in-depth fixture for validating long-form lesson behavior. It is intentionally richer, denser, and more structured so you can test whether the bot correctly expands the lesson when the user asks for a deep dive.",
      notes: [
        {
          title: "Purpose of deep pacing",
          points: [
            "The parser should detect language like indepth, deep dive, rigorous, and learn a lot.",
            "The lesson should expand in scope instead of only rewriting the same short notes with different wording.",
            "A deep lesson should feel like a study block rather than a recap."
          ]
        },
        {
          title: "Expected structural differences",
          points: [
            "The deep lesson should contain more sections than quick mode.",
            "Each section should contain more substantial bullets with stronger conceptual explanation.",
            "The overview should feel more like a framing paragraph for a proper lesson."
          ]
        },
        {
          title: "What the backend is testing",
          points: [
            "Natural-language pacing detection in the Telegram layer.",
            "Prompt shaping in the TinyFish request builder.",
            "Formatting differences in the returned lesson intro and note body.",
            "The ability to save deeper material while still grouping repeated topics together."
          ]
        },
        {
          title: "How to evaluate the result",
          points: [
            "Compare /learn testmaterial against /learn i have 5mins to learn testmaterial.",
            "Confirm that the in-depth version produces a noticeably larger lesson.",
            "Confirm that visuals still render correctly under the larger payload."
          ]
        }
      ],
      visuals: [
        {
          title: "Depth Escalation Map",
          mermaid: [
            "mindmap",
            "  root((Deep Lesson))",
            "    Detection",
            "      indepth",
            "      deep dive",
            "      rigorous",
            "    Expansion",
            "      More sections",
            "      More bullets",
            "      Stronger explanations",
            "    Validation",
            "      Telegram output",
            "      Stored notes",
            "      Topic grouping"
          ].join("\n"),
          explanation: "A richer visual for testing the deep-lesson path."
        },
        {
          title: "Deep Lesson Pipeline",
          mermaid: [
            "flowchart TD",
            "  A[Deep-language input] --> B[Detailed mode]",
            "  B --> C[Expanded TinyFish goal]",
            "  C --> D[Longer notes]",
            "  D --> E[Rendered visuals]",
            "  E --> F[Saved grouped topic]"
          ].join("\n"),
          explanation: "This diagram tests the in-depth response path end to end."
        }
      ],
      sources: [
        {
          title: "Local deep fixture",
          url: "https://example.local/testmaterial/deep"
        }
      ],
      next_topics: [
        "Prompt pacing controls",
        "Topic accumulation design",
        "Quiz follow-up targeting"
      ]
    };
  }

  return TEST_MATERIAL_RESEARCH;
}
