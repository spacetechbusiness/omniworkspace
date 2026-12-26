// From andrometocsglobal/ootwbizproductai (server/src/data/templates.js, commit 43a8d14), the out-of-the-world
// business product templates, unchanged. Loaded on demand by the Templates app.

import { disciplineTemplates } from './templates-discipline.js';
import { industryTemplates, regionTemplates } from './templates-industry.js';

/**
 * Template library.
 *
 * Three families:
 *   - babok  : IIBA BABOK v3 aligned business-analysis deliverables
 *   - product: product-management artefacts (docs, decks, sheets)
 *   - tech   : technical diagrams seeded as canvas nodes + edges
 *
 * `kind` tells the client how to materialise the template:
 *   doc     -> a document node (sections rendered as headings + body)
 *   sheet   -> a table node (columns + seed rows), exportable to .xlsx
 *   deck    -> a slide-deck node (each section is a slide), exportable to .pptx
 *   diagram -> a set of canvas nodes and edges
 */

const doc = (id, group, title, summary, tags, sections) => ({
  id,
  kind: 'doc',
  group,
  title,
  summary,
  tags,
  sections,
});

const sheet = (id, group, title, summary, tags, columns, rows) => ({
  id,
  kind: 'sheet',
  group,
  title,
  summary,
  tags,
  columns,
  rows,
});

const deck = (id, group, title, summary, tags, slides) => ({
  id,
  kind: 'deck',
  group,
  title,
  summary,
  tags,
  slides,
});

const diagram = (id, group, title, summary, tags, shape) => ({
  id,
  kind: 'diagram',
  group,
  title,
  summary,
  tags,
  ...shape,
});

/* -------------------------------------------------------------------------- */
/* BABOK — business analysis                                                  */
/* -------------------------------------------------------------------------- */

