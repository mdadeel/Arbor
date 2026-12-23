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
      'A scan usually starts within seconds of being requested, and a progress bar shows the step it is on. You can leave the page: the scan runs on the server and saves a report. If the server is busy, the scan waits in a queue that is also processed on a schedule. Run time depends on repository size and clone speed.',
  },
  {
    question: 'How does the audit work, and does it use AI?',
    answer:
      'The audit parses JavaScript and TypeScript with Babel, and reads the structure of Python and Go files, to map imports, exports, components, and dependencies. It then applies the rule-based checks listed on the Checks page. No language model takes part, so the same code and rules give the same results; dependency advisories, and the security score they lower, can change as OSV.dev publishes new ones. An optional AI advisor, using your own OpenAI or Anthropic key, can suggest fixes but never changes scores or findings. Those results are not a guarantee that every possible issue will be detected.',
  },
  {
    question: 'What permissions does Arbor request from GitHub?',
    answer:
      'Arbor is a GitHub App, so you choose which repositories it can reach and can change or remove that access on GitHub at any time. On those repositories it can read code and checks, and write contents, pull requests, issues, commit statuses, and Actions runs. It also reads your email address to create your account. Scans only read your code. Arbor writes to GitHub only for actions you turn on or click: posting a status on pull requests, merging or updating a pull request, re-running failed jobs, and creating an issue. It can never do more than your own GitHub account can.',
  },
  {
    question: 'How are repository health scores calculated?',
    answer:
      'Scores (0-100) cover six dimensions: Architecture, Tech Debt, Performance, Documentation, Security, and Design System. An overall score combines the applicable dimensions; design-system weighting is omitted for projects without UI components.',
  },
  {
    question: 'Can I fix the findings with my own AI tool?',
    answer:
      'Yes. Every finding has a Copy AI prompt button, and you can copy one prompt for all findings in a filtered list. The prompt contains the file, line, rule, evidence, and suggested fix, plus instructions to confirm the issue and run your tests. It is copied to your clipboard and works in any AI coding tool that can open your repository; Arbor sends it nowhere.',
  },
  {
    question: 'Can I review and merge pull requests in Arbor?',
    answer:
      'Yes, if your GitHub account can write to the repository. The Pull requests tab shows what blocks each open pull request, such as conflicts, failing checks, or a missing review, and how to clear it. You can merge, update a branch, and re-run failed jobs there. GitHub still enforces your branch rules. Reading the diff and leaving review comments happen on GitHub.',
  },
  {
    question: 'Who can see my projects and reports?',
    answer:
      'Each project belongs to the GitHub account that connected it. Reports, history, and exports are private to that signed-in owner by default. The owner can create a read-only share link for one report and revoke it at any time, or, for a public repository, embed a score badge that shows only the latest overall score.',
  },
]
