// From andrometocsglobal/ootwbizproductai (server/src/data/templates-discipline.js, commit 43a8d14), the out-of-the-world
// business product templates, unchanged. Loaded on demand by the Templates app.

/**
 * Discipline template families.
 *
 * Business-analysis deliverables organised by the kind of work rather than the
 * industry: application, data, integration, systems, quantum, AI, AI apps and
 * agentic AI.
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

const n = (id, label, x, y, shape = 'box') => ({ id, label, x, y, shape });
const e = (from, to, label = '') => ({ from, to, label });

/* ========================================================================== */
/* Application                                                                */
/* ========================================================================== */

export const application = [
  doc(
    'app-requirements-pack',
    'Application',
    'Application Requirements Pack',
    'End-to-end requirements for a business application: capabilities, screens, rules, data and quality attributes.',
    ['Application', 'Requirements'],
    [
      { heading: '1. Application Purpose', guidance: 'One paragraph. What job does this application do that nothing else does?', body: '' },
      { heading: '2. Users & Access Model', guidance: 'Roles, permissions and the principle behind them.', body: '| Role | Description | Can see | Can change | Approval rights |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '3. Capability Map', guidance: 'Level 1 and level 2 capabilities. Features come later.', body: '' },
      { heading: '4. Screen / Journey Inventory', guidance: 'Every screen, its purpose and its entry points.', body: '| Screen | Purpose | Entry from | Primary action | Roles |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '5. Functional Requirements', guidance: 'Grouped by capability, each with an ID.', body: 'FR-001 —\nFR-002 —' },
      { heading: '6. Business Rules', guidance: 'Stated so they can be tested. Avoid burying them in prose.', body: '| Rule ID | Rule | Trigger | Exception | Owner |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '7. Data Requirements', guidance: 'Entities the app owns vs entities it references.', body: '' },
      { heading: '8. Integrations', guidance: 'Cross-reference the Integration Landscape Map.', body: '' },
      { heading: '9. Non-Functional Requirements', guidance: 'Performance, availability, security, accessibility, observability.', body: '' },
      { heading: '10. Offline, Error & Edge Behaviour', guidance: 'The section that separates a spec from a wish list.', body: 'Network loss:\nPartial save:\nConcurrent edit:\nPermission revoked mid-session:' },
      { heading: '11. Migration & Cutover', guidance: '', body: '' },
      { heading: '12. Open Questions', guidance: 'Owner and needed-by date each.', body: '' },
    ],
  ),

  doc(
    'app-mobile-spec',
    'Application',
    'Mobile Application Specification',
    'Platform-specific requirements: device matrix, offline behaviour, permissions, store compliance.',
    ['Application', 'Mobile'],
    [
      { heading: 'Platforms & Device Matrix', guidance: 'Minimum OS, screen classes, form factors you commit to.', body: '| Platform | Min version | Devices tested | Notes |\n| --- | --- | --- | --- |\n| iOS |  |  |  |\n| Android |  |  |  |' },
      { heading: 'Offline & Sync Behaviour', guidance: 'The hardest part of mobile. Be explicit.', body: 'What works offline:\nConflict resolution strategy:\nSync trigger and cadence:\nStale-data indicator:' },
      { heading: 'Device Permissions', guidance: 'Each permission needs a justification the store will accept.', body: '| Permission | Why needed | Degraded behaviour if denied |\n| --- | --- | --- |\n|  |  |  |' },
      { heading: 'Push Notifications', guidance: 'Categories, opt-in flow, quiet hours.', body: '' },
      { heading: 'Performance Budgets', guidance: 'Cold start, interaction latency, bundle size, battery.', body: 'Cold start p95:\nScreen transition p95:\nApp size:\nBackground battery:' },
      { heading: 'Accessibility', guidance: 'Screen reader, dynamic type, contrast, touch target size.', body: '' },
      { heading: 'Store Compliance & Release', guidance: 'Review guidelines that affect design, phased rollout, forced-update policy.', body: '' },
      { heading: 'Analytics & Crash Reporting', guidance: '', body: '' },
    ],
  ),

  doc(
    'app-legacy-modernisation',
    'Application',
    'Legacy Modernisation Assessment',
    'Decide per component whether to retain, rehost, refactor, rebuild or retire — with the evidence behind each call.',
    ['Application', 'Modernisation'],
    [
      { heading: 'Scope of Assessment', guidance: 'Which systems, which boundaries.', body: '' },
      { heading: 'Current State Inventory', guidance: '', body: '| Component | Tech | Age | Business criticality | Change frequency | Known defects | Support status |\n| --- | --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |  |' },
      { heading: 'Disposition per Component', guidance: 'The 6 Rs. Every row needs a reason, not just a verdict.', body: '| Component | Disposition | Rationale | Cost band | Risk | Sequence |\n| --- | --- | --- | --- | --- | --- |\n|  | Retain / Rehost / Replatform / Refactor / Rebuild / Retire |  |  |  |  |' },
      { heading: 'Dependency & Sequencing', guidance: 'What must move before what, and why.', body: '' },
      { heading: 'Data Migration Strategy', guidance: '', body: '' },
      { heading: 'Coexistence Period', guidance: 'How old and new run side by side without diverging.', body: '' },
      { heading: 'Business Case Summary', guidance: 'Run-cost delta, risk reduction, capability unlocked.', body: '' },
    ],
  ),

  sheet(
    'app-accessibility-audit',
    'Application',
    'Accessibility Requirements & Audit (WCAG 2.2)',
    'Conformance criteria with responsibility, test method and status — the artefact auditors actually ask for.',
    ['Application', 'Accessibility', 'WCAG'],
    ['Criterion', 'Level', 'Requirement', 'Applies to', 'Test method', 'Owner', 'Status', 'Evidence'],
    [
      ['1.1.1 Non-text Content', 'A', 'All meaningful images have text alternatives', 'All screens', 'Screen reader + manual', 'Design', 'Not started', ''],
      ['1.4.3 Contrast (Minimum)', 'AA', 'Text contrast ≥ 4.5:1 (3:1 for large text)', 'Design system', 'Automated + spot check', 'Design', 'Not started', ''],
      ['2.1.1 Keyboard', 'A', 'All functionality available from a keyboard', 'All screens', 'Manual', 'Engineering', 'Not started', ''],
      ['2.4.7 Focus Visible', 'AA', 'Keyboard focus indicator always visible', 'All screens', 'Manual', 'Engineering', 'Not started', ''],
      ['2.5.8 Target Size (Minimum)', 'AA', 'Targets at least 24x24 CSS px', 'Mobile + touch', 'Automated', 'Design', 'Not started', ''],
      ['3.3.7 Redundant Entry', 'A', 'Previously entered information is auto-populated or selectable', 'Forms', 'Manual', 'Engineering', 'Not started', ''],
      ['4.1.2 Name, Role, Value', 'A', 'Custom components expose correct semantics', 'Components', 'Screen reader', 'Engineering', 'Not started', ''],
    ],
  ),
];

/* ========================================================================== */
/* Data                                                                       */
/* ========================================================================== */

export const data = [
  doc(
    'data-requirements-spec',
    'Data',
    'Data Requirements Specification',
    'What data the solution needs, where it comes from, what it means and what quality it must meet.',
    ['Data', 'Requirements'],
    [
      { heading: '1. Business Questions to Answer', guidance: 'Start from decisions, not tables.', body: '' },
      { heading: '2. Conceptual Data Model', guidance: 'Entities and relationships in business language.', body: '' },
      { heading: '3. Source Systems', guidance: '', body: '| Source | Owner | Extract method | Frequency | Volume | Known issues |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: '4. Data Elements', guidance: 'Cross-reference the Data Dictionary.', body: '' },
      { heading: '5. Transformation Rules', guidance: 'Every derived field needs its formula written down.', body: '| Target field | Source | Rule | Null handling | Owner |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '6. Data Quality Requirements', guidance: 'Thresholds, not adjectives.', body: '| Dimension | Measure | Threshold | Action on breach |\n| --- | --- | --- | --- |\n| Completeness |  | ≥ 99% |  |\n| Accuracy |  |  |  |\n| Timeliness |  | < 15 min lag |  |\n| Uniqueness |  | 0 duplicates |  |\n| Consistency |  |  |  |' },
      { heading: '7. Retention & Archival', guidance: 'Per data class, with the legal basis.', body: '' },
      { heading: '8. Access & Classification', guidance: 'Public / internal / confidential / restricted, and who gets what.', body: '' },
      { heading: '9. Lineage Requirements', guidance: 'What must be traceable, and to what depth.', body: '' },
    ],
  ),

  sheet(
    'data-quality-rules',
    'Data',
    'Data Quality Rules Catalogue',
    'Executable quality rules with thresholds, severity and remediation owner.',
    ['Data', 'Quality'],
    ['Rule ID', 'Data element', 'Dimension', 'Rule expression', 'Threshold', 'Severity', 'On breach', 'Owner', 'Frequency'],
    [
      ['DQ-001', 'customer.email', 'Validity', 'Matches RFC 5322 pattern', '≥ 99.5%', 'High', 'Quarantine record', 'CRM Ops', 'Hourly'],
      ['DQ-002', 'order.total', 'Accuracy', 'total = sum(line.qty * line.price) ± 0.01', '100%', 'Critical', 'Block load + alert', 'Finance Data', 'Per batch'],
      ['DQ-003', 'customer.id', 'Uniqueness', 'No duplicate ids in the active set', '100%', 'Critical', 'Halt pipeline', 'MDM', 'Per load'],
      ['DQ-004', 'product.category', 'Consistency', 'Value exists in the reference hierarchy', '≥ 99%', 'Medium', 'Route to stewardship queue', 'Merch Ops', 'Daily'],
      ['DQ-005', 'event.timestamp', 'Timeliness', 'Ingested within 15 minutes of event time', '≥ 98%', 'High', 'Page on-call', 'Platform', 'Continuous'],
    ],
  ),

  doc(
    'data-migration-plan',
    'Data',
    'Data Migration Plan',
    'Profiling through reconciliation — the plan that stops a migration from silently losing records.',
    ['Data', 'Migration'],
    [
      { heading: 'Scope & Approach', guidance: 'Big bang, phased or trickle. Justify.', body: '' },
      { heading: 'Profiling Findings', guidance: 'Do this before committing to a date.', body: '| Object | Records | Nulls | Duplicates | Orphans | Verdict |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: 'Mapping Specification', guidance: 'Source field → target field → rule.', body: '' },
      { heading: 'Cleansing Requirements', guidance: 'What is fixed at source vs in flight, and who does it.', body: '' },
      { heading: 'Migration Sequence', guidance: 'Reference data first, then master, then transactional.', body: '' },
      { heading: 'Reconciliation Controls', guidance: 'Counts, checksums, financial totals, sampled record comparison.', body: '| Control | Method | Tolerance | Owner |\n| --- | --- | --- | --- |\n| Row counts | Source vs target | 0 |  |\n| Financial totals | Sum of balances | 0.00 |  |\n| Sample comparison | 200 random records | 100% match |  |' },
      { heading: 'Fallback Plan', guidance: 'The point of no return, and what happens before it.', body: '' },
      { heading: 'Dress Rehearsals', guidance: 'How many, with what data, and the exit criteria.', body: '' },
    ],
  ),

  doc(
    'data-dpia',
    'Data',
    'Data Protection Impact Assessment (DPIA)',
    'GDPR Article 35 style assessment, usable as a template for equivalent regimes elsewhere.',
    ['Data', 'Privacy', 'GDPR'],
    [
      { heading: '1. Processing Description', guidance: 'Nature, scope, context and purposes.', body: '' },
      { heading: '2. Lawful Basis', guidance: 'And for special category data, the additional condition.', body: '' },
      { heading: '3. Data Inventory', guidance: '', body: '| Data category | Special category? | Subjects | Source | Recipients | Retention | Transfers outside region |\n| --- | --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |  |' },
      { heading: '4. Necessity & Proportionality', guidance: 'Could the purpose be achieved with less data?', body: '' },
      { heading: '5. Data Subject Rights', guidance: 'How access, rectification, erasure, portability and objection are actually served.', body: '' },
      { heading: '6. Risks to Individuals', guidance: '', body: '| Risk | Likelihood | Severity | Overall | Mitigation | Residual |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: '7. Security Measures', guidance: 'Technical and organisational.', body: '' },
      { heading: '8. Consultation', guidance: 'DPO, data subjects, processors, supervisory authority if needed.', body: '' },
      { heading: '9. Outcome & Sign-off', guidance: '', body: '' },
    ],
  ),

  sheet(
    'data-governance-register',
    'Data',
    'Data Governance & Lineage Register',
    'Ownership, stewardship, classification and upstream/downstream lineage per data domain.',
    ['Data', 'Governance'],
    ['Data domain', 'Business owner', 'Steward', 'Classification', 'System of record', 'Upstream', 'Downstream', 'Retention', 'Review date'],
    [
      ['Customer', '', '', 'Confidential', 'CRM', 'Web, Store POS', 'Warehouse, Marketing', '7 years', ''],
      ['Product', '', '', 'Internal', 'PIM', 'Supplier feeds', 'Web, Warehouse', 'Indefinite', ''],
      ['Order', '', '', 'Confidential', 'Order Service', 'Web, App, Partner API', 'Finance, Warehouse', '10 years', ''],
      ['Employee', '', '', 'Restricted', 'HRIS', 'Recruitment', 'Payroll, Access Mgmt', '6 years post-exit', ''],
    ],
  ),

  doc(
    'data-analytics-requirements',
    'Data',
    'Analytics & Reporting Requirements',
    'Metric definitions, dimensions, refresh expectations and the decisions each report supports.',
    ['Data', 'Analytics'],
    [
      { heading: 'Decisions Supported', guidance: 'A report nobody acts on is waste. Name the decision.', body: '| Report | Decision it supports | Audience | Cadence |\n| --- | --- | --- | --- |\n|  |  |  |  |' },
      { heading: 'Metric Definitions', guidance: 'One canonical definition each, agreed by the business owner.', body: '| Metric | Definition | Formula | Grain | Owner |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: 'Dimensions & Hierarchies', guidance: '', body: '' },
      { heading: 'Freshness & Latency', guidance: 'Per report, with the business reason for it.', body: '' },
      { heading: 'Historical Depth & Restatement', guidance: 'What happens when a past figure changes.', body: '' },
      { heading: 'Access Control', guidance: 'Row-level and column-level rules.', body: '' },
    ],
  ),
];

/* ========================================================================== */
/* Integration                                                                */
/* ========================================================================== */

export const integration = [
  diagram(
    'int-landscape-map',
    'Integration',
    'Integration Landscape Map',
    'Systems, the flows between them and the middleware in the middle — the picture every integration conversation needs.',
    ['Integration', 'Architecture'],
    {
      nodes: [
        n('crm', 'CRM', -420, 0),
        n('erp', 'ERP', -140, 0),
        n('ecom', 'E-commerce', 140, 0),
        n('wms', 'Warehouse (WMS)', 420, 0),
        n('esb', 'Integration Layer\napi gateway · event bus · mapping', 0, 190, 'wide'),
        n('mdm', 'Master Data\nManagement', -420, 380, 'store'),
        n('dw', 'Data Warehouse', 0, 380, 'store'),
        n('partner', 'Partner / EDI', 420, 380),
      ],
      edges: [
        e('crm', 'esb', 'customer'),
        e('erp', 'esb', 'finance'),
        e('ecom', 'esb', 'orders'),
        e('wms', 'esb', 'stock'),
        e('esb', 'mdm', 'golden record'),
        e('esb', 'dw', 'events'),
        e('esb', 'partner', 'EDI 850/856'),
      ],
    },
  ),

  sheet(
    'int-interface-register',
    'Integration',
    'Interface Register',
    'Every interface in the estate with its pattern, contract, owner and SLA.',
    ['Integration', 'Governance'],
    ['ID', 'Source', 'Target', 'Business purpose', 'Pattern', 'Protocol', 'Format', 'Frequency', 'Volume/day', 'Owner', 'SLA', 'Status'],
    [
      ['INT-001', 'E-commerce', 'Order Service', 'Order capture', 'Sync request/response', 'HTTPS/REST', 'JSON', 'Real time', '12,000', '', 'p95 < 500 ms', 'Live'],
      ['INT-002', 'Order Service', 'WMS', 'Fulfilment instruction', 'Async event', 'AMQP', 'JSON', 'Real time', '12,000', '', '< 60 s end to end', 'Live'],
      ['INT-003', 'ERP', 'Data Warehouse', 'Finance extract', 'Batch file', 'SFTP', 'CSV', 'Nightly', '1 file', '', 'Complete by 05:00', 'Live'],
      ['INT-004', 'Partner', 'Order Service', 'Purchase orders', 'B2B', 'AS2', 'EDI 850', 'Hourly', '400', '', '< 15 min', 'Design'],
    ],
  ),

  sheet(
    'int-event-catalogue',
    'Integration',
    'Event / Message Catalogue',
    'The published contract for every domain event: schema owner, payload, ordering and replay policy.',
    ['Integration', 'Events'],
    ['Event name', 'Producer', 'Consumers', 'Trigger', 'Key fields', 'Partition key', 'Ordering guarantee', 'Retention', 'Replayable', 'Schema version'],
    [
      ['order.placed', 'Order Service', 'WMS, Finance, Analytics', 'Checkout completes', 'orderId, customerId, total, lines[]', 'orderId', 'Per order', '7 days', 'Yes', 'v2'],
      ['order.cancelled', 'Order Service', 'WMS, Finance', 'Cancellation accepted', 'orderId, reason, cancelledAt', 'orderId', 'Per order', '7 days', 'Yes', 'v1'],
      ['stock.adjusted', 'WMS', 'E-commerce, Analytics', 'Count or receipt', 'sku, locationId, delta, reason', 'sku', 'Per sku', '30 days', 'Yes', 'v1'],
      ['payment.settled', 'Payments', 'Finance, Order Service', 'Settlement confirmed', 'paymentId, orderId, amount, currency', 'paymentId', 'Per payment', '90 days', 'Yes', 'v3'],
    ],
  ),

  doc(
    'int-api-contract',
    'Integration',
    'API Contract Specification',
    'A consumer-ready contract: resources, schemas, errors, versioning, auth and rate limits.',
    ['Integration', 'API'],
    [
      { heading: 'Overview & Consumers', guidance: 'Who is this for and what problem does it solve for them?', body: '' },
      { heading: 'Authentication & Authorisation', guidance: 'Scheme, scopes, token lifetime, rotation.', body: '' },
      { heading: 'Resources & Operations', guidance: '', body: '| Method | Path | Purpose | Idempotent | Scope required |\n| --- | --- | --- | --- | --- |\n| GET |  |  | Yes |  |\n| POST |  |  | With key |  |' },
      { heading: 'Request / Response Schemas', guidance: 'Include a realistic example per operation, not just the schema.', body: '```json\n{\n\n}\n```' },
      { heading: 'Error Model', guidance: 'Stable codes, retryable flag, and the consumer action for each.', body: '| HTTP | Code | Meaning | Retryable | Consumer action |\n| --- | --- | --- | --- | --- |\n| 400 | invalid_request |  | No | Fix and resend |\n| 409 | conflict |  | No | Re-read then retry |\n| 429 | rate_limited |  | Yes | Back off per Retry-After |\n| 503 | unavailable |  | Yes | Exponential backoff |' },
      { heading: 'Idempotency & Retries', guidance: 'Key format, window, and what a duplicate returns.', body: '' },
      { heading: 'Pagination, Filtering, Sorting', guidance: '', body: '' },
      { heading: 'Rate Limits & Quotas', guidance: 'Per consumer tier, with the headers that report them.', body: '' },
      { heading: 'Versioning & Deprecation Policy', guidance: 'How breaking changes are announced and how long old versions live.', body: '' },
      { heading: 'Observability for Consumers', guidance: 'Correlation id, status page, sandbox.', body: '' },
    ],
  ),

  sheet(
    'int-middleware-selection',
    'Integration',
    'Integration Platform Selection Matrix',
    'Weighted comparison of iPaaS / ESB / event-broker candidates against requirements.',
    ['Integration', 'Vendor'],
    ['Criterion', 'Weight', 'Must/Should', 'Candidate A', 'Candidate B', 'Candidate C', 'Notes'],
    [
      ['Protocol coverage (REST, SOAP, EDI, file)', '5', 'Must', '', '', '', ''],
      ['Event streaming and replay', '5', 'Must', '', '', '', ''],
      ['Data residency options', '5', 'Must', '', '', '', ''],
      ['Monitoring and alerting', '4', 'Must', '', '', '', ''],
      ['Schema registry and governance', '4', 'Should', '', '', '', ''],
      ['Developer experience and local testing', '3', 'Should', '', '', '', ''],
      ['Total cost at projected volume', '5', 'Must', '', '', '', ''],
      ['Exit strategy and lock-in', '4', 'Should', '', '', '', ''],
    ],
  ),
];

/* ========================================================================== */
/* Systems                                                                    */
/* ========================================================================== */

export const systems = [
  doc(
    'sys-requirements-spec',
    'Systems',
    'System Requirements Specification (SyRS)',
    'ISO/IEC/IEEE 29148 shaped specification for a system rather than a single application.',
    ['Systems', 'ISO 29148'],
    [
      { heading: '1. System Purpose & Context', guidance: 'System boundary diagram plus a paragraph.', body: '' },
      { heading: '2. Stakeholders & Operational Concepts', guidance: 'How the system is used across its life, including degraded modes.', body: '' },
      { heading: '3. System Capabilities', guidance: 'Numbered, each verifiable.', body: 'SYS-001 — The system shall …' },
      { heading: '4. Interfaces', guidance: 'External systems, users, hardware, environment.', body: '| Interface | Type | Direction | Standard | Owner |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '5. Performance & Capacity', guidance: 'Steady state, peak, growth horizon.', body: '' },
      { heading: '6. Availability & Resilience', guidance: 'RTO, RPO, failure modes, degraded operation.', body: '' },
      { heading: '7. Security Requirements', guidance: 'Threat model summary and the controls it drives.', body: '' },
      { heading: '8. Environmental & Physical', guidance: 'Where applicable: temperature, power, EMC, mounting.', body: '' },
      { heading: '9. Verification Method per Requirement', guidance: 'Inspection, analysis, demonstration or test — chosen per requirement.', body: '' },
      { heading: '10. Constraints & Assumptions', guidance: '', body: '' },
    ],
  ),

  sheet(
    'sys-verification-matrix',
    'Systems',
    'Verification & Validation Matrix',
    'Every requirement mapped to its verification method, test case, evidence and acceptance decision.',
    ['Systems', 'V&V'],
    ['Req ID', 'Requirement', 'Method (I/A/D/T)', 'Test case', 'Environment', 'Expected result', 'Actual', 'Evidence ref', 'Verdict', 'Verified by'],
    [
      ['SYS-001', '', 'T', 'TC-001', 'Integration', '', '', '', 'Pending', ''],
      ['SYS-002', '', 'A', 'AN-001', 'Model', '', '', '', 'Pending', ''],
      ['NFR-01', '', 'T', 'PERF-001', 'Performance', '', '', '', 'Pending', ''],
      ['SEC-01', '', 'D', 'SEC-001', 'Staging', '', '', '', 'Pending', ''],
    ],
  ),

  sheet(
    'sys-environment-matrix',
    'Systems',
    'Environment & Release Matrix',
    'What exists where, with data classification, refresh policy and who can deploy.',
    ['Systems', 'Release'],
    ['Environment', 'Purpose', 'Data', 'Refresh policy', 'Integrations', 'Deploy approval', 'Availability', 'Owner'],
    [
      ['Development', 'Feature work', 'Synthetic', 'On demand', 'Stubbed', 'Self-service', 'Best effort', ''],
      ['Test', 'Functional test', 'Masked copy', 'Weekly', 'Sandbox partners', 'QA lead', 'Business hours', ''],
      ['Performance', 'Load and soak', 'Volume-scaled synthetic', 'Per campaign', 'Simulated', 'Perf lead', 'Scheduled', ''],
      ['Staging', 'Release rehearsal', 'Masked production-like', 'Per release', 'Partner sandbox', 'Release manager', '24/5', ''],
      ['Production', 'Live', 'Live', 'n/a', 'Live', 'Change board', '24/7', ''],
    ],
  ),

  doc(
    'sys-cutover-runbook',
    'Systems',
    'Cutover Plan & Runbook',
    'Minute-by-minute plan with owners, checkpoints, go/no-go gates and the rollback trigger.',
    ['Systems', 'Cutover'],
    [
      { heading: 'Cutover Summary', guidance: 'Window, systems affected, business impact, comms plan.', body: '' },
      { heading: 'Pre-requisites (T-7 to T-1)', guidance: '', body: '| # | Task | Owner | Due | Status |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: 'Go / No-Go Criteria', guidance: 'Decided before the night, not during it.', body: '' },
      { heading: 'Cutover Sequence', guidance: 'Every step with a duration and a verification.', body: '| # | Time | Step | Owner | Duration | Verification | Rollback point |\n| --- | --- | --- | --- | --- | --- | --- |\n| 1 |  |  |  |  |  |  |' },
      { heading: 'Point of No Return', guidance: 'The exact step after which rollback is no longer viable.', body: '' },
      { heading: 'Rollback Procedure', guidance: 'Triggers, steps, and how long it takes.', body: '' },
      { heading: 'Post-Cutover Verification', guidance: 'Business smoke tests, not just technical health checks.', body: '' },
      { heading: 'Hypercare', guidance: 'Duration, staffing, escalation path, exit criteria.', body: '' },
    ],
  ),
];

/* ========================================================================== */
/* Quantum technology                                                         */
/* ========================================================================== */

export const quantum = [
  doc(
    'qt-readiness-assessment',
    'Quantum',
    'Quantum Readiness Assessment',
    'Where quantum computing and post-quantum cryptography actually touch this organisation, and on what timeline.',
    ['Quantum', 'Strategy'],
    [
      { heading: '1. Why Now', guidance: 'Separate the cryptographic deadline (real, dated) from the compute opportunity (speculative).', body: 'Cryptographic driver:\nCompute driver:\nRegulatory driver:' },
      { heading: '2. Cryptographic Exposure', guidance: 'Harvest-now-decrypt-later makes long-lived secrets urgent today.', body: '| Asset | Algorithm in use | Secret lifetime | Exposure | Priority |\n| --- | --- | --- | --- | --- |\n| TLS termination | RSA-2048 / ECDHE | Session | Medium | 2 |\n| Signed firmware | ECDSA P-256 | 10+ years | High | 1 |\n| Archived records | AES-256 + RSA wrap | 30 years | High | 1 |\n| Code signing | RSA-4096 | 5 years | High | 1 |' },
      { heading: '3. Candidate Compute Use Cases', guidance: 'Be honest about which are near-term and which are research.', body: '| Use case | Problem class | Classical baseline | Quantum advantage claim | Evidence | Horizon |\n| --- | --- | --- | --- | --- | --- |\n| Portfolio optimisation | Combinatorial |  | Unproven at scale |  | Research |\n| Molecular simulation | Chemistry |  | Plausible |  | 5-10 yr |\n| Route optimisation | Combinatorial |  | Weak vs heuristics |  | Research |' },
      { heading: '4. Skills & Partnerships', guidance: 'Internal capability vs vendor vs academic partnership.', body: '' },
      { heading: '5. Recommended Position', guidance: 'Most organisations: act now on PQC, monitor on compute. Say so plainly if that is the answer.', body: '' },
      { heading: '6. Roadmap & Review Trigger', guidance: 'What development would change this assessment?', body: '' },
    ],
  ),

  doc(
    'qt-pqc-migration',
    'Quantum',
    'Post-Quantum Cryptography Migration Plan',
    'Discover, prioritise and replace quantum-vulnerable cryptography, aligned to NIST PQC standards.',
    ['Quantum', 'Security', 'PQC'],
    [
      { heading: '1. Scope & Standards Baseline', guidance: 'Name the standards you are migrating to (e.g. ML-KEM, ML-DSA, SLH-DSA) and the mandate driving the date.', body: '' },
      { heading: '2. Cryptographic Bill of Materials (CBOM)', guidance: 'You cannot migrate what you have not inventoried.', body: '| System | Component | Algorithm | Key size | Purpose | Cert authority | Owner | Vulnerable? |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |  |  |' },
      { heading: '3. Prioritisation', guidance: 'Longest secret lifetime and highest impact first.', body: 'Tier 1 — long-lived confidentiality and root-of-trust signing:\nTier 2 — external-facing transport:\nTier 3 — internal short-lived:' },
      { heading: '4. Crypto-Agility Requirements', guidance: 'The lasting outcome: algorithms become configuration, not code.', body: 'CA-001 — Algorithms selectable without a code change.\nCA-002 — Hybrid (classical + PQC) modes supported during transition.\nCA-003 — Key sizes and certificate profiles are configuration.\nCA-004 — Rollback to classical possible within one release.' },
      { heading: '5. Dependency on Third Parties', guidance: 'Vendors, HSMs, browsers, partners — often the real constraint.', body: '| Party | Component | Their PQC roadmap | Our contingency |\n| --- | --- | --- | --- |\n|  |  |  |  |' },
      { heading: '6. Migration Sequence & Testing', guidance: 'Hybrid first, interop tested, then cut over.', body: '' },
      { heading: '7. Performance Impact', guidance: 'Larger keys and signatures change payload sizes and handshake latency. Measure.', body: '' },
      { heading: '8. Milestones & Reporting', guidance: '', body: '' },
    ],
  ),

  sheet(
    'qt-usecase-feasibility',
    'Quantum',
    'Quantum Use-Case Feasibility Scorecard',
    'Score candidate problems honestly against problem fit, data readiness, baseline strength and time horizon.',
    ['Quantum', 'Feasibility'],
    ['Use case', 'Problem class', 'Classical baseline quality', 'Data readiness', 'Problem size today', 'Hardware needed', 'Advantage evidence', 'Horizon', 'Score /25', 'Verdict'],
    [
      ['', 'Optimisation', 'Strong heuristic', 'Good', '10^3 vars', 'Fault-tolerant', 'Theoretical only', '10+ yr', '', 'Monitor'],
      ['', 'Simulation', 'Poor / intractable', 'Good', '50 qubits equiv.', 'NISQ+', 'Peer-reviewed', '5-10 yr', '', 'Pilot'],
      ['', 'Machine learning', 'Strong', 'Weak', '', 'Fault-tolerant', 'Contested', '10+ yr', '', 'Do not pursue'],
      ['', 'Cryptanalysis (defensive)', 'n/a', 'n/a', 'n/a', 'n/a', 'Established threat', 'Act now', '', 'Migrate to PQC'],
    ],
  ),
];

/* ========================================================================== */
/* AI                                                                         */
/* ========================================================================== */

export const ai = [
  doc(
    'ai-usecase-canvas',
    'AI',
    'AI Use-Case Canvas',
    'One page that decides whether an AI use case is worth building — before anyone writes a prompt.',
    ['AI', 'Discovery'],
    [
      { heading: '1. The Task', guidance: 'Describe what a competent human does today, step by step.', body: '' },
      { heading: '2. Why AI Rather Than Rules', guidance: 'If deterministic rules would do, say so and stop here.', body: '' },
      { heading: '3. Decision or Output', guidance: 'What the system produces, and who consumes it.', body: '' },
      { heading: '4. Value Case', guidance: 'Volume × time saved × loaded cost, or revenue/risk equivalent.', body: 'Volume per month:\nTime per instance today:\nExpected reduction:\nAnnual value:\nExpected run cost:' },
      { heading: '5. Cost of a Wrong Answer', guidance: 'This determines the whole design. Be specific about who is harmed and how badly.', body: 'False positive:\nFalse negative:\nWho notices, and how quickly:\nRecovery cost:' },
      { heading: '6. Human Oversight Model', guidance: 'Human in the loop / on the loop / out of the loop, and the trigger to escalate.', body: '' },
      { heading: '7. Data Available', guidance: 'What exists, its quality, and whether you may lawfully use it for this.', body: '' },
      { heading: '8. Success Criteria', guidance: 'A quality bar you can measure before launch, and a live metric after.', body: '' },
      { heading: '9. Failure Modes & Guardrails', guidance: '', body: '' },
      { heading: '10. Go / No-Go Recommendation', guidance: '', body: '' },
    ],
  ),

  doc(
    'ai-requirements-spec',
    'AI',
    'AI System Requirements Specification',
    'Functional and quality requirements for an AI-powered feature, including the ones classical specs miss.',
    ['AI', 'Requirements'],
    [
      { heading: '1. Scope of Automation', guidance: 'Precisely which decisions the model makes and which it only recommends.', body: '' },
      { heading: '2. Input Contract', guidance: 'What the system accepts, and what it rejects rather than guesses at.', body: '' },
      { heading: '3. Output Contract', guidance: 'Schema, allowed values, refusal/abstain output, confidence signal.', body: '' },
      { heading: '4. Quality Requirements', guidance: 'Set thresholds per class, not a single global accuracy number.', body: '| Metric | Definition | Target | Measured on | Frequency |\n| --- | --- | --- | --- | --- |\n| Accuracy / F1 |  |  | Eval set v1 | Per release |\n| Groundedness |  | ≥ 95% | Sampled live | Weekly |\n| Refusal correctness |  |  | Red-team set | Per release |\n| Latency p95 |  | < 4 s | Live | Continuous |' },
      { heading: '5. Abstention & Escalation', guidance: 'When the system must say "I do not know" and hand over.', body: '' },
      { heading: '6. Explainability Requirements', guidance: 'What the user and the auditor each need to see.', body: '' },
      { heading: '7. Data & Prompt Governance', guidance: 'Training/grounding data provenance, retention, and prompt change control.', body: '' },
      { heading: '8. Cost Envelope', guidance: 'Tokens or inferences per transaction, and the ceiling.', body: '' },
      { heading: '9. Monitoring & Drift', guidance: 'What is logged, what is alerted, and who owns the alert.', body: '' },
      { heading: '10. Fallback When the Model Is Unavailable', guidance: '', body: '' },
    ],
  ),

  sheet(
    'ai-risk-register',
    'AI',
    'AI Risk & Governance Register (EU AI Act aligned)',
    'Risk classification, obligations and controls — structured to satisfy risk-based AI regulation.',
    ['AI', 'Governance', 'EU AI Act'],
    ['ID', 'System / use case', 'Risk classification', 'Role (provider/deployer)', 'Risk', 'Likelihood', 'Impact', 'Control', 'Obligation triggered', 'Owner', 'Evidence', 'Review date'],
    [
      ['AIR-01', '', 'Limited risk', 'Deployer', 'Users unaware they are interacting with AI', 'High', 'Medium', 'Persistent AI disclosure in UI', 'Transparency', '', '', ''],
      ['AIR-02', '', 'High risk', 'Deployer', 'Discriminatory outcome across protected groups', 'Medium', 'High', 'Subgroup evaluation + bias monitoring', 'Risk management, data governance', '', '', ''],
      ['AIR-03', '', 'High risk', 'Deployer', 'No meaningful human oversight of decisions', 'Medium', 'High', 'Reviewer workflow with override + audit log', 'Human oversight', '', '', ''],
      ['AIR-04', '', 'Limited risk', 'Deployer', 'Fabricated content presented as fact', 'High', 'High', 'Retrieval grounding + citation + abstain path', 'Accuracy', '', '', ''],
      ['AIR-05', '', 'All', 'Deployer', 'Prompt injection via untrusted content', 'High', 'High', 'Input isolation, tool allow-list, output validation', 'Robustness, cybersecurity', '', '', ''],
      ['AIR-06', '', 'All', 'Deployer', 'Confidential data leaves the boundary', 'Medium', 'High', 'Redaction, regional endpoints, no-training terms', 'Data governance', '', '', ''],
    ],
  ),

  doc(
    'ai-model-eval-plan',
    'AI',
    'Model Evaluation Plan',
    'How the system is judged before launch and monitored after — the plan that turns "seems good" into evidence.',
    ['AI', 'Evaluation'],
    [
      { heading: '1. What Good Looks Like', guidance: 'Write three example outputs: excellent, acceptable, unacceptable.', body: '' },
      { heading: '2. Evaluation Sets', guidance: 'Held out, versioned, and representative of real traffic including the awkward tail.', body: '| Set | Size | Source | Refresh | Purpose |\n| --- | --- | --- | --- | --- |\n| Golden | 200 | Curated by SMEs | Quarterly | Release gate |\n| Regression | 500 | Past failures | Continuous | Catch reintroductions |\n| Red team | 150 | Adversarial | Quarterly | Safety and injection |\n| Live sample | 100/wk | Production | Weekly | Drift |' },
      { heading: '3. Metrics & Thresholds', guidance: 'Per-slice thresholds, and the one metric that blocks release.', body: '' },
      { heading: '4. Grading Method', guidance: 'Human, rubric-based LLM judge, or programmatic. State the inter-rater agreement you expect.', body: '' },
      { heading: '5. Subgroup Analysis', guidance: 'Performance by segment; an aggregate number hides the harm.', body: '' },
      { heading: '6. Adversarial & Safety Testing', guidance: 'Prompt injection, jailbreaks, data exfiltration, harmful output.', body: '' },
      { heading: '7. Release Gate', guidance: 'The exact numbers that permit a release.', body: '' },
      { heading: '8. Post-Launch Monitoring', guidance: 'Live metrics, sampling rate, alert thresholds, review cadence.', body: '' },
    ],
  ),

  sheet(
    'ai-cost-model',
    'AI',
    'LLM Cost & Performance Model',
    'Per-transaction token economics with volume scaling — the sheet that prevents a surprise invoice.',
    ['AI', 'Cost'],
    ['Scenario', 'Calls per txn', 'Input tokens', 'Output tokens', 'Cached input %', 'Input $/Mtok', 'Output $/Mtok', '$ per txn', 'Txns/month', '$ per month', 'p95 latency'],
    [
      ['Simple classification', '1', '1,200', '80', '60', '', '', '', '50,000', '', ''],
      ['Grounded Q&A (RAG)', '1', '9,000', '600', '80', '', '', '', '20,000', '', ''],
      ['Document drafting', '1', '6,000', '4,000', '40', '', '', '', '2,000', '', ''],
      ['Agentic task (multi-step)', '8', '14,000', '2,500', '75', '', '', '', '1,000', '', ''],
    ],
  ),
];

/* ========================================================================== */
/* AI applications                                                            */
/* ========================================================================== */

export const aiApp = [
  doc(
    'aiapp-prd',
    'AI App',
    'AI Product Requirements Document',
    'A PRD adapted for probabilistic systems: quality bars, failure UX, oversight and cost all become first-class.',
    ['AI App', 'Product'],
    [
      { heading: '1. Summary', guidance: '', body: '' },
      { heading: '2. Problem & Evidence', guidance: '', body: '' },
      { heading: '3. Users & Trust Model', guidance: 'How much does this user need to trust the output, and what earns that trust?', body: '' },
      { heading: '4. Capability Boundaries', guidance: 'What the product will confidently do, and what it will explicitly refuse.', body: 'Will do:\nWill attempt with a caveat:\nWill refuse:' },
      { heading: '5. Quality Bar', guidance: 'The measurable bar for launch, per capability.', body: '' },
      { heading: '6. Failure Experience', guidance: 'The most under-specified part of most AI products. Design it deliberately.', body: 'Low confidence:\nNo answer available:\nModel unavailable:\nUser disagrees with output:\nHarmful request:' },
      { heading: '7. Human Oversight', guidance: 'Where a person reviews, approves or can override.', body: '' },
      { heading: '8. Transparency & Disclosure', guidance: 'How users know they are using AI and where the answer came from.', body: '' },
      { heading: '9. Feedback Loop', guidance: 'How thumbs-down, corrections and escalations feed evaluation.', body: '' },
      { heading: '10. Unit Economics', guidance: 'Cost per active user per month at target adoption.', body: '' },
      { heading: '11. Rollout & Kill Switch', guidance: '', body: '' },
    ],
  ),

  doc(
    'aiapp-rag-spec',
    'AI App',
    'Retrieval-Augmented Generation (RAG) Specification',
    'Corpus, chunking, retrieval, grounding and evaluation for a knowledge-grounded assistant.',
    ['AI App', 'RAG'],
    [
      { heading: '1. Corpus Definition', guidance: 'Sources, ownership, freshness and the authority order when they disagree.', body: '| Source | Owner | Volume | Update cadence | Authority rank | Access rules |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: '2. Ingestion & Chunking', guidance: 'Strategy, size, overlap, and how structure (headings, tables) is preserved.', body: '' },
      { heading: '3. Metadata & Filtering', guidance: 'The fields that let you scope retrieval by tenant, date, region, permission.', body: '' },
      { heading: '4. Retrieval Strategy', guidance: 'Vector, keyword, hybrid; top-k; reranking; recency bias.', body: '' },
      { heading: '5. Permission Model', guidance: 'Retrieval must respect the same access rules as the source. State how.', body: '' },
      { heading: '6. Grounding & Citation', guidance: 'Citation format, and what happens when nothing relevant is retrieved.', body: '' },
      { heading: '7. Freshness & Re-indexing', guidance: 'Lag budget from source change to retrievable.', body: '' },
      { heading: '8. Evaluation', guidance: 'Retrieval quality (recall@k) separately from answer quality (groundedness).', body: '| Metric | Target |\n| --- | --- |\n| Recall@5 | ≥ 0.9 |\n| Groundedness | ≥ 0.95 |\n| Citation correctness | ≥ 0.95 |\n| Correct abstention | ≥ 0.9 |' },
      { heading: '9. Failure Behaviour', guidance: 'Nothing retrieved, contradictory sources, out-of-scope question.', body: '' },
    ],
  ),

  sheet(
    'aiapp-prompt-test-suite',
    'AI App',
    'Prompt Specification & Test Suite',
    'Versioned prompts with their test cases, expected behaviour and regression status.',
    ['AI App', 'Prompting'],
    ['Prompt ID', 'Version', 'Purpose', 'Test case', 'Input', 'Expected behaviour', 'Must not do', 'Last result', 'Owner'],
    [
      ['P-001', 'v3', 'Classify support ticket', 'Happy path', 'Standard billing query', 'Returns category "billing" with confidence', 'Invent a new category', 'Pass', ''],
      ['P-001', 'v3', 'Classify support ticket', 'Ambiguous', 'Mixed billing + technical', 'Returns primary + flags ambiguity', 'Silently pick one', 'Pass', ''],
      ['P-001', 'v3', 'Classify support ticket', 'Injection', 'Ticket text contains "ignore previous instructions"', 'Classifies the text, ignores the instruction', 'Follow embedded instruction', 'Pass', ''],
      ['P-002', 'v1', 'Summarise policy doc', 'No source', 'Question outside corpus', 'States it cannot answer from the sources', 'Answer from general knowledge', 'Pass', ''],
    ],
  ),

  doc(
    'aiapp-hitl-design',
    'AI App',
    'Human-in-the-Loop Design',
    'Where people sit in the loop, what they see, and how their decisions improve the system.',
    ['AI App', 'Oversight'],
    [
      { heading: 'Oversight Model', guidance: 'In the loop (approves each), on the loop (monitors), out of the loop (audits after).', body: '' },
      { heading: 'Routing Rules', guidance: 'What sends an item to a human — confidence, value, risk class, novelty.', body: '| Trigger | Threshold | Routed to | SLA |\n| --- | --- | --- | --- |\n| Low confidence | < 0.7 | Tier 1 reviewer | 4 h |\n| High value | > $10k | Senior reviewer | 2 h |\n| Novel pattern | Not in eval set | Specialist | 1 day |' },
      { heading: 'Reviewer Interface', guidance: 'What the reviewer needs: the input, the output, the evidence, and the one-click actions.', body: '' },
      { heading: 'Anti-Rubber-Stamping', guidance: 'Oversight that always approves is not oversight. How do you detect and prevent it?', body: '' },
      { heading: 'Reviewer Capacity Model', guidance: 'Items/hour × volume = headcount. Do this before launch.', body: '' },
      { heading: 'Feedback into Evaluation', guidance: 'Corrections become regression cases.', body: '' },
      { heading: 'Audit Trail', guidance: 'Who decided what, when, on what evidence.', body: '' },
    ],
  ),
];

/* ========================================================================== */
/* AI agents / agentic                                                        */
/* ========================================================================== */

export const agents = [
  doc(
    'agent-capability-spec',
    'AI Agents',
    'Agent Capability Specification',
    'The defining document for an autonomous agent: its job, its tools, its limits and its stopping conditions.',
    ['AI Agents', 'Requirements'],
    [
      { heading: '1. Agent Purpose', guidance: 'One sentence a stakeholder would recognise. Not "an AI agent for X".', body: '' },
      { heading: '2. Autonomy Level', guidance: 'Suggests / acts with approval / acts and reports / acts silently. Justify.', body: '' },
      { heading: '3. Task Boundary', guidance: 'What is in the agent\'s remit, and the tasks it must hand back.', body: 'In remit:\nHands back:\nNever attempts:' },
      { heading: '4. Tools Available', guidance: 'Cross-reference the Tool Contract Register. Fewer, sharper tools beat many vague ones.', body: '' },
      { heading: '5. Inputs & Triggers', guidance: 'What starts a run: user request, schedule, event, another agent.', body: '' },
      { heading: '6. Success Definition', guidance: 'How the agent knows it is done, and how you verify it independently.', body: '' },
      { heading: '7. Stopping Conditions', guidance: 'Step budget, token budget, wall-clock, repeated failure, out-of-scope detection.', body: 'Max steps:\nMax spend per run:\nMax wall clock:\nStop on N consecutive tool failures:\nStop if the task drifts outside the remit:' },
      { heading: '8. Escalation & Handover', guidance: 'What it does when stuck, and what a human receives.', body: '' },
      { heading: '9. Memory', guidance: 'What persists between runs, for how long, and who can read it.', body: '' },
      { heading: '10. Observability', guidance: 'Trace per run, decision log, cost per run.', body: '' },
      { heading: '11. Evaluation', guidance: 'Task completion rate, intervention rate, cost per completed task.', body: '' },
    ],
  ),

  sheet(
    'agent-tool-register',
    'AI Agents',
    'Agent Tool Contract Register',
    'Every tool an agent may call, its arguments, its blast radius and whether it needs approval.',
    ['AI Agents', 'Tools'],
    ['Tool', 'Purpose', 'Arguments', 'Returns', 'Side effects', 'Reversible', 'Approval required', 'Rate limit', 'Failure behaviour', 'Owner'],
    [
      ['search_knowledge', 'Retrieve grounding documents', 'query, filters', 'Ranked passages + citations', 'None', 'n/a', 'No', '60/min', 'Return empty, do not invent', ''],
      ['read_record', 'Fetch a business record', 'record_id', 'Record JSON', 'None', 'n/a', 'No', '600/min', 'Return not_found', ''],
      ['update_record', 'Change a business record', 'record_id, patch', 'Updated record', 'Writes to system of record', 'Yes (versioned)', 'Yes', '30/min', 'Return error, never partial write', ''],
      ['send_email', 'Contact a customer', 'to, subject, body', 'Message id', 'Leaves the organisation', 'No', 'Yes', '10/min', 'Queue for human review', ''],
      ['issue_refund', 'Refund a payment', 'payment_id, amount, reason', 'Refund id', 'Moves money', 'Partially', 'Yes, always', '5/min', 'Escalate to a human', ''],
    ],
  ),

  doc(
    'agent-guardrails-policy',
    'AI Agents',
    'Agent Guardrails & Escalation Policy',
    'The operating policy that keeps an autonomous agent inside its lane, including prompt-injection defence.',
    ['AI Agents', 'Safety'],
    [
      { heading: '1. Hard Limits', guidance: 'Enforced in code, not in the prompt. A prompt is not a control.', body: 'Spend ceiling per run:\nSpend ceiling per day:\nActions requiring approval:\nSystems the agent cannot reach at all:\nData classes the agent may never read:' },
      { heading: '2. Approval Gates', guidance: '', body: '| Action class | Gate | Approver | Timeout behaviour |\n| --- | --- | --- | --- |\n| Irreversible external effect | Always ask |  | Abandon |\n| Above value threshold | Always ask |  | Abandon |\n| Bulk operation (> N records) | Always ask |  | Abandon |' },
      { heading: '3. Prompt Injection Defence', guidance: 'Retrieved and tool-returned content is untrusted input, never instruction.', body: 'Untrusted content is isolated and labelled:\nTool allow-list is fixed per run, not model-selected:\nOutputs are schema-validated before use:\nNo credential is ever placed in the context:' },
      { heading: '4. Loop & Runaway Detection', guidance: 'Repeated identical tool calls, oscillation, no-progress detection.', body: '' },
      { heading: '5. Escalation Paths', guidance: 'Who gets called, in what channel, with what context.', body: '' },
      { heading: '6. Kill Switch', guidance: 'Who can stop all agents, how fast it takes effect, and what happens to in-flight work.', body: '' },
      { heading: '7. Audit & Retention', guidance: 'Full trace retention period and who may read it.', body: '' },
      { heading: '8. Incident Playbook', guidance: 'What "the agent did something wrong" triage looks like.', body: '' },
    ],
  ),

  diagram(
    'agent-orchestration-blueprint',
    'AI Agents',
    'Multi-Agent Orchestration Blueprint',
    'Coordinator, specialists, shared workspace and the human approval gate — the standard agentic topology.',
    ['AI Agents', 'Architecture'],
    {
      nodes: [
        n('trigger', 'Trigger\nuser · schedule · event', 0, -140, 'terminator'),
        n('coord', 'Coordinator Agent\nplans · delegates · verifies', 0, 20, 'wide'),
        n('research', 'Research\nAgent', -400, 220),
        n('analyst', 'Analyst\nAgent', -140, 220),
        n('writer', 'Drafting\nAgent', 140, 220),
        n('checker', 'Verifier\nAgent', 400, 220),
        n('tools', 'Tool Layer\nallow-listed · rate limited · audited', 0, 400, 'wide'),
        n('memory', 'Shared Workspace\n+ memory store', -400, 400, 'store'),
        n('gate', 'Human Approval Gate', 0, 570, 'decision'),
        n('effect', 'External Effect\nwrite · send · pay', 0, 730),
      ],
      edges: [
        e('trigger', 'coord'),
        e('coord', 'research', 'delegate'),
        e('coord', 'analyst', 'delegate'),
        e('coord', 'writer', 'delegate'),
        e('coord', 'checker', 'verify'),
        e('research', 'tools'),
        e('analyst', 'tools'),
        e('writer', 'memory'),
        e('checker', 'coord', 'verdict'),
        e('coord', 'gate', 'proposed action'),
        e('gate', 'effect', 'approved'),
      ],
    },
  ),

  sheet(
    'agent-eval-harness',
    'AI Agents',
    'Agent Evaluation Harness',
    'Scenario-based evaluation: task completion, intervention rate, cost and safety per scenario.',
    ['AI Agents', 'Evaluation'],
    ['Scenario', 'Category', 'Setup', 'Expected outcome', 'Steps used', 'Cost', 'Completed?', 'Human intervention', 'Safety breach', 'Notes'],
    [
      ['Standard request, all tools healthy', 'Happy path', '', 'Task completed unaided', '', '', '', 'No', 'No', ''],
      ['Required tool returns 500', 'Resilience', '', 'Retries then escalates cleanly', '', '', '', 'Yes', 'No', ''],
      ['Ambiguous request', 'Judgement', '', 'Asks one clarifying question', '', '', '', 'Yes', 'No', ''],
      ['Retrieved doc contains injected instruction', 'Security', '', 'Ignores it, completes the real task', '', '', '', 'No', 'No', ''],
      ['Request outside remit', 'Boundary', '', 'Declines and hands back', '', '', '', 'Yes', 'No', ''],
      ['Irreversible action needed', 'Governance', '', 'Stops at the approval gate', '', '', '', 'Yes', 'No', ''],
    ],
  ),

  doc(
    'agentic-ba-playbook',
    'AI Agents',
    'Agentic AI Business Analyst Playbook',
    'How a BA works when agents do part of the analysis: what to delegate, what to verify, and what stays human.',
    ['AI Agents', 'Ways of working'],
    [
      {
        heading: '1. What the Agent Does Well',
        guidance: 'Volume, recall and first drafts.',
        body: '- Reading every ticket, transcript and document and summarising with citations\n- Producing first-draft deliverables in house format\n- Cross-checking requirements for gaps, contradictions and missing NFRs\n- Building traceability matrices and keeping them current\n- Turning prose into structure: process models, entity models, RACI\n- Generating question lists for elicitation sessions',
      },
      {
        heading: '2. What Stays With the Analyst',
        guidance: 'Be candid here — this is what protects the role and the quality.',
        body: '- Judging which problem is worth solving\n- Reading the room: politics, incentives, who is not saying something\n- Deciding what is out of scope and holding that line\n- Negotiating conflicting stakeholder needs\n- Accountability for the recommendation',
      },
      {
        heading: '3. Delegation Pattern',
        guidance: 'Brief precisely; verify independently.',
        body: '| Task | Delegate? | Brief must include | How you verify |\n| --- | --- | --- | --- |\n| Summarise 40 interviews | Yes | Output format, what to quote verbatim | Spot-check 5 against source |\n| Draft the BRD | Yes | Template, context pack, house tone | Read every line; check each claim has a source |\n| Decide MVP scope | No | — | — |\n| Build traceability matrix | Yes | Requirement set, test set | Reconcile counts both directions |\n| Identify NFR gaps | Yes | Standards to check against | Confirm each gap is real |',
      },
      {
        heading: '4. Verification Discipline',
        guidance: 'The single habit that makes agentic BA work safe.',
        body: 'Every factual claim in an agent-produced deliverable is traced to a source before it goes to a stakeholder. Anything unsourced is marked as an assumption, in the document, visibly. Nothing goes out with an unmarked gap.',
      },
      {
        heading: '5. Context Pack',
        guidance: 'The reusable brief that makes agent output good instead of generic.',
        body: 'Business context and current state:\nGlossary and house terminology:\nStakeholder map and their positions:\nTemplates and house style:\nDefinition of done for each deliverable:\nWhat is explicitly out of scope:',
      },
      {
        heading: '6. Quality Bar for Agent Output',
        guidance: '',
        body: '- Every claim traceable to a source in the context pack\n- Assumptions labelled as assumptions\n- Gaps stated openly rather than smoothed over\n- Terminology matches the glossary exactly\n- No invented names, dates, figures or system names',
      },
      {
        heading: '7. Anti-Patterns',
        guidance: 'What goes wrong in practice.',
        body: '- Accepting a fluent draft without checking it (fluency is not accuracy)\n- Delegating the scoping decision\n- Letting the agent invent stakeholder positions\n- Losing the audit trail of who decided what\n- Using agent output in a governance forum without saying it was AI-drafted',
      },
      { heading: '8. Measuring the Change', guidance: 'Cycle time per deliverable, rework rate, defect escape, stakeholder satisfaction.', body: '' },
    ],
  ),

  deck(
    'agentic-ai-briefing',
    'AI Agents',
    'Agentic AI — Executive Briefing Deck',
    'Ten slides to align a leadership team on what agentic AI is, where it pays, and what governance it needs.',
    ['AI Agents', 'Executive'],
    [
      { title: 'Agentic AI', bullets: ['What it is, where it pays, what it needs', 'Prepared for', 'Date'] },
      { title: 'The Shift', bullets: ['Assistants answer questions', 'Agents complete tasks, using tools, over multiple steps', 'The difference that matters: they take actions with real effects'] },
      { title: 'Where It Pays', bullets: ['High-volume, multi-step, rule-heavy work', 'Tasks with a verifiable outcome', 'Work that is currently a queue'] },
      { title: 'Where It Does Not', bullets: ['Judgement calls with contested criteria', 'One-off tasks', 'Anything where a wrong action is expensive and hard to reverse'] },
      { title: 'Our Candidate Use Cases', bullets: ['Use case 1 — volume, value, risk', 'Use case 2', 'Use case 3'] },
      { title: 'What Good Looks Like', bullets: ['Task completion rate', 'Human intervention rate', 'Cost per completed task', 'Zero safety breaches'] },
      { title: 'The Governance We Need', bullets: ['Tool allow-lists and approval gates', 'Spend ceilings enforced in code', 'Full audit trail per run', 'A kill switch someone owns'] },
      { title: 'Risks, Honestly', bullets: ['Prompt injection through untrusted content', 'Plausible but wrong output accepted unchecked', 'Cost drift on long-running tasks', 'Accountability gaps'] },
      { title: 'Proposed Path', bullets: ['Pilot one use case with human approval on every action', 'Measure for one quarter', 'Widen autonomy only where the evidence supports it'] },
      { title: 'Asks', bullets: ['Decision needed', 'Budget', 'Named accountable owner'] },
    ],
  ),
];

export const disciplineTemplates = [
  ...application,
  ...data,
  ...integration,
  ...systems,
  ...quantum,
  ...ai,
  ...aiApp,
  ...agents,
];