export const babok = [
  doc(
    'babok-brd',
    'Requirements',
    'Business Requirements Document (BRD)',
    'The anchor deliverable: why the change is needed, what the business needs, and how success is judged.',
    ['BABOK 3.0', 'Requirements Analysis', 'Strategy Analysis'],
    [
      {
        heading: '1. Executive Summary',
        guidance: 'Three paragraphs a sponsor can read standing up.',
        body: 'Business context:\nProblem or opportunity:\nRecommended direction:\nExpected value:',
      },
      {
        heading: '2. Business Need & Problem Statement',
        guidance: 'BABOK 6.1 — Analyse Current State. Describe the need, not the solution.',
        body: 'Current state:\nPain points and their measured impact:\nRoot cause (5 Whys / Fishbone):\nCost of doing nothing:',
      },
      {
        heading: '3. Scope',
        guidance: 'Draw the boundary explicitly; out-of-scope prevents more rework than in-scope.',
        body: 'In scope:\n- \nOut of scope:\n- \nAssumptions:\n- \nConstraints (time, budget, regulatory, technical):\n- ',
      },
      {
        heading: '4. Stakeholders',
        guidance: 'BABOK 3.2 — Plan Stakeholder Engagement. Reference the RACI and onion diagram.',
        body: 'Sponsor:\nBusiness owner:\nEnd users / personas:\nRegulatory & compliance:\nDelivery team:\nExternal parties:',
      },
      {
        heading: '5. Business Requirements',
        guidance: 'Outcome-level statements. No UI, no technology.',
        body: 'BR-001 — The business shall …\nBR-002 — The business shall …\nBR-003 — The business shall …',
      },
      {
        heading: '6. Stakeholder & Solution Requirements',
        guidance: 'Functional + non-functional, each traceable to a business requirement.',
        body: 'SR-001 (→ BR-001) — Functional:\nSR-002 (→ BR-001) — Functional:\nNFR-001 — Performance:\nNFR-002 — Security & privacy:\nNFR-003 — Availability:\nNFR-004 — Accessibility:',
      },
      {
        heading: '7. Transition Requirements',
        guidance: 'BABOK 6.4 — temporary capabilities needed only to get from current to future state.',
        body: 'Data migration:\nParallel run / cutover plan:\nTraining and enablement:\nDecommissioning:',
      },
      {
        heading: '8. Success Measures',
        guidance: 'Each measure needs a baseline, a target and a date.',
        body: '| Measure | Baseline | Target | Measured by | Date |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |',
      },
      {
        heading: '9. Risks, Issues & Dependencies',
        guidance: 'Cross-reference the Risk Register.',
        body: 'Key risks:\nOpen issues:\nUpstream/downstream dependencies:',
      },
      {
        heading: '10. Approvals',
        guidance: 'Named approvers, dated.',
        body: '| Name | Role | Decision | Date |\n| --- | --- | --- | --- |\n|  |  |  |  |',
      },
    ],
  ),

  doc(
    'babok-elicitation-plan',
    'Elicitation',
    'Elicitation & Collaboration Plan',
    'BABOK Knowledge Area 4 — how requirements will be drawn out, confirmed and communicated.',
    ['BABOK 4.0', 'Elicitation'],
    [
      {
        heading: 'Objectives',
        guidance: 'What must be known by the end of elicitation.',
        body: '',
      },
      {
        heading: 'Techniques Selected',
        guidance: 'Justify each; BABOK lists 50 techniques, pick deliberately.',
        body: '| Technique | Why chosen | Participants | When |\n| --- | --- | --- | --- |\n| Interviews |  |  |  |\n| Workshops |  |  |  |\n| Document analysis |  |  |  |\n| Observation (job shadowing) |  |  |  |\n| Prototyping |  |  |  |\n| Survey / questionnaire |  |  |  |',
      },
      {
        heading: 'Schedule & Logistics',
        guidance: 'Sessions, durations, facilitation roles.',
        body: '',
      },
      {
        heading: 'Confirmation Approach',
        guidance: 'BABOK 4.4 — how elicitation results get validated against other sources.',
        body: '',
      },
      {
        heading: 'Communication Plan',
        guidance: 'Who receives what, in what format, how often.',
        body: '| Audience | Information | Format | Frequency |\n| --- | --- | --- | --- |\n|  |  |  |  |',
      },
    ],
  ),

  doc(
    'babok-interview-guide',
    'Elicitation',
    'Stakeholder Interview Guide',
    'A structured question set that keeps interviews on the need rather than the solution.',
    ['BABOK 10.25', 'Elicitation'],
    [
      { heading: 'Session Details', guidance: '', body: 'Interviewee:\nRole:\nDate:\nFacilitator / scribe:' },
      {
        heading: 'Context Questions',
        guidance: 'Warm up and establish the frame.',
        body: '1. Walk me through your role and where this process sits in your week.\n2. Who do you hand work to, and who hands work to you?',
      },
      {
        heading: 'Current State',
        guidance: 'Get specifics and numbers, not adjectives.',
        body: '3. Show me how you do this today, step by step.\n4. How many times a day/week? How long does each take?\n5. Where does it break? What do you do when it breaks?\n6. What workaround are you most embarrassed about?',
      },
      {
        heading: 'Needs & Outcomes',
        guidance: '',
        body: '7. If this worked perfectly, what would be different on a Monday morning?\n8. What would you measure to know it was better?\n9. What must absolutely not change?',
      },
      {
        heading: 'Constraints & Risks',
        guidance: '',
        body: '10. What rules, policies or regulations govern this?\n11. Who would object to a change here, and why?',
      },
      { heading: 'Wrap-up', guidance: '', body: '12. What did I not ask that I should have?\n13. Who else should I talk to?\n\nFollow-up actions:' },
    ],
  ),

  sheet(
    'babok-stakeholder-raci',
    'Stakeholders',
    'Stakeholder Analysis & RACI Matrix',
    'Influence/interest classification plus responsibility assignment per deliverable.',
    ['BABOK 3.2', 'Stakeholders'],
    ['Stakeholder', 'Role', 'Interest (H/M/L)', 'Influence (H/M/L)', 'Attitude', 'Engagement approach', 'RACI'],
    [
      ['', 'Executive Sponsor', 'H', 'H', 'Supportive', 'Weekly steering', 'A'],
      ['', 'Business Owner', 'H', 'H', 'Supportive', 'Working sessions', 'R'],
      ['', 'End User Representative', 'H', 'M', 'Neutral', 'Workshops + UAT', 'C'],
      ['', 'Compliance / Risk', 'M', 'H', 'Cautious', 'Gate reviews', 'C'],
      ['', 'Delivery Lead', 'H', 'M', 'Supportive', 'Daily', 'R'],
      ['', 'Support / Operations', 'M', 'M', 'Neutral', 'Readiness reviews', 'I'],
    ],
  ),

  doc(
    'babok-use-case',
    'Requirements',
    'Use Case Specification',
    'Actor-goal-flow specification with alternate and exception paths.',
    ['BABOK 10.47', 'Requirements Analysis'],
    [
      { heading: 'Identification', guidance: '', body: 'Use case ID:\nName:\nPrimary actor:\nSupporting actors:\nLevel (summary / user goal / subfunction):' },
      { heading: 'Goal & Value', guidance: 'One sentence, from the actor\'s point of view.', body: '' },
      { heading: 'Preconditions', guidance: 'What must already be true.', body: '- ' },
      { heading: 'Trigger', guidance: '', body: '' },
      {
        heading: 'Main Success Scenario',
        guidance: 'Numbered, alternating actor and system steps.',
        body: '1. Actor …\n2. System …\n3. Actor …\n4. System …',
      },
      {
        heading: 'Alternate Flows',
        guidance: 'Branches that still succeed.',
        body: '3a. If … then …\n3a1. System …',
      },
      {
        heading: 'Exception Flows',
        guidance: 'Branches that fail; say what the actor sees and what state is left behind.',
        body: '4e. If … then …',
      },
      { heading: 'Postconditions', guidance: 'On success and on failure.', body: 'Success:\nFailure:' },
      { heading: 'Business Rules & NFRs', guidance: '', body: '' },
      { heading: 'Open Questions', guidance: '', body: '' },
    ],
  ),

  sheet(
    'babok-user-stories',
    'Requirements',
    'User Stories with Acceptance Criteria',
    'Backlog-ready story rows with Given/When/Then criteria and INVEST check.',
    ['BABOK 10.48', 'Agile'],
    ['ID', 'As a…', 'I want…', 'So that…', 'Acceptance criteria (Given/When/Then)', 'Priority', 'Estimate', 'INVEST ok?'],
    [
      ['US-001', 'returning customer', 'to save my delivery address', 'checkout takes seconds not minutes', 'Given a saved address, when I reach checkout, then it is preselected.', 'Must', '3', 'Y'],
      ['US-002', 'operations analyst', 'to export the daily exception report', 'I can reconcile in my own tooling', 'Given exceptions exist, when I click Export, then a CSV downloads within 5s.', 'Should', '2', 'Y'],
    ],
  ),

  sheet(
    'babok-traceability',
    'Requirements',
    'Requirements Traceability Matrix',
    'Bidirectional trace from business need through to test coverage.',
    ['BABOK 5.1', 'Traceability'],
    ['Req ID', 'Requirement', 'Type', 'Source', 'Business need', 'Design ref', 'Build ref', 'Test case', 'Status'],
    [
      ['BR-001', '', 'Business', 'Sponsor interview', '', '', '', '', 'Proposed'],
      ['SR-001', '', 'Functional', 'Workshop 12 Mar', 'BR-001', '', '', 'TC-001', 'Approved'],
      ['NFR-001', '', 'Non-functional', 'Architecture review', 'BR-001', '', '', 'TC-014', 'Approved'],
    ],
  ),

  doc(
    'babok-business-case',
    'Strategy',
    'Business Case',
    'The investment argument: options considered, costs, benefits and recommendation.',
    ['BABOK 6.4', 'Strategy Analysis'],
    [
      { heading: 'Problem or Opportunity', guidance: 'Quantify it.', body: '' },
      { heading: 'Desired Outcomes', guidance: 'Measurable business outcomes, not features.', body: '' },
      {
        heading: 'Options Considered',
        guidance: 'Always include "do nothing" as the baseline.',
        body: '| Option | Description | Cost | Benefit | Risk | Verdict |\n| --- | --- | --- | --- | --- | --- |\n| 0. Do nothing |  |  |  |  |  |\n| 1. |  |  |  |  |  |\n| 2. |  |  |  |  |  |',
      },
      { heading: 'Recommended Option', guidance: 'And why the others lost.', body: '' },
      {
        heading: 'Financial Analysis',
        guidance: 'Show the model, not just the answer.',
        body: 'One-off cost:\nRun cost per annum:\nQuantified benefit per annum:\nPayback period:\nNPV (discount rate    %):\nIRR:',
      },
      { heading: 'Non-financial Benefits', guidance: 'Risk reduction, compliance, morale, optionality.', body: '' },
      { heading: 'Key Assumptions', guidance: 'Whatever the numbers are most sensitive to.', body: '' },
      { heading: 'Risks & Mitigations', guidance: '', body: '' },
      { heading: 'Recommendation & Next Decision', guidance: 'Ask for a specific decision by a specific date.', body: '' },
    ],
  ),

  doc(
    'babok-swot',
    'Strategy',
    'SWOT Analysis',
    'Internal strengths/weaknesses against external opportunities/threats, with derived strategies.',
    ['BABOK 10.46', 'Strategy Analysis'],
    [
      { heading: 'Strengths (internal, helpful)', guidance: '', body: '- ' },
      { heading: 'Weaknesses (internal, harmful)', guidance: '', body: '- ' },
      { heading: 'Opportunities (external, helpful)', guidance: '', body: '- ' },
      { heading: 'Threats (external, harmful)', guidance: '', body: '- ' },
      {
        heading: 'Derived Strategies',
        guidance: 'The half most teams skip — this is where SWOT earns its keep.',
        body: 'SO (use strengths to seize opportunities):\nST (use strengths to defend against threats):\nWO (fix weaknesses to unlock opportunities):\nWT (minimise weaknesses and avoid threats):',
      },
    ],
  ),

  sheet(
    'babok-gap-analysis',
    'Strategy',
    'Gap Analysis',
    'Current state vs future state per capability, with the change required to close each gap.',
    ['BABOK 6.2', 'Strategy Analysis'],
    ['Capability', 'Current state', 'Future state', 'Gap', 'Gap type', 'Effort', 'Priority', 'Owner'],
    [
      ['', '', '', '', 'People', '', 'High', ''],
      ['', '', '', '', 'Process', '', 'Medium', ''],
      ['', '', '', '', 'Technology', '', 'High', ''],
      ['', '', '', '', 'Data', '', 'Medium', ''],
    ],
  ),

  sheet(
    'babok-risk-register',
    'Governance',
    'Risk Register',
    'Scored risks with owners, responses and residual scoring.',
    ['BABOK 3.4', 'Risk'],
    ['ID', 'Risk', 'Category', 'Likelihood (1-5)', 'Impact (1-5)', 'Score', 'Response', 'Mitigation', 'Owner', 'Residual', 'Status'],
    [
      ['R-01', '', 'Delivery', '3', '4', '12', 'Mitigate', '', '', '6', 'Open'],
      ['R-02', '', 'Compliance', '2', '5', '10', 'Avoid', '', '', '4', 'Open'],
      ['R-03', '', 'Adoption', '4', '3', '12', 'Mitigate', '', '', '6', 'Open'],
    ],
  ),

  doc(
    'babok-change-request',
    'Governance',
    'Change Request',
    'A single, assessable change with impact analysis and a decision record.',
    ['BABOK 5.4', 'Change Control'],
    [
      { heading: 'Request', guidance: '', body: 'CR ID:\nRaised by:\nDate:\nPriority:\nDescription of change:' },
      { heading: 'Rationale', guidance: 'What breaks or is lost if this is declined.', body: '' },
      {
        heading: 'Impact Assessment',
        guidance: 'BABOK 5.4 — assess against the full solution, not just the requirement in question.',
        body: 'Requirements affected:\nScope impact:\nSchedule impact:\nCost impact:\nRisk impact:\nBenefit impact:\nTesting impact:',
      },
      { heading: 'Options', guidance: 'Accept / defer / reject, and what each costs.', body: '' },
      { heading: 'Decision', guidance: '', body: 'Decision:\nDecided by:\nDate:\nConditions:' },
    ],
  ),

  doc(
    'babok-solution-evaluation',
    'Evaluation',
    'Solution Evaluation Report',
    'BABOK Knowledge Area 8 — is the delivered solution actually delivering value?',
    ['BABOK 8.0', 'Solution Evaluation'],
    [
      { heading: 'Solution Under Evaluation', guidance: '', body: '' },
      {
        heading: 'Measured Performance',
        guidance: 'Against the success measures agreed in the BRD.',
        body: '| Measure | Target | Actual | Variance | Comment |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |',
      },
      { heading: 'Value Delivered', guidance: 'Financial and non-financial, realised to date.', body: '' },
      { heading: 'Limitations of the Solution', guidance: 'BABOK 8.4 — internal to the solution.', body: '' },
      { heading: 'Limitations of the Enterprise', guidance: 'BABOK 8.5 — the organisation blocking value realisation.', body: '' },
      { heading: 'Recommendations', guidance: 'Increase value, retire, replace or leave alone.', body: '' },
    ],
  ),

  sheet(
    'babok-data-dictionary',
    'Data',
    'Data Dictionary',
    'Canonical definition of every business data element in scope.',
    ['BABOK 10.14', 'Data Modelling'],
    ['Element', 'Business definition', 'Type', 'Format / length', 'Allowed values', 'Mandatory', 'Source system', 'Owner', 'PII?', 'Retention'],
    [
      ['customer_id', 'Unique identifier for a customer', 'String', 'UUID v4', '-', 'Y', 'CRM', 'Sales Ops', 'N', '7 years'],
      ['email', 'Primary contact email', 'String', 'RFC 5322, ≤254', '-', 'Y', 'CRM', 'Sales Ops', 'Y', '7 years'],
    ],
  ),

  sheet(
    'babok-nfr',
    'Requirements',
    'Non-Functional Requirements Catalogue',
    'Quality attributes with measurable targets — the requirements most often left vague.',
    ['BABOK 10.30', 'NFR'],
    ['ID', 'Quality attribute', 'Requirement', 'Measure', 'Target', 'Verification method', 'Priority'],
    [
      ['NFR-01', 'Performance', 'Page render under load', 'p95 latency', '< 1.5 s at 500 concurrent users', 'Load test', 'Must'],
      ['NFR-02', 'Availability', 'Service uptime', 'Monthly uptime', '99.9%', 'Monitoring', 'Must'],
      ['NFR-03', 'Security', 'Data at rest encrypted', 'Algorithm', 'AES-256', 'Security review', 'Must'],
      ['NFR-04', 'Accessibility', 'Conformance level', 'WCAG', '2.2 AA', 'Audit', 'Must'],
      ['NFR-05', 'Recoverability', 'Restore after outage', 'RTO / RPO', '4 h / 15 min', 'DR test', 'Should'],
    ],
  ),

  doc(
    'babok-process-model',
    'Process',
    'Business Process Model (As-Is / To-Be)',
    'Narrative companion to a process flowchart, with handoffs and control points named.',
    ['BABOK 10.35', 'Process Modelling'],
    [
      { heading: 'Process Identity', guidance: '', body: 'Process name:\nProcess owner:\nTrigger:\nOutcome:\nFrequency / volume:' },
      { heading: 'As-Is Flow', guidance: 'Step, actor, system, duration, pain.', body: '| # | Step | Actor | System | Duration | Pain |\n| --- | --- | --- | --- | --- | --- |\n| 1 |  |  |  |  |  |' },
      { heading: 'Handoffs & Queues', guidance: 'Where work waits is where value leaks.', body: '' },
      { heading: 'Controls & Compliance Points', guidance: '', body: '' },
      { heading: 'To-Be Flow', guidance: '', body: '| # | Step | Actor | System | Duration | Change |\n| --- | --- | --- | --- | --- | --- |\n| 1 |  |  |  |  |  |' },
      { heading: 'Cycle-time Comparison', guidance: 'Total elapsed vs total touch time, before and after.', body: '' },
    ],
  ),
];

