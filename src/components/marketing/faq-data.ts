export interface FaqItem {
  question: string
  answer: string
}

export const faqs: FaqItem[] = [
  {
    question: 'Does Arbor store or train on my private repository code?',
    answer:
      'Arbor clones the repository into a temporary working copy for the duration of an audit and deletes that copy when processing finishes. Saved reports contain derived results, such as import graphs, scores, and finding locations, rather than complete source files. Arbor does not send source code to an AI model and does not use repository content to train AI models.',
  },
  {
    question: 'When does a queued audit finish?',
    answer:
      'Audits run asynchronously and produce a saved report rather than blocking your browser. A queued scan is stored in the database and the scheduled processor endpoint (/api/worker/process) picks it up, with atomic claims so overlapping runs are safe. Hosted deployments trigger that endpoint on a schedule; self-hosted deployments can run the bundled scheduler container or call the endpoint with your CRON_SECRET. Once picked up, runtime depends on repository size and clone speed.',
  },
  {
    question: 'How does the audit work, and does it use AI?',
    answer:
      'The audit parses JavaScript and TypeScript source with Babel AST tooling to map local imports, exports, selected component structures, and dependencies, then applies explicit rule-based checks. It does not use a language model, so the same code and rule set give the same results. Those results are not a guarantee that every possible issue will be detected.',
  },
  {
    question: 'What permissions does Arbor request from GitHub?',
    answer:
      'Arbor asks GitHub for the read:user, user:email, and repo scopes. The repo scope is broad: GitHub uses it for private repositories, and it can also allow write actions. Arbor uses it only to read repository contents for audits; it does not create commits, branches, or pull requests. Review GitHub’s authorization screen before approving.',
  },
  {
    question: 'How are repository health scores calculated?',
    answer:
      'Scores (0-100) cover six dimensions: Architecture, Tech Debt, Performance, Documentation, Security, and Design System. An overall score combines the applicable dimensions; design-system weighting is omitted for projects without UI components.',
  },
  {
    question: 'Who can see my projects and reports?',
    answer:
      'Each project belongs to the GitHub account that connected it. Reports, analysis history, and exports are only available to that signed-in owner. There are no public report links or public repository badges.',
  },
]
