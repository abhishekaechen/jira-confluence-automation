# Module 08 Completion Report

## Tracked Files

```
project_spec.md
```

## Spec Commit History

```
72c95ba Add weekly status automation spec
```

## project_spec.md Contents

```markdown
# Technical Specification: Weekly Stakeholder Status Report Automation

**Status:** Requirements captured; implementation details and access configuration remain to be confirmed  
**Date:** 2026-12-04

## 1. Purpose

Automate preparation of a concise weekly status report for a 12-person data/AI project team. The project manager reviews the generated Outlook draft and PDF before sending the stakeholder update.

## 2. Users and audience

- **Owner:** Project Manager 2
- **Report audience:** Senior technical leaders
- **Configured recipients:** Project sponsor, client lead, and delivery director
- **Project and team names:** Administrator-configurable

## 3. Schedule and reporting window

- Run every Friday at **4:00 PM Asia/Kolkata**.
- The report covers the **previous Friday through Thursday**.
- A manual rerun may be provided for operational recovery; it must not create duplicate drafts for the same reporting period and inputs.

## 4. Data refresh frequency

- Refresh the available source data from the configured S3 location **daily** by detecting and validating newly added or changed decks.
- Daily refresh updates the inputs available for reporting; it does not generate or send a stakeholder report.
- The stakeholder report remains weekly, generated Friday at 4:00 PM Asia/Kolkata.
- The daily refresh execution time remains to be configured.

## 5. Inputs

### Source

- Read PowerPoint update files from an administrator-configured Amazon S3 bucket and prefix.
- Expect **four valid decks** for each reporting period.
- The exact S3 bucket, prefix, naming convention, and weekly file-selection rule are not yet defined. Prefer an explicit manifest or configured date-based prefix over ambiguous “latest file” selection.
- Administrator-configurable labels map each deck to its workstream or reporting area.
- The decks use a standard template with these fields:
  - Status
  - Achievements
  - Milestones
  - Risks
  - Plans
  - Owner

### Input validation

- Validate the reporting period, expected file count, file type, and presence of required template fields.
- If fewer than four valid decks are found, stop report generation and alert the project manager; do not produce a partial stakeholder draft.
- If selection is ambiguous (for example, extra candidate files or duplicate updates), stop and alert rather than silently choosing files.
- The exact PowerPoint format must be confirmed. Initial implementation should target `.pptx`; legacy `.ppt` support requires an explicit conversion or parser decision.

## 6. Report content and output

Generate a concise PDF suitable for senior technical leaders, containing:

1. Executive summary and suggested Red/Amber/Green (RAG) status
2. Milestones and deliverables
3. Work completed during the reporting period
4. Planned work for the next period
5. Dedicated risks and blockers section

Each extracted claim should cite its source deck and slide number where available. The report must distinguish explicitly reported facts from model-generated summaries, identify missing information, and avoid inventing progress or commitments.

### RAG handling

- Amazon Bedrock suggests a RAG status and provides evidence and rationale from the submitted updates.
- The project manager confirms or changes the suggestion during review.
- The automation must not treat a model suggestion as an approved project status.
- RAG thresholds and any organization-specific status rules remain to be defined.

### Delivery

- Create an **Outlook draft** addressed to configured recipient addresses for the project sponsor, client lead, and delivery director.
- Include a brief cover note in the email body and attach the generated PDF.
- Never send the stakeholder report automatically. The project manager reviews and sends it.
- If required inputs are missing or processing fails, send an operational alert to the project manager through the approved Microsoft 365 integration.

## 7. Proposed architecture

1. A daily **Amazon EventBridge Scheduler** trigger invokes a source-refresh **AWS Lambda**. It discovers newly added or changed objects in the configured S3 location and validates their file type and template fields.
2. A separate weekly EventBridge Scheduler trigger invokes the report-generation Lambda every Friday at 4:00 PM Asia/Kolkata.
3. The report-generation Lambda selects and validates the four source decks for the reporting window, then extracts slide text and slide references.
4. **Amazon Bedrock** summarizes the extracted content into a validated report structure, suggests RAG with evidence, and returns source references.
5. Lambda renders the report as a PDF and creates an Outlook draft with the PDF attachment using the approved **Microsoft Graph** integration.
6. **Amazon CloudWatch** records operational logs and metrics; failures and missing inputs produce a project-manager alert.

### Proposed implementation stack

- Python Lambda runtime
- PowerPoint text extraction library compatible with the selected file format
- AWS SDK for S3 and Bedrock Runtime
- PDF generation library suitable for Lambda
- Microsoft Graph API for Outlook draft creation and operational email alerts

These are proposed defaults, not user-selected implementation constraints.

## 8. Configuration

Provide administrator-managed configuration for:

- AWS account, region, S3 bucket, prefix, and file-selection convention
- Expected reporting period and the four deck-to-workstream labels
- Project and team names
- Recipient email addresses and the project manager’s mailbox
- Microsoft Entra application and Microsoft Graph authentication settings
- Approved Bedrock model and region
- PDF branding or template, if required
- Alert recipient and retry/notification behavior

Store secrets in **AWS Secrets Manager** or an approved equivalent. Do not place credentials in source code, the report, or logs.

## 9. Security and privacy

- Data classification is currently unknown. Treat source decks and generated reports as confidential until the organization confirms their classification and handling rules.
- Use a least-privilege Lambda execution role: read only the configured S3 objects, invoke only the approved Bedrock model, and access only required secrets and logging resources.
- Encrypt data in transit and at rest using organization-approved settings.
- Restrict the Microsoft Graph integration to the required mailbox and actions. Confirm the approved permission model and whether alert delivery requires additional send-mail permission.
- Do not transmit project content to unapproved external services.
- Avoid logging deck contents, prompts, extracted text, report contents, or credentials.
- Define retention and cleanup for temporary files, generated PDFs, Lambda logs, and any stored report artifacts before production deployment.

## 10. Reliability and operational behavior

- Make each reporting run idempotent for a reporting period and source-object versions to prevent duplicate drafts.
- Apply bounded retries for transient AWS and Microsoft Graph errors.
- Report actionable failures to the project manager; do not create a success-shaped empty report.
- Record run outcome, reporting period, selected object identifiers/versions, and error category without logging sensitive content.
- Configure monitoring for missed schedules, failed runs, missing inputs, and draft-creation errors.
- Define a dead-letter or equivalent recovery mechanism during implementation.

## 11. Acceptance criteria

1. The source refresh runs daily, detects new or changed S3 objects, and validates them without generating a stakeholder report.
2. The report-generation job starts on Friday at 4:00 PM Asia/Kolkata and processes the previous Friday–Thursday reporting period.
3. With exactly four valid, selected decks, it generates a PDF containing the requested sections and source citations where available.
4. The generated RAG status is explicitly a suggestion with supporting evidence and remains subject to project-manager confirmation.
5. A successful run creates an Outlook draft addressed to configured recipients, with a brief cover note and the PDF attached; it does not send the stakeholder report.
6. If fewer than four valid decks are available, or file selection is ambiguous, no stakeholder draft is created and the project manager receives an alert.
7. Processing and draft-creation failures are logged and surfaced without exposing source content or credentials in logs.
8. Re-running the same reporting period with unchanged inputs does not create duplicate drafts.
9. Project/team labels, recipient addresses, S3 selection settings, and deck labels can be changed through administrator-managed configuration rather than code edits.

## 12. Open decisions and prerequisites

- Define the S3 bucket, prefix, object naming convention or manifest, and how the four weekly decks are identified.
- Confirm whether source files are `.pptx`, legacy `.ppt`, or both.
- Define the four deck/workstream labels and the project manager’s mailbox.
- Provide the configured stakeholder email addresses or distribution list.
- Confirm the organization’s data classification, retention policy, and permitted Bedrock model/region.
- Confirm Microsoft Graph authentication mode, mailbox restrictions, and permissions for draft creation and failure-alert email.
- Select RAG criteria, PDF branding, AWS region, and a measurable success target.
- Configure the daily refresh execution time and behavior for changed or replaced source decks.

## 13. Out of scope

- Automatically sending the stakeholder report
- Integrations with Jira, GitHub/GitLab, Azure DevOps, chat platforms, or spreadsheets
- Editing or writing back to the source PowerPoint decks
- Automatically approving or changing project RAG status
- Budget, effort, or resource reporting unless added in a later requirements update
```