/* -------------------------------------------------------------------------- */
/* Product management                                                         */
/* -------------------------------------------------------------------------- */

export const product = [
  doc(
    'pm-prd',
    'Definition',
    'Product Requirements Document (PRD)',
    'The single source of truth for what is being built, for whom, and why now.',
    ['Product', 'PRD'],
    [
      { heading: 'Summary', guidance: 'One paragraph. If it needs two, the scope is unclear.', body: '' },
      { heading: 'Problem', guidance: 'Evidence first: research, tickets, funnel data.', body: '' },
      { heading: 'Target Users & Jobs to Be Done', guidance: '', body: 'Primary persona:\nJob: When ___, I want to ___, so I can ___.' },
      { heading: 'Goals & Non-Goals', guidance: 'Non-goals are the highest-leverage section here.', body: 'Goals:\n- \nNon-goals:\n- ' },
      { heading: 'Success Metrics', guidance: 'One primary metric, at most three guardrails.', body: 'Primary:\nGuardrails:\nCounter-metric (what must not get worse):' },
      { heading: 'Requirements', guidance: 'Grouped by user flow, prioritised MoSCoW.', body: '| ID | Requirement | Priority | Notes |\n| --- | --- | --- | --- |\n|  |  | Must |  |' },
      { heading: 'User Experience', guidance: 'Link flows and prototypes; describe the happy path in prose.', body: '' },
      { heading: 'Technical Considerations', guidance: 'Constraints, integrations, migrations, data model changes.', body: '' },
      { heading: 'Analytics & Instrumentation', guidance: 'Name the events before the build, not after.', body: '| Event | Trigger | Properties |\n| --- | --- | --- |\n|  |  |  |' },
      { heading: 'Rollout Plan', guidance: 'Flag strategy, cohorts, kill switch.', body: '' },
      { heading: 'Open Questions', guidance: 'With an owner and a needed-by date each.', body: '' },
    ],
  ),

  sheet(
    'pm-rice',
    'Prioritisation',
    'RICE Prioritisation Sheet',
    'Reach x Impact x Confidence / Effort, with the score computed per row.',
    ['Product', 'Prioritisation'],
    ['Initiative', 'Reach (users/qtr)', 'Impact (0.25-3)', 'Confidence (%)', 'Effort (person-months)', 'RICE score', 'Owner', 'Decision'],
    [
      ['', '2000', '2', '80', '3', '=(B2*C2*(D2/100))/E2', '', ''],
      ['', '500', '3', '50', '1', '=(B3*C3*(D3/100))/E3', '', ''],
    ],
  ),

  sheet(
    'pm-okr',
    'Strategy',
    'OKR Planner',
    'Objectives with measurable key results, confidence and weekly check-in.',
    ['Product', 'OKR'],
    ['Objective', 'Key result', 'Baseline', 'Target', 'Current', '% to target', 'Confidence', 'Owner'],
    [
      ['', 'KR1 —', '', '', '', '', '7/10', ''],
      ['', 'KR2 —', '', '', '', '', '5/10', ''],
      ['', 'KR3 —', '', '', '', '', '8/10', ''],
    ],
  ),

  doc(
    'pm-persona',
    'Discovery',
    'User Persona',
    'A research-backed archetype — behaviours and goals, not demographics theatre.',
    ['Product', 'Research'],
    [
      { heading: 'Identity', guidance: '', body: 'Name / archetype:\nRole:\nContext (where and when they work):\nTech comfort:' },
      { heading: 'Goals', guidance: 'What "a good day" means for them.', body: '- ' },
      { heading: 'Frustrations', guidance: 'Quote real research where possible.', body: '- ' },
      { heading: 'Current Behaviour & Workarounds', guidance: '', body: '' },
      { heading: 'What Would Make Them Switch', guidance: '', body: '' },
      { heading: 'What Would Make Them Leave', guidance: '', body: '' },
      { heading: 'Evidence Base', guidance: 'Interviews, analytics, support tickets. Personas without this are fiction.', body: '' },
    ],
  ),

  sheet(
    'pm-journey-map',
    'Discovery',
    'Customer Journey Map',
    'Stage-by-stage actions, thoughts, emotions, pain points and opportunities.',
    ['Product', 'CX'],
    ['Stage', 'Actions', 'Touchpoints', 'Thinking', 'Feeling (-2..+2)', 'Pain points', 'Opportunities', 'Owner'],
    [
      ['Awareness', '', '', '', '0', '', '', ''],
      ['Consideration', '', '', '', '+1', '', '', ''],
      ['Onboarding', '', '', '', '-1', '', '', ''],
      ['Regular use', '', '', '', '+1', '', '', ''],
      ['Support', '', '', '', '-2', '', '', ''],
      ['Renewal / advocacy', '', '', '', '+1', '', '', ''],
    ],
  ),

  deck(
    'pm-roadmap-deck',
    'Planning',
    'Product Roadmap Deck',
    'Now / Next / Later narrative deck ready to present to a leadership team.',
    ['Product', 'Roadmap'],
    [
      { title: 'Product Roadmap', bullets: ['Product / team', 'Period covered', 'Prepared by', 'Date'] },
      { title: 'Where We Are', bullets: ['Adoption today', 'Top three user problems', 'What we learned last quarter'] },
      { title: 'Strategic Themes', bullets: ['Theme 1 — outcome', 'Theme 2 — outcome', 'Theme 3 — outcome'] },
      { title: 'Now (0-3 months)', bullets: ['Committed items', 'Expected outcome', 'Confidence'] },
      { title: 'Next (3-6 months)', bullets: ['Likely items', 'Open questions to resolve first'] },
      { title: 'Later (6-12 months)', bullets: ['Direction, deliberately not committed', 'What would confirm or kill it'] },
      { title: 'Not Doing', bullets: ['Explicitly parked', 'Why', 'What would change our mind'] },
      { title: 'Dependencies & Risks', bullets: ['Cross-team dependencies', 'Top risks and mitigations'] },
      { title: 'Metrics We Are Moving', bullets: ['Primary metric and target', 'Guardrails'] },
      { title: 'Asks', bullets: ['Decisions needed', 'Resources needed', 'By when'] },
    ],
  ),

  doc(
    'pm-mvp-scope',
    'Planning',
    'MVP Scope Definition',
    'The smallest release that tests the riskiest assumption.',
    ['Product', 'MVP'],
    [
      { heading: 'Hypothesis', guidance: 'We believe ___. We will know we are right when ___.', body: '' },
      { heading: 'Riskiest Assumption', guidance: 'The one that, if wrong, invalidates everything.', body: '' },
      { heading: 'Minimum Viable Slice', guidance: 'End-to-end and thin, not a half-built layer cake.', body: '' },
      { heading: 'Explicitly Deferred', guidance: '', body: '' },
      { heading: 'Learning Plan', guidance: 'Instrumentation and qualitative follow-up.', body: '' },
      { heading: 'Kill / Scale Criteria', guidance: 'Decide the thresholds before launch.', body: 'Scale if:\nIterate if:\nKill if:' },
    ],
  ),

  sheet(
    'pm-competitive',
    'Strategy',
    'Competitive Analysis Grid',
    'Feature-by-feature comparison with positioning and a differentiation verdict.',
    ['Product', 'Market'],
    ['Capability', 'Us', 'Competitor A', 'Competitor B', 'Competitor C', 'Our position', 'Action'],
    [
      ['Core workflow', '', '', '', '', 'At parity', ''],
      ['Pricing model', '', '', '', '', 'Advantage', ''],
      ['Integrations', '', '', '', '', 'Behind', ''],
      ['Onboarding time', '', '', '', '', 'Advantage', ''],
      ['Enterprise readiness', '', '', '', '', 'Behind', ''],
    ],
  ),

  doc(
    'pm-launch-plan',
    'Launch',
    'Go-to-Market / Launch Plan',
    'Everything that has to be true on launch day, with owners.',
    ['Product', 'GTM'],
    [
      { heading: 'Launch Summary', guidance: 'What ships, to whom, when, at what tier.', body: '' },
      { heading: 'Positioning & Messaging', guidance: 'One sentence a customer would repeat.', body: 'For ___ who ___, [product] is a ___ that ___. Unlike ___, we ___.' },
      { heading: 'Audience & Segments', guidance: '', body: '' },
      { heading: 'Readiness Checklist', guidance: '', body: '| Area | Item | Owner | Status |\n| --- | --- | --- | --- |\n| Product | Feature flag configured |  |  |\n| Docs | Help centre article live |  |  |\n| Support | Macros + escalation path |  |  |\n| Sales | Deck + objection handling |  |  |\n| Legal | Terms reviewed |  |  |\n| Data | Dashboards live |  |  |' },
      { heading: 'Rollout Sequence', guidance: 'Internal → beta cohort → percentage ramp → GA.', body: '' },
      { heading: 'Comms Plan', guidance: '', body: '' },
      { heading: 'Success Criteria & Review Date', guidance: '', body: '' },
      { heading: 'Rollback Plan', guidance: 'Trigger conditions and the exact steps.', body: '' },
    ],
  ),

  doc(
    'pm-release-notes',
    'Launch',
    'Release Notes',
    'Customer-facing changelog written in outcomes, not ticket titles.',
    ['Product', 'Comms'],
    [
      { heading: 'Version & Date', guidance: '', body: '' },
      { heading: 'Highlights', guidance: 'Two or three, each with the benefit stated first.', body: '' },
      { heading: 'Improvements', guidance: '', body: '- ' },
      { heading: 'Fixes', guidance: '', body: '- ' },
      { heading: 'Breaking Changes & Migration', guidance: 'Be explicit and give a deadline.', body: '' },
      { heading: 'Known Issues', guidance: '', body: '' },
    ],
  ),

  sheet(
    'pm-metrics-tree',
    'Metrics',
    'Metric Tree / KPI Model',
    'North star broken down into input metrics that teams can actually move.',
    ['Product', 'Analytics'],
    ['Level', 'Metric', 'Definition', 'Formula', 'Current', 'Target', 'Owner', 'Cadence'],
    [
      ['North star', '', '', '', '', '', '', 'Monthly'],
      ['L1 input', '', '', '', '', '', '', 'Weekly'],
      ['L1 input', '', '', '', '', '', '', 'Weekly'],
      ['L2 driver', '', '', '', '', '', '', 'Weekly'],
      ['Guardrail', '', '', '', '', '', '', 'Weekly'],
    ],
  ),

  sheet(
    'pm-sprint-backlog',
    'Delivery',
    'Sprint Backlog',
    'Committed items with status, owner and blocker column.',
    ['Product', 'Agile'],
    ['ID', 'Item', 'Type', 'Points', 'Owner', 'Status', 'Blocked by', 'Acceptance met?'],
    [
      ['', '', 'Story', '3', '', 'To do', '', ''],
      ['', '', 'Bug', '1', '', 'In progress', '', ''],
      ['', '', 'Spike', '2', '', 'Done', '', ''],
    ],
  ),
];

