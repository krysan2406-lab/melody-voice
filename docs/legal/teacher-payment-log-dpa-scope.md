# Teacher Payment Log — Data Processing Scope and DPA Checklist

**Status:** preparatory scope document, not a complete Data Processing Agreement.

## Intended processing model

For student-payment records entered by a teacher:
- The teacher/studio determines the purpose and chooses which student records and payment notes to enter. The teacher is intended to be the controller for this processing.
- The Melody Voice operating entity is intended to process those records on the teacher's documented instructions in order to host, secure, display and back up the Classroom service.
- Melody Voice may separately act as an independent controller for its own teacher accounts, subscription billing, security logs, abuse prevention and service administration.
- This role allocation is conditional on the actual data flows, contracts and product decisions. It must be legally validated.

## Article 28 description to include in the DPA

### Subject matter and duration
Hosting, storage, retrieval, display, backup, security and deletion of teacher-entered student payment-log records for the term of the teacher's Classroom subscription and the defined post-termination retention/deletion period.

### Nature and purpose
Recording and displaying amounts, currencies, dates, payment method labels, optional package links and short teacher-entered notes for the teacher's internal organisation.

### Data subjects
Students and, where applicable, parents/guardians or other payers whose information the teacher enters.

### Personal-data categories
Student profile identifiers and display names surfaced from the studio roster; financial record metadata (amount, currency, date, payment method label); optional free-text notes. The product should discourage sensitive or excessive information.

### Special categories and payment credentials
The feature is not designed to collect special-category data, payment-card data, CVCs, wallet tokens, full bank-account numbers, online-banking credentials or national identity numbers. The UI should warn against entering these categories.

### Controller instructions and confidentiality
The teacher's documented instructions must define permitted purposes and processing. Personnel with access must be bound by confidentiality.

### Security measures to document
- tenant isolation and PostgreSQL RLS;
- least-privilege database grants and server-side validation;
- authenticated access and role/membership verification;
- encryption in transit and at rest as provided by infrastructure vendors;
- secret management and restricted service-role access;
- audit logging and security monitoring;
- backup, restoration, retention and secure deletion procedures;
- incident response and access review.

The final DPA must describe actual measures and must not claim a control that has not been implemented and verified.

### Sub-processors and transfers
Maintain a current list of actual infrastructure and communications sub-processors (including Supabase, hosting, email and video providers where they process relevant data), their processing locations, transfer mechanisms and relevant contractual safeguards. Verify current contracts and regions before publication.

### Data-subject requests and assistance
Define how Melody Voice assists the teacher with access, correction, export, restriction and deletion requests, and how the teacher remains responsible for responding to the student unless the law requires otherwise.

### Personal-data breaches
Define prompt processor-to-controller notification, the information supplied, cooperation and secure incident handling. Do not promise an unverified fixed SLA.

### Return/deletion and retention
Set concrete rules for active records, closed accounts, audit events, logs and backups. Do not leave retention as "indefinite". Define deletion on controller instruction and legal exceptions, including documented backup expiry.

### Audits and compliance information
Describe how the teacher may obtain information reasonably necessary to demonstrate compliance and how audits are conducted without compromising other customers' security or confidential data.

## Product implementation gates

Do not release the Payment Log to real teachers until:
1. The full DPA is complete and signed/accepted as legally required.
2. The Privacy Notice describes this processing, purposes, lawful bases, recipients, locations, retention and rights.
3. The teacher-facing notice explains that the teacher is responsible for informing students and choosing a lawful basis.
4. Database RLS, audit logic and retention/deletion have been implemented and regression-tested.
5. Vendor contracts, sub-processors and international transfer safeguards have been verified.
6. Legal review confirms the intended controller/processor allocation and consumer/education context.
