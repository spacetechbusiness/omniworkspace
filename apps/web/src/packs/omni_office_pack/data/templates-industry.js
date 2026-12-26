// From andrometocsglobal/ootwbizproductai (server/src/data/templates-industry.js, commit 43a8d14), the out-of-the-world
// business product templates, unchanged. Loaded on demand by the Templates app.

/**
 * Industry and regional template families.
 *
 * Industry packs carry the deliverables a BA or product manager actually needs
 * in that sector. Regional packs carry the regulatory landscape by continent and
 * major jurisdiction, because the same product needs different evidence in
 * different markets.
 *
 * A note on the regional material: it names the regimes a BA must plan around
 * and states what each one drives in the solution. It is a scoping aid for
 * analysis, not legal advice, and each row should be confirmed with counsel for
 * the market in question — regulations change.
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
/* Insurance                                                                  */
/* ========================================================================== */

export const insurance = [
  doc(
    'ins-product-requirements',
    'Insurance',
    'Insurance Product Requirements',
    'Cover, rating, eligibility, distribution and servicing for a new or amended insurance product.',
    ['Insurance', 'Product'],
    [
      { heading: '1. Product Summary', guidance: 'Line of business, target segment, distribution channels, markets.', body: '' },
      { heading: '2. Cover & Benefits', guidance: 'What is insured, to what limit, and what is excluded.', body: '| Benefit | Limit | Excess / deductible | Waiting period | Exclusions |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '3. Eligibility & Underwriting Rules', guidance: 'Accept, refer, decline — with the data each decision needs.', body: '| Rule | Condition | Outcome | Data required | Override allowed |\n| --- | --- | --- | --- | --- |\n|  |  | Accept / Refer / Decline |  |  |' },
      { heading: '4. Rating Factors', guidance: 'Every factor needs a lawful basis and a fairness check.', body: '| Factor | Source | Type | Fairness reviewed | Notes |\n| --- | --- | --- | --- | --- |\n|  |  | Continuous / Banded |  |  |' },
      { heading: '5. Policy Lifecycle', guidance: 'Quote, bind, mid-term adjustment, renewal, lapse, cancellation, reinstatement.', body: '' },
      { heading: '6. Claims Handling', guidance: 'Notification routes, triage, settlement authority, fraud referral.', body: '' },
      { heading: '7. Documentation', guidance: 'Policy schedule, wording, product summary, and their versioning.', body: '' },
      { heading: '8. Regulatory & Conduct Requirements', guidance: 'Product governance, target market, fair value, disclosure. Cross-reference the regional matrix.', body: '' },
      { heading: '9. Reinsurance & Risk Appetite', guidance: '', body: '' },
      { heading: '10. Reporting', guidance: 'Regulatory returns, management information, actuarial feeds.', body: '' },
    ],
  ),

  diagram(
    'ins-claims-process',
    'Insurance',
    'Claims Process Model (FNOL to Settlement)',
    'End-to-end claims flow with triage, fraud referral, assessment and settlement.',
    ['Insurance', 'Process'],
    {
      nodes: [
        n('fnol', 'FNOL received\nphone · app · portal · broker', 0, 0, 'terminator'),
        n('validate', 'Validate policy\n& cover in force', 0, 140),
        n('covered', 'Covered?', 0, 280, 'decision'),
        n('decline', 'Decline\n+ explain + appeal route', 340, 420),
        n('triage', 'Triage & segment\nvalue · complexity · risk', -220, 420),
        n('fraud', 'Fraud\nindicators?', -220, 570, 'decision'),
        n('siu', 'Refer to SIU', -560, 700),
        n('fast', 'Fast-track\nsettlement', -60, 700),
        n('assess', 'Assessment\nadjuster · survey · estimate', -380, 700),
        n('reserve', 'Set reserve', -220, 850, 'store'),
        n('settle', 'Settle\npayment · repair · replacement', -220, 990),
        n('recover', 'Recovery\nsubrogation · salvage', 120, 990),
        n('close', 'Close & learn', -220, 1130, 'terminator'),
      ],
      edges: [
        e('fnol', 'validate'),
        e('validate', 'covered'),
        e('covered', 'triage', 'Yes'),
        e('covered', 'decline', 'No'),
        e('triage', 'fraud'),
        e('fraud', 'siu', 'Yes'),
        e('fraud', 'assess', 'No · complex'),
        e('fraud', 'fast', 'No · simple'),
        e('assess', 'reserve'),
        e('fast', 'reserve'),
        e('reserve', 'settle'),
        e('settle', 'recover'),
        e('settle', 'close'),
      ],
    },
  ),

  sheet(
    'ins-underwriting-rules',
    'Insurance',
    'Underwriting Rules Catalogue',
    'Machine-readable underwriting rules with referral routing and audit fields.',
    ['Insurance', 'Underwriting'],
    ['Rule ID', 'Applies to', 'Condition', 'Outcome', 'Loading / discount', 'Referral team', 'Authority limit', 'Regulatory basis', 'Effective from', 'Owner'],
    [
      ['UW-001', 'Motor', 'Driver age < 21', 'Refer', '+', 'Young driver desk', '', 'Fair value assessment', '', ''],
      ['UW-002', 'Motor', 'Claims in last 3 years > 2', 'Decline', '', '', '', '', '', ''],
      ['UW-003', 'Property', 'Flood zone rating high', 'Refer', '+', 'Property risk', '', '', '', ''],
      ['UW-004', 'Health', 'Declared pre-existing condition', 'Refer', 'Exclusion', 'Medical UW', '', '', '', ''],
      ['UW-005', 'All', 'Sanctions list match', 'Decline', '', 'Financial crime', '', 'Sanctions compliance', '', ''],
    ],
  ),

  doc(
    'ins-pas-migration',
    'Insurance',
    'Policy Administration System Migration',
    'The specific hazards of moving a live book: in-force policies, mid-term changes and open claims.',
    ['Insurance', 'Migration'],
    [
      { heading: 'Book Composition', guidance: 'Know exactly what you are moving before you commit to a date.', body: '| Product | In-force policies | Open claims | Avg. remaining term | Complexity |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: 'Migration Approach', guidance: 'Big bang, renewal-by-renewal, or product by product. Renewal-based avoids re-rating disputes but runs two systems for a year.', body: '' },
      { heading: 'Premium Reconciliation', guidance: 'The item that stops a migration. Any re-rated policy is a customer conversation.', body: 'Tolerance for premium difference:\nHandling of policies outside tolerance:\nCustomer communication for any change:' },
      { heading: 'Open Claims Handling', guidance: 'Migrate, run off in the legacy system, or dual-key. Each has a cost.', body: '' },
      { heading: 'Document & Wording Continuity', guidance: 'The wording in force at inception governs the claim. Preserve it.', body: '' },
      { heading: 'Regulatory Reporting Continuity', guidance: 'Returns must remain complete across the cutover.', body: '' },
      { heading: 'Broker & Partner Impact', guidance: 'Portal changes, commission continuity, data feeds.', body: '' },
      { heading: 'Parallel Run & Exit Criteria', guidance: '', body: '' },
    ],
  ),
];

/* ========================================================================== */
/* BFSI — banking, financial services, insurance-adjacent                     */
/* ========================================================================== */

export const bfsi = [
  doc(
    'bfsi-core-banking-requirements',
    'BFSI',
    'Core Banking Requirements',
    'Accounts, ledger, product engine, limits and the controls a bank cannot ship without.',
    ['BFSI', 'Banking'],
    [
      { heading: '1. Account Types & Product Engine', guidance: 'Parameterised products rather than hard-coded ones.', body: '| Product | Currency | Interest basis | Fee schedule | Limits | Statement cycle |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: '2. Ledger & Accounting', guidance: 'Double entry, value dating, back-dated postings, period close.', body: '' },
      { heading: '3. Transaction Processing', guidance: 'Authorisation, holds, settlement, reversal, idempotency.', body: '' },
      { heading: '4. Limits & Controls', guidance: 'Per transaction, per day, per channel, per customer risk band.', body: '' },
      { heading: '5. Interest & Fee Calculation', guidance: 'Accrual basis, rounding rules, day-count conventions. Rounding disputes are expensive.', body: '' },
      { heading: '6. Customer Onboarding', guidance: 'Cross-reference the KYC/AML requirements.', body: '' },
      { heading: '7. Statements & Notifications', guidance: '' , body: '' },
      { heading: '8. Regulatory Reporting Feeds', guidance: 'What the core must emit and when.', body: '' },
      { heading: '9. Audit & Immutability', guidance: 'What can never be altered, only reversed.', body: '' },
      { heading: '10. Resilience Requirements', guidance: 'Operational resilience expectations are now explicit in most regimes — impact tolerances per important business service.', body: '' },
    ],
  ),

  sheet(
    'bfsi-kyc-aml-requirements',
    'BFSI',
    'KYC / AML Requirements Matrix',
    'Customer due diligence by risk tier, with the data, checks and retention each tier demands.',
    ['BFSI', 'Financial Crime'],
    ['Requirement', 'Standard tier', 'Enhanced tier', 'Simplified tier', 'Data required', 'Check performed', 'Refresh cycle', 'Retention'],
    [
      ['Identity verification', 'Documentary + electronic', 'Documentary + electronic + source', 'Electronic only', 'Name, DOB, address, ID number', 'ID document + database', 'On trigger', '5 yrs post-relationship'],
      ['Address verification', 'One source', 'Two independent sources', 'One source', 'Proof of address', 'Utility / bank / registry', 'On change', '5 yrs'],
      ['Beneficial ownership', '> 25% holders', 'All holders + control chain', 'n/a', 'Ownership structure', 'Registry + declaration', 'Annual', '5 yrs'],
      ['PEP screening', 'At onboarding', 'At onboarding + ongoing', 'At onboarding', 'Name, DOB, nationality', 'Screening provider', 'Daily rescreen', '5 yrs'],
      ['Sanctions screening', 'Daily', 'Real time', 'Daily', 'Name, DOB, nationality', 'Screening provider', 'Continuous', '5 yrs'],
      ['Source of funds', 'Declared', 'Evidenced', 'Not required', 'Declaration + evidence', 'Manual review', 'On trigger', '5 yrs'],
      ['Transaction monitoring', 'Rules-based', 'Rules + behavioural', 'Rules-based', 'Transaction history', 'Monitoring engine', 'Continuous', '5 yrs'],
    ],
  ),

  doc(
    'bfsi-payments-integration',
    'BFSI',
    'Payment Scheme Integration Specification',
    'Scheme rules, message formats, settlement and exception handling for a payment rail.',
    ['BFSI', 'Payments'],
    [
      { heading: '1. Scheme & Rails in Scope', guidance: 'Card, instant credit transfer, batch ACH-equivalent, RTGS, open banking. Name them for each market.', body: '' },
      { heading: '2. Message Formats', guidance: 'ISO 20022 message types, scheme-specific extensions, and version.', body: '| Flow | Message | Direction | Mandatory fields | Notes |\n| --- | --- | --- | --- | --- |\n| Payment initiation | pain.001 | Out |  |  |\n| Status report | pain.002 | In |  |  |\n| Interbank transfer | pacs.008 | Out |  |  |\n| Return | pacs.004 | In |  |  |\n| Statement | camt.053 | In |  |  |' },
      { heading: '3. Settlement Model', guidance: 'Gross vs net, settlement windows, cut-off times, value dating.', body: '' },
      { heading: '4. Exception Handling', guidance: 'Rejects, returns, recalls, disputes, chargebacks — each with a timer and an owner.', body: '| Exception | Trigger | Time limit | Action | Owner |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '5. Reconciliation', guidance: 'Three-way: our ledger, the scheme, the bank account.', body: '' },
      { heading: '6. Fraud & Screening in the Payment Path', guidance: 'Including confirmation-of-payee style checks where the market requires them.', body: '' },
      { heading: '7. Availability & Cut-offs', guidance: 'Scheme availability windows are a hard constraint on your SLA.', body: '' },
      { heading: '8. Certification & Testing', guidance: 'Scheme certification steps and the test evidence they demand.', body: '' },
    ],
  ),

  doc(
    'bfsi-open-banking-spec',
    'BFSI',
    'Open Banking / Open Finance API Requirements',
    'Consent, authorisation, data sharing and payment initiation under an open-banking regime.',
    ['BFSI', 'Open Banking'],
    [
      { heading: '1. Regime & Standard', guidance: 'Name the market standard you implement and its version.', body: '' },
      { heading: '2. Consent Model', guidance: 'Scope, duration, granularity, renewal, revocation — from the customer\'s point of view.', body: '| Consent type | Scope | Max duration | Renewal | Revocation effect |\n| --- | --- | --- | --- | --- |\n| Account information |  |  |  |  |\n| Single payment |  | One-off | n/a | n/a |\n| Recurring payment |  |  |  |  |' },
      { heading: '3. Strong Customer Authentication', guidance: 'Factors, exemptions applied, and the audit trail for each exemption.', body: '' },
      { heading: '4. Data Scopes', guidance: 'Exactly which fields each scope exposes.', body: '' },
      { heading: '5. Third-Party Onboarding', guidance: 'Registration, certificate handling, revocation checks.', body: '' },
      { heading: '6. Performance & Availability Obligations', guidance: 'Most regimes publish minimum availability and response times, with public reporting.', body: '' },
      { heading: '7. Dispute & Liability Model', guidance: '' , body: '' },
      { heading: '8. Reporting Obligations', guidance: '', body: '' },
    ],
  ),

  sheet(
    'bfsi-risk-reporting',
    'BFSI',
    'Regulatory Reporting Requirements Register',
    'Each return: its regime, frequency, source data, owner and submission channel.',
    ['BFSI', 'Regulatory Reporting'],
    ['Return', 'Regime / regulator', 'Frequency', 'Deadline', 'Source systems', 'Preparer', 'Reviewer', 'Submission channel', 'Automation state'],
    [
      ['Capital adequacy', '', 'Quarterly', '', 'Core banking, risk engine', '', '', '', 'Partly automated'],
      ['Liquidity coverage', '', 'Monthly', '', 'Treasury, core banking', '', '', '', 'Manual'],
      ['Large exposures', '', 'Quarterly', '', 'Credit system', '', '', '', 'Manual'],
      ['Suspicious activity reports', '', 'Event driven', '', 'Monitoring engine', '', '', '', 'Automated'],
      ['Transaction reporting', '', 'Daily (T+1)', '', 'Trading system', '', '', '', 'Automated'],
      ['Operational resilience self-assessment', '', 'Annual', '', 'Service register', '', '', '', 'Manual'],
    ],
  ),
];

/* ========================================================================== */
/* HealthTech                                                                 */
/* ========================================================================== */

export const healthtech = [
  doc(
    'health-clinical-workflow',
    'HealthTech',
    'Clinical Workflow Specification',
    'A care pathway specified for build: actors, decision points, safety checks and documentation duties.',
    ['HealthTech', 'Clinical'],
    [
      { heading: '1. Pathway & Setting', guidance: 'Condition, care setting, and where this pathway starts and ends.', body: '' },
      { heading: '2. Clinical Actors', guidance: 'Roles, scope of practice, and who may do what in the system.', body: '| Role | Can view | Can order | Can prescribe | Can sign off |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '3. Workflow Steps', guidance: 'Each step with its clinical purpose and its data.', body: '| # | Step | Actor | Setting | Data captured | Decision support | Time target |\n| --- | --- | --- | --- | --- | --- | --- |\n| 1 |  |  |  |  |  |  |' },
      { heading: '4. Clinical Decision Support', guidance: 'Alerts, their evidence base, and their override behaviour. Alert fatigue is a patient-safety risk in itself.', body: '| Alert | Trigger | Severity | Overridable | Override reason required | Evidence source |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: '5. Safety Checks', guidance: 'Allergy, interaction, dose range, patient identification, site marking.', body: '' },
      { heading: '6. Documentation Requirements', guidance: 'What must be recorded, by whom, and within what time.', body: '' },
      { heading: '7. Escalation & Deterioration', guidance: 'Early warning scores and the escalation ladder.', body: '' },
      { heading: '8. Handover Points', guidance: 'Where care transfers and what must travel with the patient.', body: '' },
      { heading: '9. Clinical Safety Case', guidance: 'Hazards, controls and residual risk. Owned by a named clinical safety officer.', body: '' },
    ],
  ),

  doc(
    'health-fhir-interop',
    'HealthTech',
    'Health Interoperability Specification (HL7 FHIR)',
    'Resources, profiles, terminology and exchange patterns for clinical data sharing.',
    ['HealthTech', 'Interoperability', 'FHIR'],
    [
      { heading: '1. Exchange Use Cases', guidance: 'Who needs what data, when, and why.', body: '' },
      { heading: '2. FHIR Version & Profiles', guidance: 'Base version plus the national or programme implementation guide you conform to.', body: '' },
      { heading: '3. Resources in Scope', guidance: '', body: '| Resource | Profile | Direction | Cardinality | Must-support elements |\n| --- | --- | --- | --- | --- |\n| Patient |  | Both |  |  |\n| Encounter |  | Out |  |  |\n| Observation |  | Both |  |  |\n| Condition |  | Out |  |  |\n| MedicationRequest |  | Out |  |  |\n| DocumentReference |  | Both |  |  |' },
      { heading: '4. Terminology Bindings', guidance: 'Code systems and value sets per element, with the binding strength.', body: '| Element | Code system | Value set | Binding | Fallback |\n| --- | --- | --- | --- | --- |\n| Diagnosis | SNOMED CT |  | Required |  |\n| Lab result | LOINC |  | Required |  |\n| Medication |  |  | Extensible |  |' },
      { heading: '5. Patient Identity Matching', guidance: 'Identifier systems, matching rules, and what happens on a probable match.', body: '' },
      { heading: '6. Exchange Patterns', guidance: 'REST query, subscription, bulk export, document exchange.', body: '' },
      { heading: '7. Security & Consent', guidance: 'Authorisation model, scopes, consent enforcement, break-glass and its audit.', body: '' },
      { heading: '8. Provenance & Audit', guidance: 'Who recorded, who amended, and the full access log.', body: '' },
      { heading: '9. Conformance Testing', guidance: 'Validation suite and the certification the programme requires.', body: '' },
    ],
  ),

  doc(
    'health-device-software',
    'HealthTech',
    'Medical Device Software Requirements (IEC 62304 aligned)',
    'Safety classification, risk controls and traceability for software that is, or is in, a medical device.',
    ['HealthTech', 'Regulatory', 'IEC 62304'],
    [
      { heading: '1. Intended Use Statement', guidance: 'The single most consequential paragraph in the file. It determines classification.', body: '' },
      { heading: '2. Regulatory Classification', guidance: 'Device class per market, and the software safety class (A/B/C).', body: '| Market | Device class | Route | Software safety class | Notified body / regulator |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '3. Software Requirements', guidance: 'Each with a unique ID, traceable to intended use and to a verification.', body: 'SW-001 —' },
      { heading: '4. Software System Architecture', guidance: 'Including SOUP (software of unknown provenance) inventory.', body: '' },
      { heading: '5. Risk Management', guidance: 'ISO 14971 style: hazard, sequence of events, harm, controls, residual risk.', body: '| Hazard | Foreseeable sequence | Harm | Severity | Probability | Control | Residual | Verification |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |  |  |' },
      { heading: '6. Cybersecurity', guidance: 'Threat model, SBOM, patching commitment across the device lifetime.', body: '' },
      { heading: '7. Usability Engineering', guidance: 'IEC 62366: use-related hazards and formative/summative evaluation.', body: '' },
      { heading: '8. Verification & Validation', guidance: 'Traceability from requirement to test to evidence.', body: '' },
      { heading: '9. Post-Market Surveillance', guidance: 'Complaint handling, vigilance reporting, periodic safety update.', body: '' },
      { heading: '10. Change Control', guidance: 'What constitutes a significant change requiring re-approval.', body: '' },
    ],
  ),

  sheet(
    'health-privacy-matrix',
    'HealthTech',
    'Health Data Privacy & Residency Matrix',
    'Where patient data may live, who may see it, and under which regime — by market.',
    ['HealthTech', 'Privacy'],
    ['Market', 'Primary regime', 'Data may leave country?', 'Cloud region required', 'Consent basis', 'Breach notification window', 'Retention', 'Patient access right', 'Notes'],
    [
      ['European Union', 'GDPR + national health law', 'Within EEA / adequacy', 'EU region', 'Explicit / vital interest / public health', '72 h to authority', 'Per national law', 'Yes, 1 month', ''],
      ['United Kingdom', 'UK GDPR + DPA', 'With safeguards', 'UK or adequate', 'Explicit / vital interest', '72 h', 'Per NHS records schedule', 'Yes, 1 month', ''],
      ['United States', 'HIPAA (+ state laws)', 'Yes, with BAA', 'No mandate', 'Treatment/payment/operations', '60 days to individuals', '6 yrs (HIPAA docs)', 'Yes, 30 days', 'State laws may be stricter'],
      ['Canada', 'PIPEDA + provincial health acts', 'Some provinces restrict', 'Province-specific', 'Knowledge and consent', 'ASAP', 'Provincial', 'Yes', ''],
      ['Australia', 'Privacy Act + My Health Records', 'With consent', 'Australia for MHR', 'Consent', '30 days assessment', 'Per state', 'Yes', ''],
      ['India', 'DPDP Act + health guidelines', 'Permitted except restricted states', 'No general mandate', 'Consent', 'To board and users', 'Purpose-limited', 'Yes', ''],
      ['Brazil', 'LGPD', 'With safeguards', 'No mandate', 'Consent / health protection', 'Reasonable time', 'Purpose-limited', 'Yes', ''],
      ['UAE / Saudi Arabia', 'Federal / national health data law', 'Generally restricted', 'In-country', 'Consent', 'Per regulator', 'Per regulator', 'Yes', 'In-country hosting commonly required'],
      ['Japan', 'APPI + medical guidelines', 'With consent / adequacy', 'No general mandate', 'Consent', 'Prompt', 'Per guideline', 'Yes', ''],
      ['China', 'PIPL + human genetic resources rules', 'Restricted, security assessment', 'In-country', 'Separate consent', 'Prompt', 'Per rule', 'Yes', 'Health data is sensitive personal information'],
    ],
  ),

  diagram(
    'health-telehealth-blueprint',
    'HealthTech',
    'Telehealth Service Blueprint',
    'Patient-facing journey above the line, supporting systems and clinical staff below it.',
    ['HealthTech', 'Service Design'],
    {
      nodes: [
        n('p1', 'Patient\nrecognises need', -520, 0),
        n('p2', 'Books\nconsultation', -260, 0),
        n('p3', 'Completes\npre-assessment', 0, 0),
        n('p4', 'Joins video\nconsultation', 260, 0),
        n('p5', 'Receives plan\n& prescription', 520, 0),
        n('line', 'Line of visibility', 0, 130, 'wide'),
        n('s1', 'Triage rules\n& symptom checker', -260, 260),
        n('s2', 'Identity &\neligibility check', 0, 260),
        n('s3', 'Clinician\nreviews record', 260, 260),
        n('s4', 'e-Prescribing\n& pharmacy routing', 520, 260),
        n('b1', 'Booking & rota\nsystem', -260, 420, 'store'),
        n('b2', 'Electronic health\nrecord', 130, 420, 'store'),
        n('b3', 'Clinical safety\n& audit log', 520, 420, 'store'),
      ],
      edges: [
        e('p1', 'p2'),
        e('p2', 'p3'),
        e('p3', 'p4'),
        e('p4', 'p5'),
        e('p2', 's1'),
        e('p3', 's2'),
        e('p4', 's3'),
        e('p5', 's4'),
        e('s1', 'b1'),
        e('s2', 'b2'),
        e('s3', 'b2'),
        e('s4', 'b3'),
      ],
    },
  ),
];

/* ========================================================================== */
/* Space research and spacetech                                               */
/* ========================================================================== */

export const space = [
  doc(
    'space-mission-requirements',
    'Spacetech',
    'Mission Requirements Specification',
    'Mission objectives flowed down to system, segment and interface requirements.',
    ['Spacetech', 'Mission'],
    [
      { heading: '1. Mission Objectives', guidance: 'Primary and secondary, each measurable.', body: 'MO-1 —\nMO-2 —' },
      { heading: '2. Mission Success Criteria', guidance: 'Minimum success, full success, and the extended goal.', body: '| Level | Criterion | Measure |\n| --- | --- | --- |\n| Minimum |  |  |\n| Full |  |  |\n| Extended |  |  |' },
      { heading: '3. Concept of Operations', guidance: 'Phases from launch through commissioning, routine operations, and disposal.', body: '' },
      { heading: '4. Mission Requirements', guidance: 'Flowed from objectives; each traceable.', body: 'MR-001 — The mission shall …' },
      { heading: '5. Orbit & Coverage', guidance: 'Altitude, inclination, revisit time, ground-track, eclipse profile.', body: '' },
      { heading: '6. Payload Requirements', guidance: 'Resolution, spectral bands, sensitivity, duty cycle, data rate.', body: '' },
      { heading: '7. Platform Requirements', guidance: 'Power, thermal, pointing, propulsion, mass and volume budgets.', body: '| Budget | Allocation | Margin | Current best estimate |\n| --- | --- | --- | --- |\n| Mass |  |  |  |\n| Power |  |  |  |\n| Data volume |  |  |  |\n| Delta-v |  |  |  |\n| Pointing accuracy |  |  |  |' },
      { heading: '8. Ground Segment Requirements', guidance: 'Cross-reference the ground segment specification.', body: '' },
      { heading: '9. Environment & Radiation', guidance: 'Total ionising dose, single-event effects, thermal cycling, launch loads.', body: '' },
      { heading: '10. Verification Approach', guidance: 'Model philosophy: engineering, qualification, flight; test-as-you-fly.', body: '' },
      { heading: '11. End-of-Life & Debris Mitigation', guidance: 'Disposal orbit or re-entry, passivation, casualty risk. Increasingly a licence condition.', body: '' },
    ],
  ),

  doc(
    'space-ground-segment',
    'Spacetech',
    'Ground Segment Requirements',
    'Ground stations, mission control, data processing and distribution for a space mission.',
    ['Spacetech', 'Ground Segment'],
    [
      { heading: '1. Ground Station Network', guidance: 'Sites, bands, G/T, contact opportunities per day.', body: '| Station | Location | Bands | Contacts/day | Contact duration | Provider |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: '2. Telemetry, Tracking & Command', guidance: 'Command authentication, telemetry rates, ranging, contingency commanding.', body: '' },
      { heading: '3. Mission Planning', guidance: 'Tasking, conflict resolution, resource budgets across an orbit.', body: '' },
      { heading: '4. Flight Dynamics', guidance: 'Orbit determination, manoeuvre planning, conjunction assessment and avoidance.', body: '' },
      { heading: '5. Data Processing Levels', guidance: 'Raw through to analysis-ready, with latency per level.', body: '| Level | Content | Latency target | Volume/day | Consumer |\n| --- | --- | --- | --- | --- |\n| L0 | Raw downlink |  |  | Internal |\n| L1 | Calibrated |  |  | Internal |\n| L2 | Geophysical product |  |  | Science / customer |\n| L3 | Gridded / composite |  |  | Customer |' },
      { heading: '6. Archive & Distribution', guidance: 'Catalogue, access control, licensing, long-term preservation.', body: '' },
      { heading: '7. Operations Model', guidance: 'Staffed shifts vs lights-out, anomaly response, on-call.', body: '' },
      { heading: '8. Security', guidance: 'Command link protection, ground network segregation, supply-chain assurance.', body: '' },
    ],
  ),

  sheet(
    'space-verification-matrix',
    'Spacetech',
    'Space Systems Verification Matrix',
    'Requirement to verification method to model level to evidence — the compliance backbone of a review.',
    ['Spacetech', 'V&V'],
    ['Req ID', 'Requirement', 'Method', 'Level', 'Model', 'Facility', 'Success criterion', 'Review gate', 'Status', 'Evidence'],
    [
      ['MR-001', '', 'Test', 'System', 'Qualification', 'Thermal vacuum', '', 'CDR', 'Planned', ''],
      ['MR-002', '', 'Analysis', 'System', 'Model', 'n/a', '', 'PDR', 'Planned', ''],
      ['SR-014', '', 'Test', 'Subsystem', 'Engineering', 'Vibration', '', 'CDR', 'Planned', ''],
      ['SR-021', '', 'Inspection', 'Component', 'Flight', 'Cleanroom', '', 'FAR', 'Planned', ''],
      ['GS-003', '', 'Demonstration', 'Ground', 'Operational', 'Control centre', '', 'ORR', 'Planned', ''],
    ],
  ),

  sheet(
    'space-regulatory-matrix',
    'Spacetech',
    'Space Licensing & Regulatory Matrix',
    'Licences, filings and approvals needed to fly and operate, by jurisdiction and activity.',
    ['Spacetech', 'Regulatory'],
    ['Jurisdiction', 'Activity', 'Authorisation needed', 'Regulator / body', 'Typical lead time', 'Key conditions', 'Owner', 'Status'],
    [
      ['International', 'Radio spectrum & orbital slot', 'Frequency filing and coordination', 'ITU (via national administration)', '12-24 months', 'Bringing into use deadline', '', ''],
      ['International', 'Registration of the object', 'National registry entry', 'National body → UN OOSDA', 'Post-launch', 'Registration Convention', '', ''],
      ['United States', 'Commercial launch', 'Launch / re-entry licence', 'FAA AST', '6-18 months', 'Public safety, casualty risk', '', ''],
      ['United States', 'Communications', 'Earth and space station licence', 'FCC', '6-12 months', 'Orbital debris plan, 5-yr disposal', '', ''],
      ['United States', 'Remote sensing', 'Remote sensing licence', 'NOAA CRSRA', '3-6 months', 'Resolution and imaging conditions', '', ''],
      ['United Kingdom', 'Launch and operation', 'Operator licence', 'CAA', '9-18 months', 'Liability cap, insurance, debris', '', ''],
      ['European Union / member states', 'National space activity', 'National authorisation', 'Member-state authority', 'Varies', 'Varies by state; EU space law evolving', '', ''],
      ['France', 'Space operation', 'Authorisation under the Space Operations Act', 'CNES / Ministry', '6-12 months', 'Technical regulation compliance', '', ''],
      ['Japan', 'Launch and satellite management', 'Licence under the Space Activities Act', 'Cabinet Office', '6-12 months', 'Debris mitigation, third-party liability', '', ''],
      ['India', 'Space activity', 'Authorisation', 'IN-SPACe', '3-9 months', 'Per the national space policy', '', ''],
      ['Australia', 'Launch / return / overseas launch', 'Approval under the Space Activities Act', 'Australian Space Agency', '6-12 months', 'Insurance, debris', '', ''],
      ['All', 'Export of technology', 'Export control licence', 'National export authority', '1-6 months', 'Dual-use / munitions lists', '', ''],
    ],
  ),

  doc(
    'space-data-product-spec',
    'Spacetech',
    'Satellite Data Product Specification',
    'What a downstream customer receives: content, format, accuracy, latency and licence.',
    ['Spacetech', 'Data Product'],
    [
      { heading: '1. Product Identity', guidance: 'Name, level, version, and the mission it derives from.', body: '' },
      { heading: '2. Content', guidance: 'Bands or variables, units, valid range, no-data value.', body: '| Variable | Units | Range | Resolution | No-data |\n| --- | --- | --- | --- | --- |\n|  |  |  |  |  |' },
      { heading: '3. Geometry & Projection', guidance: 'Coordinate reference system, gridding, resampling method.', body: '' },
      { heading: '4. Accuracy & Uncertainty', guidance: 'Radiometric, geometric and temporal, with the validation method.', body: '' },
      { heading: '5. Format & Metadata', guidance: 'File format, metadata standard, checksums.', body: '' },
      { heading: '6. Latency & Availability', guidance: 'From observation to availability, by tier.', body: '| Tier | Latency | Availability | Price basis |\n| --- | --- | --- | --- |\n| Near real time |  |  |  |\n| Standard |  |  |  |\n| Archive |  |  |  |' },
      { heading: '7. Quality Flags', guidance: 'Cloud, saturation, calibration status — and how a user should act on each.', body: '' },
      { heading: '8. Licence & Distribution', guidance: 'Usage rights, redistribution, attribution, and any export restriction.', body: '' },
      { heading: '9. Versioning & Reprocessing', guidance: 'What triggers a reprocessing campaign and how users are told.', body: '' },
    ],
  ),
];

/* ========================================================================== */
/* Other industries                                                           */
/* ========================================================================== */

export const otherIndustries = [
  doc(
    'ind-retail-omnichannel',
    'Retail',
    'Omnichannel Retail Requirements',
    'Inventory visibility, order orchestration and fulfilment across store, web and marketplace.',
    ['Retail', 'Commerce'],
    [
      { heading: '1. Channels in Scope', guidance: '', body: '' },
      { heading: '2. Single View of Inventory', guidance: 'Availability rules per channel — the hardest problem in omnichannel.', body: 'Safety stock by channel:\nReservation window:\nOversell tolerance:\nStore stock accuracy assumption:' },
      { heading: '3. Order Orchestration Rules', guidance: 'Sourcing logic: cost, speed, stock health, store capacity.', body: '' },
      { heading: '4. Fulfilment Options', guidance: 'Ship from warehouse, ship from store, click and collect, same day, returns to any channel.', body: '' },
      { heading: '5. Pricing & Promotions', guidance: 'Channel price consistency, promotion stacking rules, price-match policy.', body: '' },
      { heading: '6. Returns & Refunds', guidance: 'Cross-channel returns and the settlement between channels.', body: '' },
      { heading: '7. Customer Identity Across Channels', guidance: '' , body: '' },
      { heading: '8. Store Operations Impact', guidance: 'Picking in a live store, capacity limits, staff workflow.', body: '' },
    ],
  ),

  doc(
    'ind-manufacturing-mes',
    'Manufacturing',
    'Manufacturing Execution Requirements',
    'Production orders, routing, traceability and OEE for a plant-floor system.',
    ['Manufacturing', 'MES'],
    [
      { heading: '1. Plant & Line Scope', guidance: '', body: '' },
      { heading: '2. Production Order Lifecycle', guidance: 'Release, dispatch, execution, completion, variance.', body: '' },
      { heading: '3. Routing & Work Instructions', guidance: 'Operation sequence, standard times, tooling, digital work instructions.', body: '' },
      { heading: '4. Material Traceability', guidance: 'Genealogy from raw lot to finished serial. Recall depends on it.', body: 'Traceability granularity:\nForward trace time target:\nBackward trace time target:' },
      { heading: '5. Quality Checks', guidance: 'In-process checks, SPC, non-conformance handling, quarantine.', body: '' },
      { heading: '6. OEE Measurement', guidance: 'Availability × performance × quality, with the loss taxonomy.', body: '' },
      { heading: '7. Machine Integration', guidance: 'Protocols, data rate, edge buffering, offline behaviour.', body: '' },
      { heading: '8. Labour & Shift Model', guidance: '', body: '' },
      { heading: '9. Compliance Records', guidance: 'Batch records, electronic signatures, retention.', body: '' },
    ],
  ),

  doc(
    'ind-public-service-standard',
    'Public Sector',
    'Public Service Design Assessment',
    'Assessment against a government service standard: user need, accessibility, assisted digital and assurance.',
    ['Public Sector', 'Service Standard'],
    [
      { heading: '1. User Needs', guidance: 'Evidenced by research with actual users, including those who struggle.', body: '' },
      { heading: '2. Whole-Problem Service', guidance: 'Does the service solve the problem end to end, across organisational boundaries?', body: '' },
      { heading: '3. Accessibility & Inclusion', guidance: 'WCAG conformance plus assisted-digital provision for those who cannot use it alone.', body: '' },
      { heading: '4. Assisted Digital Route', guidance: 'Phone, paper, face to face — with the same outcome and no penalty.', body: '' },
      { heading: '5. Consistency with Cross-Government Patterns', guidance: '', body: '' },
      { heading: '6. Data & Privacy', guidance: 'Lawful basis, minimisation, and what the citizen is told.', body: '' },
      { heading: '7. Performance Measurement', guidance: 'Completion rate, cost per transaction, user satisfaction, digital take-up.', body: '' },
      { heading: '8. Sustainability of the Team', guidance: 'Who runs and improves this after launch.', body: '' },
      { heading: '9. Assurance Evidence', guidance: 'What you will show at the service assessment.', body: '' },
    ],
  ),

  doc(
    'ind-energy-smart-grid',
    'Energy & Utilities',
    'Smart Metering & Grid Data Requirements',
    'Meter data, settlement, flexibility and the consumer consent that governs it.',
    ['Energy', 'Utilities'],
    [
      { heading: '1. Meter Data Requirements', guidance: 'Granularity, frequency, and the settlement use it must support.', body: '' },
      { heading: '2. Data Flows & Market Roles', guidance: 'Supplier, distributor, meter operator, data aggregator.', body: '' },
      { heading: '3. Settlement Requirements', guidance: 'Half-hourly or finer settlement obligations and the accuracy they demand.', body: '' },
      { heading: '4. Consumer Consent & Access', guidance: 'What the consumer must agree to before their consumption data is shared.', body: '' },
      { heading: '5. Flexibility Services', guidance: 'Demand response signals, baseline methodology, verification of delivery.', body: '' },
      { heading: '6. Outage & Restoration Data', guidance: '' , body: '' },
      { heading: '7. Cyber & Critical Infrastructure', guidance: 'Sector-specific security obligations.', body: '' },
      { heading: '8. Vulnerable Customer Protections', guidance: 'Never disconnect logic, priority register.', body: '' },
    ],
  ),

  doc(
    'ind-telecom-oss-bss',
    'Telecom',
    'OSS / BSS Requirements',
    'Product catalogue, order management, provisioning, mediation and billing for a communications provider.',
    ['Telecom', 'OSS/BSS'],
    [
      { heading: '1. Product & Service Catalogue', guidance: 'Commercial offer decomposed into technical services.', body: '' },
      { heading: '2. Order Management', guidance: 'Decomposition, orchestration, dependency, jeopardy management.', body: '' },
      { heading: '3. Service Provisioning & Activation', guidance: 'Network element interaction and rollback on partial failure.', body: '' },
      { heading: '4. Inventory & Resource Management', guidance: 'Logical and physical resources, capacity reservation.', body: '' },
      { heading: '5. Mediation & Usage Records', guidance: 'CDR collection, deduplication, rating inputs.', body: '' },
      { heading: '6. Charging & Billing', guidance: 'Rating, discounting, bundling, proration, dispute handling.', body: '' },
      { heading: '7. Assurance', guidance: 'Fault, performance, SLA measurement and credits.', body: '' },
      { heading: '8. Number Portability & Regulatory Duties', guidance: 'Porting windows, emergency call handling, lawful intercept obligations.', body: '' },
    ],
  ),

  doc(
    'ind-logistics-tms',
    'Logistics',
    'Transport & Logistics Requirements',
    'Planning, execution, visibility and proof of delivery across a multi-carrier network.',
    ['Logistics', 'Supply Chain'],
    [
      { heading: '1. Network & Modes', guidance: '', body: '' },
      { heading: '2. Planning & Optimisation', guidance: 'Consolidation, routing, load building, constraints that are genuinely hard.', body: '' },
      { heading: '3. Carrier Selection & Rating', guidance: 'Rate cards, surcharges, service levels, allocation rules.', body: '' },
      { heading: '4. Execution & Tendering', guidance: 'Tender, accept, reject, re-tender timers.', body: '' },
      { heading: '5. Visibility & Tracking', guidance: 'Event model, ETA calculation, exception thresholds.', body: '' },
      { heading: '6. Proof of Delivery', guidance: 'Capture, dispute window, evidence retention.', body: '' },
      { heading: '7. Customs & Cross-Border', guidance: 'Documentation, classification, duty calculation, restricted goods.', body: '' },
      { heading: '8. Freight Audit & Settlement', guidance: '', body: '' },
    ],
  ),

  doc(
    'ind-edtech-learning',
    'EdTech',
    'Learning Platform Requirements',
    'Curriculum, assessment, accessibility and safeguarding for an education product.',
    ['EdTech', 'Education'],
    [
      { heading: '1. Learners & Contexts', guidance: 'Age ranges, settings, devices, connectivity assumptions.', body: '' },
      { heading: '2. Curriculum Model', guidance: 'Objectives, sequencing, prerequisites, alignment to a syllabus.', body: '' },
      { heading: '3. Assessment', guidance: 'Formative and summative, question types, marking, moderation.', body: '' },
      { heading: '4. Progress & Analytics', guidance: 'What learners, teachers and administrators each see.', body: '' },
      { heading: '5. Accessibility & Inclusion', guidance: 'WCAG plus dyslexia-friendly options, translation, low-bandwidth mode.', body: '' },
      { heading: '6. Child Safeguarding', guidance: 'Age verification, content moderation, reporting routes, staff vetting where relevant.', body: '' },
      { heading: '7. Children\'s Data Protection', guidance: 'Age-appropriate design, parental consent thresholds by market, minimisation.', body: '' },
      { heading: '8. Interoperability', guidance: 'LTI, SCORM/xAPI, roster sync, single sign-on with school identity.', body: '' },
    ],
  ),
];

/* ========================================================================== */
/* Regional / global regulatory landscape                                     */
/* ========================================================================== */

export const regions = [
  sheet(
    'reg-global-privacy',
    'Global',
    'Global Data Protection Landscape',
    'The privacy regimes a global product must design for, and what each one drives in the build.',
    ['Global', 'Privacy', 'Compliance'],
    ['Region / country', 'Regime', 'Extraterritorial?', 'Lawful basis model', 'Cross-border transfer', 'Breach notice', 'Individual rights', 'What it drives in the build'],
    [
      ['European Union', 'GDPR', 'Yes', 'Six bases, consent is one', 'Adequacy / SCCs / BCRs', '72 h', 'Access, erasure, portability, object', 'Consent records, DSAR tooling, DPIA, EU region option'],
      ['United Kingdom', 'UK GDPR + DPA 2018', 'Yes', 'As GDPR', 'UK adequacy / IDTA', '72 h', 'As GDPR', 'Separate UK transfer paperwork'],
      ['United States (federal)', 'Sectoral (HIPAA, GLBA, COPPA, FTC Act)', 'Varies', 'Sector-specific', 'Largely unrestricted', 'Sector-specific', 'Sector-specific', 'Sector logic rather than one model'],
      ['United States (states)', 'CCPA/CPRA, VCDPA, CPA and successors', 'Yes, by threshold', 'Notice + opt-out', 'Unrestricted', 'State-specific', 'Access, delete, opt out of sale/share', 'Do-not-sell signal, opt-out UI, state matrix'],
      ['Canada', 'PIPEDA (+ provincial)', 'Yes', 'Knowledge and consent', 'Accountability model', 'ASAP if real risk', 'Access, correction', 'Meaningful-consent wording'],
      ['Brazil', 'LGPD', 'Yes', 'Ten bases', 'Adequacy / SCCs', 'Reasonable period', 'Broad, GDPR-like', 'Portuguese notices, ANPD readiness'],
      ['Mexico', 'LFPDPPP', 'Yes', 'Consent-centric', 'Notice-based', 'Immediate', 'ARCO rights', 'Privacy notice format is prescriptive'],
      ['India', 'DPDP Act 2023', 'Yes', 'Consent + legitimate uses', 'Allowed except restricted states', 'To Board and users', 'Access, correction, erasure, grievance', 'Consent manager, notice in local languages'],
      ['China', 'PIPL + DSL + CSL', 'Yes', 'Consent-centric, separate consent for sensitive', 'Security assessment / SCC / certification', 'Prompt', 'Access, copy, delete, explanation', 'In-country hosting, separate consents, export assessment'],
      ['Japan', 'APPI', 'Yes', 'Purpose specification', 'Adequacy / consent / safeguards', 'Prompt', 'Disclosure, correction, cessation', 'Purpose-of-use statements'],
      ['South Korea', 'PIPA', 'Yes', 'Consent-centric', 'Consent / certification', 'Within 72 h', 'Broad', 'Granular consent screens'],
      ['Singapore', 'PDPA', 'Yes', 'Consent + deemed consent + legitimate interests', 'Comparable-protection standard', 'Within 3 days of assessment', 'Access, correction, portability', 'DNC registry checks for marketing'],
      ['Australia', 'Privacy Act + APPs', 'Yes', 'Notice and purpose', 'Accountability model', '30 days assessment', 'Access, correction', 'APP privacy policy structure'],
      ['South Africa', 'POPIA', 'Yes', 'Eight conditions', 'Adequate protection', 'ASAP', 'Access, correction, objection', 'Information officer registration'],
      ['Nigeria', 'NDPA 2023', 'Yes', 'Consent + lawful bases', 'Adequacy-style', 'Within 72 h', 'Access, rectification, erasure', 'Data controller registration'],
      ['Kenya', 'Data Protection Act 2019', 'Yes', 'Consent + lawful bases', 'Proof of safeguards', 'Within 72 h', 'Broad', 'Registration with the Commissioner'],
      ['UAE', 'Federal PDPL (+ DIFC/ADGM)', 'Yes', 'Consent + lawful bases', 'Adequacy / safeguards', 'Prompt', 'Broad', 'Free-zone regimes differ from federal'],
      ['Saudi Arabia', 'PDPL', 'Yes', 'Consent-centric', 'Restricted, conditions apply', 'Within 72 h', 'Broad', 'In-country processing expectations'],
      ['Switzerland', 'revFADP', 'Yes', 'Similar to GDPR', 'Adequacy list / SCCs', 'ASAP', 'Access, deletion', 'Separate Swiss representative'],
    ],
  ),

  sheet(
    'reg-ai-governance',
    'Global',
    'Global AI Regulation & Guidance Landscape',
    'How AI is governed by market, and what each approach demands of an AI product team.',
    ['Global', 'AI', 'Compliance'],
    ['Region / country', 'Instrument', 'Approach', 'Scope trigger', 'Core obligations', 'Enforcement', 'What a BA must produce'],
    [
      ['European Union', 'AI Act', 'Risk tiered, binding', 'Placing on market or use in the EU', 'Prohibited practices, high-risk duties, transparency, GPAI duties', 'Fines by tier', 'Risk classification, risk management file, technical documentation, human oversight design, logs'],
      ['United Kingdom', 'Pro-innovation framework + regulator guidance', 'Principles via existing regulators', 'Sector regulator remit', 'Safety, transparency, fairness, accountability, contestability', 'Sector regulators', 'Sector-specific evidence and an internal governance record'],
      ['United States', 'Sector rules, state AI laws, NIST AI RMF (voluntary)', 'Sectoral + voluntary framework', 'Sector and state thresholds', 'Anti-discrimination, disclosure, some hiring/insurance rules', 'Agencies, state AGs', 'Bias testing evidence, disclosure copy, state applicability matrix'],
      ['Canada', 'Evolving federal proposals + existing law', 'Emerging', 'National', 'Impact assessment expectations', 'Federal', 'Algorithmic impact assessment'],
      ['China', 'Generative AI measures, algorithm and deep-synthesis rules', 'Registration and filing based', 'Public-facing services in China', 'Algorithm filing, security assessment, labelling, content rules', 'CAC and sector regulators', 'Filing pack, labelling design, content moderation spec'],
      ['Japan', 'AI guidelines for business', 'Soft law, guidance led', 'Broad', 'Transparency, fairness, governance', 'Guidance', 'Internal governance description'],
      ['South Korea', 'AI Framework Act', 'Risk based, binding', 'Domestic market', 'High-impact AI duties, transparency', 'Ministry', 'Impact classification and safety measures'],
      ['Singapore', 'Model AI Governance Framework + AI Verify', 'Voluntary, testing led', 'Broad', 'Governance, explainability, testing', 'Voluntary assurance', 'Testing report against the framework'],
      ['India', 'Advisories + DPDP interaction', 'Emerging', 'Domestic market', 'Transparency and consent interaction', 'Ministry advisories', 'Consent and disclosure design'],
      ['Brazil', 'AI bill in progress', 'Risk based, proposed', 'National', 'Expected to mirror risk tiers', 'Proposed', 'Track and design to EU-style tiers'],
      ['International', 'ISO/IEC 42001 (AI management system)', 'Certifiable management standard', 'Voluntary', 'AI management system, roles, controls', 'Certification body', 'Management system documentation, control evidence'],
    ],
  ),

  sheet(
    'reg-financial-services',
    'Global',
    'Financial Services Regulatory Landscape',
    'The regimes that shape a financial product build by region, and their build implications.',
    ['Global', 'BFSI', 'Compliance'],
    ['Region / country', 'Domain', 'Regime / regulator', 'Build implication'],
    [
      ['European Union', 'Payments', 'PSD2 / PSD3 + instant payments rules', 'SCA flows, open banking APIs, instant payment support, payee verification'],
      ['European Union', 'Operational resilience', 'DORA', 'ICT risk register, incident reporting timelines, third-party register, resilience testing'],
      ['European Union', 'Markets', 'MiFID II / MiFIR', 'Best execution evidence, transaction reporting, product governance'],
      ['European Union', 'Crypto', 'MiCA', 'Authorisation, whitepaper duties, custody and stablecoin rules'],
      ['United Kingdom', 'Conduct', 'FCA Consumer Duty', 'Fair value assessment, outcome monitoring, understandable comms'],
      ['United Kingdom', 'Operational resilience', 'FCA/PRA resilience policy', 'Important business services, impact tolerances, scenario testing'],
      ['United States', 'Banking', 'Federal and state regulators', 'BSA/AML programme, consumer protection rules, model risk management'],
      ['United States', 'Payments', 'Reg E / Reg Z / network rules', 'Error resolution timelines, disclosures, dispute handling'],
      ['Global', 'Financial crime', 'FATF recommendations (national implementations)', 'Risk-based CDD, screening, monitoring, reporting'],
      ['Global', 'Cards', 'PCI DSS', 'Cardholder data scope reduction, segmentation, evidence for assessment'],
      ['Global', 'Prudential', 'Basel framework (national implementations)', 'Capital and liquidity data feeds, reporting granularity'],
      ['India', 'Payments and data', 'RBI directions', 'Payment data localisation, tokenisation, recurring mandate rules'],
      ['Singapore', 'Payments', 'MAS Payment Services Act', 'Licence class, safeguarding of funds, technology risk guidelines'],
      ['Australia', 'Data sharing', 'Consumer Data Right', 'Accredited data recipient duties, consent dashboard'],
      ['Brazil', 'Payments', 'Pix and open finance rules', 'Instant payment integration, open finance APIs'],
      ['UAE / Saudi Arabia', 'Banking', 'Central bank regulations', 'In-country hosting, Sharia-compliant product variants where applicable'],
    ],
  ),

  sheet(
    'reg-continental-summary',
    'Global',
    'Continental Compliance Summary for Product Teams',
    'A one-screen orientation per continent: what usually bites, and what to plan for early.',
    ['Global', 'Compliance'],
    ['Continent', 'Privacy posture', 'Data residency pressure', 'AI posture', 'Accessibility expectation', 'Common trap for product teams'],
    [
      ['Europe', 'Strict, rights-heavy (GDPR / UK GDPR / revFADP)', 'Moderate — transfers need paperwork, not always local hosting', 'Binding and risk tiered', 'EN 301 549 / WCAG AA, often contractual', 'Assuming one EU rollout covers UK and Switzerland'],
      ['North America', 'Sectoral federally, patchwork at state level', 'Low', 'Sectoral plus emerging state laws', 'Section 508 / ADA expectations, AODA in Ontario', 'Treating "US" as one market when state laws differ'],
      ['Latin America', 'GDPR-influenced and maturing (LGPD and peers)', 'Low to moderate', 'Emerging, EU-influenced', 'Growing, WCAG referenced', 'Underestimating localisation and language obligations'],
      ['Asia-Pacific', 'Highly varied — consent-centric in several markets', 'High in some markets (China, Indonesia, Vietnam)', 'Mixed: binding in Korea and China, guidance elsewhere', 'Varies; strong in Japan and Australia', 'Assuming one APAC architecture works everywhere'],
      ['Middle East', 'Maturing, several new national laws', 'High — in-country hosting is common', 'Emerging national strategies', 'Growing public-sector mandates', 'Free-zone regimes differing from federal law'],
      ['Africa', 'Rapidly maturing (POPIA, NDPA, Kenya DPA)', 'Moderate and rising', 'Early stage', 'Emerging', 'Missing local registration or representative duties'],
      ['Oceania', 'Principles-based (Privacy Act / APPs, NZ Privacy Act)', 'Low to moderate', 'Guidance led', 'Strong public-sector mandate', 'Overlooking Consumer Data Right obligations'],
    ],
  ),

  doc(
    'reg-market-entry-assessment',
    'Global',
    'Market Entry Compliance Assessment',
    'The analysis to run before committing to a new country: what changes in the product, and what it costs.',
    ['Global', 'Market Entry'],
    [
      { heading: '1. Market & Offer', guidance: 'Country, segment, and what exactly you intend to sell there.', body: '' },
      { heading: '2. Licensing & Authorisation', guidance: 'Does the activity require a licence, registration or local entity?', body: '| Activity | Authorisation | Regulator | Lead time | Local entity needed | Cost |\n| --- | --- | --- | --- | --- | --- |\n|  |  |  |  |  |  |' },
      { heading: '3. Data Protection & Residency', guidance: 'Cross-reference the Global Data Protection Landscape.', body: 'Applicable regime:\nLocal representative required:\nResidency requirement:\nTransfer mechanism:' },
      { heading: '4. Product Changes Required', guidance: 'The list that determines the engineering estimate.', body: '| Change | Driver | Effort | Blocking for launch |\n| --- | --- | --- | --- |\n|  |  |  |  |' },
      { heading: '5. Localisation', guidance: 'Language, currency, date/number formats, address formats, name handling, right-to-left support.', body: '' },
      { heading: '6. Payments & Tax', guidance: 'Local payment methods, tax registration, invoicing format, e-invoicing mandates.', body: '' },
      { heading: '7. Accessibility & Consumer Law', guidance: 'Conformance level expected, cooling-off periods, contract terms, complaints handling.', body: '' },
      { heading: '8. Content & Cultural Review', guidance: 'Imagery, examples, colours, holiday calendars, sensitive topics.', body: '' },
      { heading: '9. Support Model', guidance: 'Language coverage, hours across the time zone, local escalation.', body: '' },
      { heading: '10. Go / No-Go Recommendation', guidance: 'With the cost, the lead time and the top three risks.', body: '' },
    ],
  ),

  sheet(
    'reg-localisation-checklist',
    'Global',
    'Product Localisation Readiness Checklist',
    'Everything that breaks when a product crosses a border, with an owner per line.',
    ['Global', 'Localisation'],
    ['Area', 'Requirement', 'Why it matters', 'Owner', 'Status'],
    [
      ['Language', 'All user-facing strings externalised, no concatenated sentences', 'Concatenation breaks grammar in most languages', '', ''],
      ['Text expansion', 'Layouts tolerate 30-40% longer strings', 'German and Finnish overflow English layouts', '', ''],
      ['Right to left', 'Full RTL mirroring for Arabic and Hebrew', 'Not just text direction — the whole layout mirrors', '', ''],
      ['Names', 'Single field or flexible name model', 'Given/family assumptions fail in many cultures', '', ''],
      ['Addresses', 'Country-specific address formats and validation', 'Fixed US-style forms block valid addresses', '', ''],
      ['Phone numbers', 'E.164 storage, local display, country-code picker', 'Validation regexes fail internationally', '', ''],
      ['Dates and times', 'Locale formats, time zones, and non-Gregorian calendars where used', 'Ambiguous dates cause real operational errors', '', ''],
      ['Numbers and currency', 'Decimal separators, grouping, currency placement, rounding rules', 'Comma/period reversal corrupts figures', '', ''],
      ['Sorting', 'Locale-aware collation', 'Alphabetical order differs by language', '', ''],
      ['Legal documents', 'Terms, privacy notice and cookie banner per jurisdiction', 'A translated EU notice is not a compliant local notice', '', ''],
      ['Payments', 'Locally preferred payment methods supported', 'Card-only checkout fails in many markets', '', ''],
      ['Tax and invoicing', 'Local tax treatment and e-invoicing format', 'Invoices may be legally invalid otherwise', '', ''],
      ['Support', 'Language coverage and hours matched to the time zone', 'Unsupported hours drive churn', '', ''],
      ['Accessibility', 'Conformance level required in that market', 'Public-sector procurement usually mandates it', '', ''],
    ],
  ),
];

export const industryTemplates = [
  ...insurance,
  ...bfsi,
  ...healthtech,
  ...space,
  ...otherIndustries,
];

export const regionTemplates = [...regions];