/* -------------------------------------------------------------------------- */
/* Technical diagrams                                                         */
/* -------------------------------------------------------------------------- */

const n = (id, label, x, y, shape = 'box', extra = {}) => ({
  id,
  label,
  x,
  y,
  shape,
  ...extra,
});
const e = (from, to, label = '') => ({ from, to, label });

export const tech = [
  diagram(
    'tech-flowchart',
    'Flow',
    'Process Flowchart',
    'Start/decision/process/end flow with the classic shapes, ready to relabel.',
    ['Technical', 'Flowchart'],
    {
      nodes: [
        n('start', 'Start', 0, 0, 'terminator'),
        n('input', 'Receive request', 0, 120, 'io'),
        n('validate', 'Validate input', 0, 240, 'box'),
        n('valid', 'Valid?', 0, 360, 'decision'),
        n('process', 'Process request', -200, 500, 'box'),
        n('reject', 'Return error', 220, 500, 'box'),
        n('persist', 'Persist result', -200, 620, 'store'),
        n('notify', 'Notify caller', -200, 740, 'io'),
        n('end', 'End', 0, 880, 'terminator'),
      ],
      edges: [
        e('start', 'input'),
        e('input', 'validate'),
        e('validate', 'valid'),
        e('valid', 'process', 'Yes'),
        e('valid', 'reject', 'No'),
        e('process', 'persist'),
        e('persist', 'notify'),
        e('notify', 'end'),
        e('reject', 'end'),
      ],
    },
  ),

  diagram(
    'tech-block-diagram',
    'Architecture',
    'System Block Diagram',
    'Layered block view from clients through services to data and third parties.',
    ['Technical', 'Architecture'],
    {
      nodes: [
        n('web', 'Web App\n(React)', -260, 0, 'box'),
        n('mobile', 'Mobile App', 0, 0, 'box'),
        n('partner', 'Partner API\nConsumer', 260, 0, 'box'),
        n('gateway', 'API Gateway\nauth · rate limit · routing', 0, 160, 'wide'),
        n('svc1', 'Identity\nService', -300, 320, 'box'),
        n('svc2', 'Core Domain\nService', 0, 320, 'box'),
        n('svc3', 'Reporting\nService', 300, 320, 'box'),
        n('bus', 'Event Bus', 0, 480, 'wide'),
        n('db', 'Primary DB', -300, 620, 'store'),
        n('cache', 'Cache', 0, 620, 'store'),
        n('warehouse', 'Data Warehouse', 300, 620, 'store'),
        n('ext', 'Third-party\nProviders', 560, 320, 'box'),
      ],
      edges: [
        e('web', 'gateway'),
        e('mobile', 'gateway'),
        e('partner', 'gateway'),
        e('gateway', 'svc1'),
        e('gateway', 'svc2'),
        e('gateway', 'svc3'),
        e('svc1', 'db'),
        e('svc2', 'db'),
        e('svc2', 'cache'),
        e('svc2', 'bus'),
        e('bus', 'svc3'),
        e('svc3', 'warehouse'),
        e('svc2', 'ext'),
      ],
    },
  ),

  diagram(
    'tech-component-diagram',
    'Architecture',
    'Component Diagram',
    'Components with provided and required interfaces, UML-style.',
    ['Technical', 'UML'],
    {
      nodes: [
        n('ui', '«component»\nUI Shell', -280, 0, 'component'),
        n('state', '«component»\nState Store', 0, 0, 'component'),
        n('api', '«component»\nAPI Client', 280, 0, 'component'),
        n('auth', '«component»\nAuth Module', -280, 200, 'component'),
        n('domain', '«component»\nDomain Logic', 0, 200, 'component'),
        n('persist', '«component»\nPersistence Adapter', 280, 200, 'component'),
        n('iface1', '‹‹interface››\nISession', -140, 380, 'interface'),
        n('iface2', '‹‹interface››\nIRepository', 140, 380, 'interface'),
      ],
      edges: [
        e('ui', 'state', 'uses'),
        e('state', 'domain', 'uses'),
        e('domain', 'api', 'uses'),
        e('auth', 'iface1', 'provides'),
        e('state', 'iface1', 'requires'),
        e('persist', 'iface2', 'provides'),
        e('domain', 'iface2', 'requires'),
      ],
    },
  ),

  diagram(
    'tech-sequence',
    'Behaviour',
    'Sequence Diagram',
    'Lifelines and ordered messages for a request/response interaction.',
    ['Technical', 'UML'],
    {
      nodes: [
        n('user', 'User', -360, 0, 'actor'),
        n('client', 'Client App', -120, 0, 'lifeline'),
        n('apiL', 'API', 120, 0, 'lifeline'),
        n('dbL', 'Database', 360, 0, 'lifeline'),
        n('m1', '1. submit form', -240, 160, 'message'),
        n('m2', '2. POST /orders', 0, 260, 'message'),
        n('m3', '3. INSERT order', 240, 360, 'message'),
        n('m4', '4. row id', 240, 460, 'message'),
        n('m5', '5. 201 Created', 0, 560, 'message'),
        n('m6', '6. confirmation', -240, 660, 'message'),
      ],
      edges: [
        e('user', 'client'),
        e('client', 'apiL'),
        e('apiL', 'dbL'),
      ],
    },
  ),

  diagram(
    'tech-erd',
    'Data',
    'Entity Relationship Diagram',
    'Entities with primary/foreign keys and crow-foot style relationships.',
    ['Technical', 'Data Model'],
    {
      nodes: [
        n('customer', 'Customer\n─────────\nPK customer_id\n   name\n   email', -300, 0, 'entity'),
        n('order', 'Order\n─────────\nPK order_id\nFK customer_id\n   placed_at\n   status', 0, 0, 'entity'),
        n('line', 'OrderLine\n─────────\nPK line_id\nFK order_id\nFK product_id\n   qty\n   unit_price', 300, 0, 'entity'),
        n('product', 'Product\n─────────\nPK product_id\n   sku\n   name\n   price', 300, 280, 'entity'),
        n('payment', 'Payment\n─────────\nPK payment_id\nFK order_id\n   amount\n   method', 0, 280, 'entity'),
      ],
      edges: [
        e('customer', 'order', '1 : N'),
        e('order', 'line', '1 : N'),
        e('product', 'line', '1 : N'),
        e('order', 'payment', '1 : N'),
      ],
    },
  ),

  diagram(
    'tech-c4-context',
    'Architecture',
    'C4 Level 1 — System Context',
    'The system, its users and the external systems it talks to.',
    ['Technical', 'C4'],
    {
      nodes: [
        n('person1', 'Person\n─────\nCustomer', -300, 0, 'actor'),
        n('person2', 'Person\n─────\nOperations Analyst', 300, 0, 'actor'),
        n('system', 'Software System\n──────────────\nOOTW Platform\n\nProvides the core capability', 0, 220, 'wide'),
        n('ext1', 'External System\n──────────────\nPayment Provider', -320, 460, 'box'),
        n('ext2', 'External System\n──────────────\nEmail Service', 0, 460, 'box'),
        n('ext3', 'External System\n──────────────\nIdentity Provider', 320, 460, 'box'),
      ],
      edges: [
        e('person1', 'system', 'uses'),
        e('person2', 'system', 'administers'),
        e('system', 'ext1', 'takes payment via'),
        e('system', 'ext2', 'sends mail via'),
        e('system', 'ext3', 'authenticates via'),
      ],
    },
  ),

  diagram(
    'tech-data-flow',
    'Data',
    'Data Flow Diagram (Level 1)',
    'External entities, processes, data stores and the flows between them.',
    ['Technical', 'DFD'],
    {
      nodes: [
        n('ext-user', 'User', -360, 0, 'box'),
        n('p1', '1.0\nCapture Input', -100, 0, 'process'),
        n('p2', '2.0\nValidate & Enrich', 160, 0, 'process'),
        n('p3', '3.0\nPublish Results', 160, 260, 'process'),
        n('d1', 'D1 | Raw Store', -100, 260, 'store'),
        n('d2', 'D2 | Curated Store', 420, 130, 'store'),
        n('ext-bi', 'BI Consumer', 420, 380, 'box'),
      ],
      edges: [
        e('ext-user', 'p1', 'submission'),
        e('p1', 'd1', 'raw record'),
        e('d1', 'p2', 'raw record'),
        e('p2', 'd2', 'curated record'),
        e('d2', 'p3', 'curated record'),
        e('p3', 'ext-bi', 'report'),
      ],
    },
  ),

  doc(
    'tech-adr',
    'Decisions',
    'Architecture Decision Record (ADR)',
    'One decision, its context, the options weighed and the consequences accepted.',
    ['Technical', 'ADR'],
    [
      { heading: 'ADR Number & Title', guidance: '', body: 'ADR-000:' },
      { heading: 'Status', guidance: 'Proposed / Accepted / Superseded by ADR-xxx', body: '' },
      { heading: 'Context', guidance: 'The forces at play. No decision here, only pressure.', body: '' },
      { heading: 'Options Considered', guidance: '', body: '| Option | Pros | Cons |\n| --- | --- | --- |\n|  |  |  |' },
      { heading: 'Decision', guidance: 'We will …', body: '' },
      { heading: 'Consequences', guidance: 'Both the good and the debt taken on.', body: 'Positive:\nNegative:\nNeutral:' },
      { heading: 'Revisit When', guidance: 'The condition that would reopen this.', body: '' },
    ],
  ),

  doc(
    'tech-integration-spec',
    'Integration',
    'Integration Specification',
    'Contract between two systems: transport, schema, errors, throughput and security.',
    ['Technical', 'Integration'],
    [
      { heading: 'Parties & Direction', guidance: '', body: 'Producer:\nConsumer:\nDirection:\nPattern (sync request/response, async event, batch file):' },
      { heading: 'Transport & Endpoint', guidance: '', body: 'Protocol:\nEndpoint:\nMethod:\nContent type:' },
      { heading: 'Authentication', guidance: '', body: 'Scheme:\nCredential rotation:\nIP allow-list:' },
      { heading: 'Request Schema', guidance: '', body: '```json\n{\n\n}\n```' },
      { heading: 'Response Schema', guidance: '', body: '```json\n{\n\n}\n```' },
      { heading: 'Error Handling', guidance: 'Codes, retry policy, idempotency, poison-message route.', body: '| Code | Meaning | Retryable | Consumer action |\n| --- | --- | --- | --- |\n|  |  |  |  |' },
      { heading: 'Throughput & SLA', guidance: '', body: 'Expected volume:\nPeak:\nRate limit:\nLatency target:\nAvailability target:' },
      { heading: 'Observability', guidance: 'Correlation IDs, logs, alerts, dashboards.', body: '' },
      { heading: 'Versioning & Deprecation', guidance: '', body: '' },
    ],
  ),
];

