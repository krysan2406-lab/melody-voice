# Teacher Payment Log — Privacy Notice Addendum Draft

**Status:** draft for review; not a published notice or legal advice.  
**Applies to:** the optional Teacher Payment Log in Melody Voice Classroom.  
**Before publication:** confirm the contracting entity, actual infrastructure/sub-processors, processing locations, international transfers, retention/deletion schedule and the final controller/processor allocation.

## 1. What the feature does

The Teacher Payment Log allows a teacher to manually record information about payments the teacher says they received directly from their students or the students' representatives. Melody Voice does not initiate, receive, hold, route, settle, refund or independently verify those payments.

A record reflects information entered by the teacher. It is not a bank transaction, payment confirmation, invoice, receipt or official accounting record.

## 2. Personal data that may be processed

Depending on what the teacher enters and the students in the studio, the feature may process:

- a student profile identifier and the student's display name from the teacher's studio roster;
- payment-log details entered by the teacher: amount, currency, date received and payment-method category;
- an optional short note entered by the teacher;
- technical record metadata: record identifier, studio identifier, creator/editor identifiers, timestamps, void status and reason;
- an audit history of changes, including the relevant before/after values and the actor identifier;
- a versioned acknowledgement that the teacher accepted the feature-specific terms.

The feature is not designed to collect card numbers, CVC/security codes, wallet tokens, full bank-account numbers, online-banking credentials, national identity numbers or special-category personal data. Teachers must not enter those details in the note field.

## 3. Purposes and role allocation

### Teacher-controlled student records

The teacher/studio chooses whether to use the log, which student records to enter and why those entries are needed. The intended model is that the teacher/studio acts as controller for student-related Payment Log data, and Melody Voice processes that data on the teacher's documented instructions to host, secure, display, back up and delete the service data.

This role allocation depends on the actual service design, decisions and contracts. A contract label alone does not determine GDPR roles. If Melody Voice determines additional purposes or essential means for student data, its role must be reassessed.

### Melody Voice's own service data

Melody Voice may act as an independent controller for teacher account administration, subscription billing, service security, abuse prevention, support and its own legal/compliance records. Stripe is planned only for Melody Voice's SaaS subscription billing; student-to-teacher payment details are not sent to Stripe by this feature.

## 4. Lawful basis and teacher instructions

The teacher is responsible for determining and documenting an appropriate lawful basis for student-related records and for providing students/guardians with the privacy information required by applicable law. The product should not claim that the teacher's click-through acknowledgement substitutes for the teacher's lawful basis or student transparency obligations.

Melody Voice should process student records only for the purposes set out in the final Data Processing Agreement and documented service instructions.

## 5. Recipients and sub-processors

The final published notice must identify actual service providers that process Payment Log data, their role, processing locations and the relevant safeguards. The current implementation uses Supabase for database/authentication and the Classroom hosting environment; the exact contracted entities, regions, support access, backup locations and transfer arrangements must be verified against the live account configuration and provider contracts before publication.

Do not publish a definitive sub-processor list or claim an EEA-only storage location until verified. Add every other provider that may process relevant data, but do not list unrelated providers merely because they are used elsewhere in the platform.

## 6. International transfers

The operator must verify where data, backups, logs and support access are located. Where personal data is transferred outside the EEA, the notice and DPA must identify the applicable transfer mechanism and safeguards, such as an adequacy decision or appropriate contractual safeguards, where required.

## 7. Retention, deletion and audit history

A concrete retention schedule is a launch blocker. It must specify:
- active records while the teacher's studio account is active;
- closed or cancelled studio accounts;
- audit events and the reason for retaining them;
- legal holds and statutory retention requirements, where applicable;
- how account/student deletion requests are handled;
- when production backups expire after deletion;
- how exports and support copies are removed.

Do not use "kept indefinitely" as a default. Retention periods must be proportionate to the purpose and the teacher's documented instructions, subject to applicable legal obligations.

## 8. Data subject rights and contact

The final notice must explain how students/guardians can exercise access, rectification, erasure, restriction, portability and objection rights where applicable. For teacher-controlled Payment Log records, students should normally contact the relevant teacher/studio first. The DPA must describe how Melody Voice assists the teacher with requests and how the teacher can access, correct, export or delete relevant records.

Add the actual privacy contact, controller contact details and supervisory-authority information for the contracting entity before publication.

## 9. Security and product controls to describe accurately

The final notice should describe only controls actually implemented and verified, including:
- tenant isolation and database row-level security;
- role-based access for active studio staff;
- exclusion of student accounts from the teacher's Payment Log;
- server-side validation, restricted audit history and access logging;
- encryption in transit/at rest as documented by the applicable providers;
- backup, incident response, retention and deletion practices.

Never state that Melody Voice verifies payment amounts, checks bank/Vipps accounts or confirms that funds were received.

## 10. Items to complete before launch

- [ ] Confirm the legal entity operating Melody Voice and its controller contact details.
- [ ] Validate the controller/processor allocation for each processing purpose.
- [ ] Complete and sign the Article 28 Data Processing Agreement.
- [ ] Verify the actual Supabase/hosting entities, service regions, subprocessors and transfer mechanisms.
- [ ] Set approved retention, audit and backup-expiry periods and implement deletion workflows.
- [ ] Update the main Privacy Notice and link to the DPA.
- [ ] Provide teacher-facing instructions for student/guardian transparency and lawful-basis assessment.
- [ ] Have Norwegian/EEA privacy counsel review the final text and service configuration.