export const allTemplates = [
  ...babok.map((t) => ({ ...t, family: 'babok' })),
  ...product.map((t) => ({ ...t, family: 'product' })),
  ...tech.map((t) => ({ ...t, family: 'tech' })),
  ...disciplineTemplates.map((t) => ({ ...t, family: 'discipline' })),
  ...industryTemplates.map((t) => ({ ...t, family: 'industry' })),
  ...regionTemplates.map((t) => ({ ...t, family: 'region' })),
];

export const families = [
  { id: 'babok', label: 'Business Analysis (BABOK)', blurb: 'IIBA BABOK v3 aligned deliverables' },
  { id: 'product', label: 'Product Management', blurb: 'Docs, decks and sheets for product teams' },
  { id: 'tech', label: 'Technical', blurb: 'Flowcharts, block, component and data diagrams' },
  {
    id: 'discipline',
    label: 'Discipline',
    blurb: 'App · data · integration · systems · quantum · AI · AI apps · AI agents',
  },
  {
    id: 'industry',
    label: 'Industry',
    blurb: 'Insurance · BFSI · HealthTech · Spacetech · retail · manufacturing · public sector and more',
  },
  {
    id: 'region',
    label: 'Global & Regional',
    blurb: 'Privacy, AI and financial-services landscapes by continent and country',
  },
];

export function findTemplate(id) {
  return allTemplates.find((t) => t.id === id) ?? null;
}
